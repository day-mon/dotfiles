// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type {
  Bucket,
  Overview,
  Period,
  Metric,
  Ranking,
  Selection,
  TokenType,
  Totals,
  Summary,
} from "../../contracts/usage"
import type { UsageClient } from "../usage.client"
import { Usage } from "../components/metrics"
import { Charts } from "../components/charts"
import { Filters as Controls } from "../components/filters"

export interface Viewport {
  width: number
  close?: () => void
}

interface Filters extends Selection {
  period: Period
  expanded: string | null
  selected: number | null
}

interface Options {
  i18n: I18nService
  changed: ScriptSignal
  client: UsageClient
}
interface Rankings {
  bar: Bucket | undefined
  rows: Ranking[]
  visible: Totals
  leaders: Ranking[]
}
interface Row {
  row: Ranking
  index: number
  amount: number
  color: Color
}

export class Dashboard {
  private static readonly TYPES = [
    { id: "input", label: "Input" },
    { id: "output", label: "Output" },
    { id: "reasoning", label: "Reasoning" },
    { id: "read", label: "Cache read" },
    { id: "write", label: "Cache write" },
  ] as const

  private static readonly COLORS: Color[] = [
    "#FF8904",
    "#4C9AFF",
    "#00B884",
    "#AA83EF",
    "#E364B0",
    "#00BFD3",
    "#DCA700",
    "#839951",
  ]
  private filters: Filters = {
    period: "7d",
    group: "model",
    metric: "tokens",
    expanded: null,
    selected: null,
  }
  private now = Date.now()

  private readonly i18n: I18nService
  private readonly changed: ScriptSignal

  private readonly client: UsageClient
  private snapshot: Overview | null = null
  private failed = false
  private revision = 0
  constructor({ i18n, changed, client }: Options) {
    this.client = client
    this.i18n = i18n
    this.changed = changed
  }

  get period(): Period {
    return this.filters.period
  }

  refresh(): void {
    this.now = Date.now()
    const version = ++this.revision
    this.failed = false
    this.snapshot = null
    this.update({ selected: null })
    task.spawn(async () => {
      const result = await this.client
        .call("overview", { period: this.period, to: this.now })
        .catch(() => null)
      if (version !== this.revision) return
      this.snapshot = result
      this.failed = !result
      this.changed.Fire()
    })
  }

  private update(patch: Partial<Filters>): void {
    this.filters = { ...this.filters, ...patch }
    this.changed.Fire()
  }

  render(viewport: Viewport): UiNode {
    return ui.col({ w: "full", h: "full", scrollY: true }, [
      ui.col({ w: "full", pad: viewport.width < 400 ? 12 : 20, gap: 18 }, [
        this.header(viewport),
        ...this.content(this.snapshot),
      ]),
    ])
  }

  private header({ width, close }: Viewport): UiNode {
    return ui.row({ w: "full", align: "center", gap: 6 }, [
      ui.col({ grow: 1, gap: 3 }, [
        ui.text("Usage", {
          role: "heading",
          size: 20,
          weight: "semibold",
          color: "text-strong",
        }),
        width >= 360 &&
          ui.text("All local projects", { size: 12, color: "text-weak" }),
      ]),
      Controls.period(this.period, (period) => {
        this.update({ period, selected: null, expanded: null })
        this.refresh()
      }),
      ui.iconButton({
        icon: "refresh",
        label: "Refresh usage",
        help: `Updated ${this.i18n.Date(this.now, "time")}. Refresh usage`,
        onPress: () => this.refresh(),
      }),
      close &&
        ui.iconButton({
          icon: "close",
          label: "Close My Usage",
          onPress: close,
        }),
    ])
  }

  private content(snapshot: Overview | null): UiNode[] {
    if (this.failed)
      return [this.retry("Could not read local OpenCode statistics.")]
    if (!snapshot) return [this.notice("Loading usage…")]
    if (!snapshot.models.length)
      return [this.notice("No recorded model usage in this period.")]
    return this.results(snapshot)
  }

  private ranking(summary: Summary): Ranking[] {
    const { group, metric } = this.filters
    return Usage.sort(
      group === "model" ? summary.models : summary.providers,
      metric,
    )
  }
  private results(snapshot: Overview): UiNode[] {
    const { selected } = this.filters
    const { total, bars } = snapshot
    const leaders = this.ranking(snapshot)
    const bar = bars?.find((b) => b.from === selected)
    const rows = bar ? this.ranking(bar) : leaders
    const visible = bar?.total ?? total
    return [
      this.metrics(total),
      ...this.mix(total),
      Controls.group({
        ...this.filters,
        select: (group) => this.update({ group, expanded: null }),
      }),
      this.chart(bars, leaders),
      ...this.rankings({ bar, rows, visible, leaders }),
    ]
  }

