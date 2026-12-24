import type { SessionRecord, Turn } from "../../contracts/usage"

interface Interval {
  session: string
  activity: string
  start: number
  end: number | null
}

interface WindowRange {
  from?: number
  to: number
  gapMinutes: number
  mode: "active" | "agent"
}

export class Activity {
  static turns(
    prompts: { id: string; time: { created: number } }[],
    idle: number[],
  ): Turn[] {
    let cursor = 0
    return prompts.map((prompt, i) => {
      const start = prompt.time.created
      while (cursor < idle.length && (idle[cursor] ?? 0) <= start) cursor++
      const end = idle[cursor]
      const next = prompts[i + 1]?.time.created
      return {
        id: prompt.id,
        start,
        end: end === undefined ? null : Math.min(end, next ?? end),
      }
    })
  }

  static summarize(records: SessionRecord[], range: WindowRange) {
    const from = range.from ?? 0
    const turns: Interval[] = records
      .flatMap((record) =>
        record.turns.map((turn, i) => ({
          start: turn.start,
          end: turn.end,
          session: record.id,
          activity: record.assignments[i]?.activity ?? "Unclassified",
        })),
      )
      .sort((a, b) => a.start - b.start)
    const included = turns.filter(
      (turn) => turn.start >= from && turn.start < range.to,
    )
    const sessions = new Set(included.map((turn) => turn.session))
    const labeled = included.filter((turn) => turn.activity !== "Unclassified")
    const boundaries = this.boundaries(turns, range)
    return {
      ...this.measure(boundaries, sessions),
      prompts: included.length,
      classified: labeled.length,
    }
  }

  private static boundaries(
    turns: Interval[],
    range: WindowRange,
  ): Map<number, Interval[]> {
    const from = range.from ?? 0
    const boundaries = new Map<number, Interval[]>()
    for (const [i, turn] of turns.entries()) {
      if (turn.start >= range.to) break
      const end = this.end({ turn, next: turns[i + 1], range })
      const start = Math.max(turn.start, from)
      if (end === null || end <= start) continue
      const stop = Math.min(end, range.to)
      const entries = boundaries.get(start) ?? []
      entries.push({ ...turn, end: stop })
      boundaries.set(start, entries)
      if (!boundaries.has(stop)) boundaries.set(stop, [])
    }
    return boundaries
  }
  private static end({ turn, next, range }: IntervalEnd): number | null {
    if (range.mode === "agent") return turn.end
    if (!next || next.start - turn.start > range.gapMinutes * 60000) return null
    return next.start
  }
  private static measure(
    boundaries: Map<number, Interval[]>,
    sessions: Set<string>,
  ) {
    const durations = new Map<string, number>()
    const bySession = new Map<string, number>()
    let open: Interval[] = []
    let previous = 0
    let total = 0
    for (const time of [...boundaries.keys()].sort((a, b) => a - b)) {
      const latest = open.at(-1)
      if (latest) {
        const elapsed = time - previous
        total += elapsed
        bySession.set(
          latest.session,
          (bySession.get(latest.session) ?? 0) + elapsed,
        )
        sessions.add(latest.session)
        durations.set(
          latest.activity,
          (durations.get(latest.activity) ?? 0) + elapsed,
        )
      }
      open = open
        .filter((t) => (t.end ?? 0) > time)
        .concat(boundaries.get(time) ?? [])
      previous = time
    }
    return {
      total,
      sessions: sessions.size,
      bySession: [...bySession].sort((a, b) => b[1] - a[1]),
      rows: [...durations].sort((a, b) => b[1] - a[1]),
    }
  }
}
interface IntervalEnd {
  turn: Interval
  next: Interval | undefined
  range: WindowRange
}
