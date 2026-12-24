import type { SessionStatsInfo } from "@opencode/client"

export type Period = "7d" | "30d" | "12w" | "all"
type Range = SessionStatsInfo["range"]
interface Query {
  from?: number
  to: number
}
type Stats = Pick<SessionStatsInfo, "activity" | "models" | "range">
type Pending = { status: "loading" } | { status: "error" }
type Read = (query: Query) => Promise<Stats | undefined>

export interface Bucket extends Range {
  models: Stats["models"]
}

export type Chart = Pending | { status: "ready"; bars: Bucket[] }
export type Snapshot =
  | Pending
  | { status: "ready"; models: Stats["models"]; chart: Chart }

export class History {
  private static readonly DAYS = { "7d": 7, "30d": 30, "12w": 84 }
  private static readonly MAX_PENDING = 3
  private static readonly MAX_BARS = 30
  private static readonly DAY_MS = 86_400_000

  static range(period: Period, to: number): Query {
    if (period === "all") return { to }
    const first = new Date(to)
    first.setHours(0, 0, 0, 0)
    first.setDate(first.getDate() - this.DAYS[period] + 1)
    return { from: first.getTime(), to }
  }

  static buckets({ from, to }: Range, period: Period): Range[] {
    const span = period === "all" ? Math.ceil((to - from) / this.DAY_MS) : 1
    const stride =
      period === "12w" ? 7 : Math.max(1, Math.ceil(span / this.MAX_BARS))
    const midnight = new Date(from)
    midnight.setHours(0, 0, 0, 0)
    const intervals: Range[] = []
    let start = from
    while (start < to) {
      midnight.setDate(midnight.getDate() + stride)
      const end = Math.min(midnight.getTime(), to)
      intervals.push({ from: start, to: end })
      start = end
    }
    return intervals
  }

  private readonly read: Read

  constructor(read: Read) {
    this.read = read
  }

  async snapshot(period: Period, now: number): Promise<Snapshot> {
    const summary = await this.get(History.range(period, now))
    if (summary.status !== "ready") return summary
    const chart = await this.series(summary.stats, period)
    // An in-flight step can finish between reads. Use one set of rows for the chart and totals.
    const models =
      chart.status === "ready"
        ? chart.bars.flatMap((bar) => bar.models)
        : summary.stats.models
    return { status: "ready", models, chart }
  }

  private async get(
    query: Query,
  ): Promise<Pending | { status: "ready"; stats: Stats }> {
    const stats = await this.read(query).catch(() => undefined)
    if (!History.hasStats(stats)) {
      return { status: "error" }
    }
    return { status: "ready", stats }
  }

  private static hasStats(stats: Stats | undefined): stats is Stats {
    return (
      !!stats?.range &&
      Number.isFinite(stats.range.from) &&
      Number.isFinite(stats.range.to) &&
      Array.isArray(stats.models) &&
      Array.isArray(stats.activity)
    )
  }

  private async series(stats: Stats, period: Period): Promise<Chart> {
    const ranges = History.buckets(stats.range, period)
    const bars: Bucket[] = []
    for (let i = 0; i < ranges.length; i += History.MAX_PENDING) {
      const page = ranges.slice(i, i + History.MAX_PENDING)
      const results = await Promise.all(
        page.map(async (range) => {
          if (!History.hasActivity(range, stats.activity))
            return { ...range, models: [] }
          const slice = await this.get(range)
          return slice.status === "ready"
            ? { ...range, models: slice.stats.models }
            : null
        }),
      )
      if (!results.every((result) => result !== null))
        return { status: "error" }
      bars.push(...results)
    }
    return { status: "ready", bars }
  }

  private static hasActivity(
    range: Range,
    activity: Stats["activity"],
  ): boolean {
    // The API returns UTC activity dates. A local day can overlap two of them.
    const first = new Date(range.from).toISOString().slice(0, 10)
    const last = new Date(range.to - 1).toISOString().slice(0, 10)
    return activity.some(({ date }) => date >= first && date <= last)
  }
}