  private mix(total: Totals): UiNode[] {
    const { metric } = this.filters
    if (metric === "steps" || metric === "cost") return []
    const type = this.tokenType()
    return [
      ui.col({ w: "full", gap: 4 }, [
        ui.row({ w: "full", align: "center", justify: "between" }, [
          ui.text("Token mix", { weight: "semibold", size: 13 }),
          ui.text(type ? `Chart: ${type.label}` : "Select a type to filter", {
            size: 12,
            color: "text-weak",
          }),
        ]),
        this.tokenBars(total, true),
      ]),
    ]
  }

  private rankings({ bar, rows, visible, leaders }: Rankings): UiNode[] {
    const { group, metric } = this.filters
    return [
      ui.col({ w: "full" }, [
        ui.row({ w: "full", align: "center", gap: 8, pb: 8 }, [
          ui.text(group === "model" ? "Top models" : "Top providers", {
            role: "heading",
            weight: "semibold",
            color: "text-strong",
            size: 15,
          }),
          ui.spacer(),
          bar &&
            ui.button({
              size: "small",
              text: this.dates(bar),
              icon: "close-small",
              help: "Show the full period",
              onPress: () => this.update({ selected: null }),
            }),
          ui.text(this.format(visible, metric), {
            mono: true,
            size: 12,
            color: "text-weak",
            help: this.exact(visible, metric),
          }),
        ]),
        ui.divider(),
        ...rows.map((row, index) =>
          this.row({
            row,
            index,
            amount: visible[metric],
            color: this.color(
              leaders.findIndex((leader) => leader.name === row.name),
            ),
          }),
        ),
        !rows.length && this.notice("No usage recorded for this interval."),
      ]),
      ui.col({ w: "full", gap: 12 }, [
        ui.text(bar ? `Breakdown · ${this.dates(bar)}` : "Period breakdown", {
          role: "heading",
          size: 15,
          weight: "semibold",
          color: "text-strong",
        }),
        this.breakdown(visible),
      ]),
    ]
  }

  private metrics(total: Totals): UiNode {
    return ui.col({ w: "full", gap: 8 }, [
      ui.row({ w: "full", gap: 10 }, [
        this.metric("tokens", total),
        this.metric("steps", total),
        this.metric("cost", total),
      ]),
      (Usage.hasEstimate(total) || Usage.hasUnpriced(total)) &&
        ui.text(this.costNote(total), {
          size: 11,
          color: "text-weak",
          wrap: true,
        }),
    ])
  }

  private costNote(total: Totals): string {
    const parts: string[] = []
    if (Usage.hasEstimate(total)) {
      parts.push(
        `${this.money(total.estimatedCost)} at models.dev API rates + ${this.money(total.reportedCost)} reported by OpenCode`,
      )
    } else if (Usage.hasUnpriced(total)) {
      parts.push(`${this.money(total.reportedCost)} reported by OpenCode`)
    }
    if (Usage.hasUnpriced(total)) {
      const share = 1 - Usage.coverage(total)
      parts.push(
        `${this.percent(share)} of tokens (${this.i18n.Number(total.unpricedTokens)}) unpriced at models.dev rates`,
      )
    }
    const prefix = Usage.hasEstimate(total) ? "* " : ""
    return `${prefix}${parts.join(". ")}. Not a bill.`
  }

  private metric(metric: "tokens" | "steps" | "cost", total: Totals): UiNode {
    const active =
      metric === this.filters.metric ||
      (metric === "tokens" && this.tokenType() !== undefined)
    return Usage.metric({
      metric,
      active,
      total,
      value: this.format(total, metric),
      exact: this.exact(total, metric),
      onPress: () => this.update({ metric }),
    })
  }

  private tokenType() {
    return Dashboard.TYPES.find(({ id }) => id === this.filters.metric)
  }

  private tokenBars(total: Totals, interactive: boolean): UiNode {
    return ui.col(
      { w: "full", gap: 2 },
      Dashboard.TYPES.map(({ id, label }, index) => {
        const share = total.tokens ? total[id] / total.tokens : 0
        const active = interactive && this.filters.metric === id
        const width = this.i18n.Number(total.tokens)
        const count = this.i18n.Number(total[id])
        const percent = this.percent(share)
        const action = Usage.action(label, active)
        return ui.row(
          {
            w: "full",
            align: "center",
            gap: 8,
            py: interactive ? 6 : 3,
            ...(interactive &&
              ({
                key: id,
                role: "button",
                focusable: true,
                cursor: "pointer",
                label: `${action}: ${count} (${percent})`,
                help: action,
                hover: "surface-hover",
                onPress: () => this.toggleType(id),
              } as const)),
          },
          [
            Charts.label(label, active),
            Charts.share(share, this.color(index)),
            ui.col(
              {
                w: interactive ? 56 : width.length * 8,
                align: "end",
              },
              [
                ui.text(interactive ? this.format(total, id) : count, {
                  size: 12,
                  mono: true,
                  help: count,
                  selectable: !interactive,
                }),
              ],
            ),
            ui.col({ w: 50, align: "end" }, [
              ui.text(percent, { size: 11, tabular: true, color: "text-weak" }),
            ]),
          ],
        )
      }),
    )
  }

  private toggleType(id: TokenType): void {
    this.update({
      metric: this.filters.metric === id ? "tokens" : id,
      expanded: null,
    })
  }

  private chart(bars: readonly Bucket[] | null, leaders: Ranking[]): UiNode {
    if (!bars)
      return this.retry("Could not load the chart. Totals are still available.")
    const { metric } = this.filters
    const columns = bars.map((bar) => {
      const parts = new Map<string, number>()
      for (const row of this.ranking(bar)) parts.set(row.name, row[metric])
      return { bar, parts, total: bar.total }
    })
    const [highest] = bars.toSorted((a, b) => b.total[metric] - a.total[metric])
    const peak = highest?.total
    if (!peak?.[metric])
      return this.notice(
        `No ${this.metricName(metric)} recorded for this period.`,
      )
    const start = columns[0]?.bar.from ?? this.now
    const height = Charts.HEIGHT
    return ui.col({ gap: 6, w: "full" }, [
      ui.row(
        {
          w: "full",
          h: height,
          align: "end",
          gap: columns.length > 14 ? 3 : 6,
        },
        [
          ...[0, 0.5, 1].map((part) =>
            ui.box({
              pin: { left: 0, right: 0, bottom: height * part },
              h: 1,
              fill: "border-weak",
            }),
          ),
          ...columns.map((column) =>
            Charts.column({
              column,
              leaders,
              peak: peak[metric],
              selected: this.filters.selected,
              label: `${this.dates(column.bar)} · ${this.exact(column.total, metric)}`,
              color: (index) => this.color(index),
              select: (selected) => this.update({ selected, expanded: null }),
            }),
          ),
        ],
      ),
      ui.row({ w: "full", justify: "between" }, [
        ui.text(this.i18n.Date(start, "monthDay"), {
          size: 11,
          color: "text-weak",
          mono: true,
        }),
        ui.text(`Peak ${this.format(peak, metric)}`, {
          size: 11,
          color: "text-weak",
          mono: true,
        }),
        ui.text(this.i18n.Date(this.now, "monthDay"), {
          size: 11,
          color: "text-weak",
          mono: true,
        }),
      ]),
    ])
  }

  private color(index: number): Color {
    return Dashboard.COLORS[index] ?? "text-weaker"
  }

  private dates({ from, to }: Bucket): string {
    const start = this.i18n.Date(from, "monthDay")
    const end = this.i18n.Date(to - 1, "monthDay")
    return start === end ? start : `${start} – ${end}`
  }

  private row({ row, index, amount, color }: Row): UiNode {
    const { group, metric, expanded } = this.filters
    const isOpen = expanded === row.name
    const other = group === "model" ? "provider" : "model"
    const breakdown = Usage.sort(row.breakdown, metric)
    const subtitle =
      breakdown.length === 1
        ? breakdown[0]?.name
        : `${breakdown.length} ${other}s`
    const share = amount > 0 ? row[metric] / amount : 0
    const label = this.exact(row, metric)
    return ui.col({ w: "full" }, [
      ui.row(
        {
          key: `${group}-${row.name}`,
          role: "button",
          focusable: true,
          cursor: "pointer",
          label: `${row.name}: ${label}`,
          w: "full",
          py: 11,
          align: "center",
          gap: 9,
          hover: "surface-hover",
          help: `${row.name} · ${label}`,
          onPress: () => this.update({ expanded: isOpen ? null : row.name }),
        },
        [
          ui.text(String(index + 1).padStart(2, "0"), {
            size: 11,
            mono: true,
            color: "text-weak",
          }),
          ui.box({ w: 9, h: 9, radius: 2, fill: color }),
          ui.col({ w: 0, grow: 1, gap: 3 }, [
            ui.text(row.name, {
              weight: "medium",
              size: 13,
              color: "text-strong",
              truncate: true,
            }),
            ui.text(subtitle ?? "", {
              size: 11,
              color: "text-weak",
              truncate: true,
            }),
          ]),
          ui.col({ align: "end", gap: 3 }, [
            ui.text(this.format(row, metric), {
              weight: "medium",
              size: 13,
              tabular: true,
            }),
            ui.text(this.percent(share), {
              size: 11,
              color: "text-weak",
              tabular: true,
            }),
          ]),
          ui.icon(isOpen ? "chevron-down" : "chevron-right", {
            size: 13,
            color: "icon-weak",
          }),
        ],
      ),
      isOpen &&
        ui.col({ w: "full", gap: 8, pl: 24, pb: 14 }, [
          ...breakdown.map((part) =>
            this.line(part.name, this.exact(part, metric)),
          ),
          this.breakdown(row),
        ]),
      ui.divider(),
    ])
  }

  private breakdown(total: Totals): UiNode {
    const input = total.input + total.read + total.write
    return ui.col({ w: "full", gap: 7 }, [
      this.tokenBars(total, false),
      this.line(
        "Cached input",
        input ? this.percent(total.read / input) : "N/A",
      ),
      ui.divider(),
      this.line("Total tokens", this.i18n.Number(total.tokens)),
      this.line("Steps", this.i18n.Number(total.steps)),
      this.line("Reported by OpenCode", this.money(total.reportedCost)),
      this.line("API equivalent", this.format(total, "cost")),
      this.line(
        "Priced coverage",
        total.tokens ? this.percent(Usage.coverage(total)) : "N/A",
      ),
      Usage.hasUnpriced(total) &&
        this.line("Unpriced tokens", this.i18n.Number(total.unpricedTokens)),
      ui.text(this.costFootnote(total), {
        size: 11,
        color: "text-weak",
        wrap: true,
      }),
    ])
  }

  private costFootnote(total: Totals): string {
    if (Usage.hasUnpriced(total)) {
      return "* Uses models.dev API rates where OpenCode reports $0; unpriced usage is not estimated. Not a charge."
    }
    if (Usage.hasEstimate(total)) {
      return "* Uses models.dev API rates where OpenCode reports $0. Not a charge."
    }
    return "OpenCode estimates, not a bill. Some providers report $0."
  }

  private line(name: string, value: string): UiNode {
    return ui.row({ w: "full", gap: 10, align: "center" }, [
      ui.text(name, {
        size: 12,
        color: "text-weak",
        truncate: true,
        grow: 1,
        w: 0,
        help: name,
      }),
      ui.text(value, { size: 12, mono: true, selectable: true }),
    ])
  }

  private money(value: number): string {
    return value > 0 && value < 0.01 ? "<$0.01" : `$${value.toFixed(2)}`
  }

  private format(total: Totals, metric: Metric): string {
    const value = total[metric]
    if (metric === "cost") {
      if (value === 0 && Usage.hasUnpriced(total)) return "Unpriced"
      return this.money(value) + (Usage.hasEstimate(total) ? "*" : "")
    }
    if (value < 10000) return this.i18n.Number(value)
    const power = Math.min(4, Math.floor(Math.log10(value) / 3))
    const divided = value / 1000 ** power
    return `${divided.toFixed(divided < 10 ? 2 : 1)}${" KMBT"[power]}`
  }

  private exact(total: Totals, metric: Metric): string {
    if (metric === "cost") return this.format(total, metric)
    return `${this.i18n.Number(total[metric])} ${this.metricName(metric)}`
  }

  private metricName(metric: Metric): string {
    const type = Dashboard.TYPES.find(({ id }) => id === metric)
    return type ? `${type.label.toLowerCase()} tokens` : metric
  }

  private percent(value: number): string {
    if (value > 0 && value < 0.001) return "<0.1%"
    return `${(value * 100).toFixed(1)}%`
  }

  private notice(text: string): UiNode {
    return ui.col({ w: "full", h: Charts.HEIGHT, center: true }, [
      ui.text(text, {
        role: "status",
        size: 13,
        color: "text-weak",
        wrap: true,
      }),
    ])
  }

  private retry(text: string): UiNode {
    return ui.col({ w: "full", gap: 10, align: "center" }, [
      ui.text(text, {
        role: "alert",
        size: 13,
        color: "text-weak",
        wrap: true,
      }),
      ui.button({ text: "Try again", onPress: () => this.refresh() }),
    ])
  }
}
