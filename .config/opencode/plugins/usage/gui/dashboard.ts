// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type { Bucket, Chart, Period, Snapshot } from "./history"
import {
  Usage,
  type Metric,
  type Ranking,
  type Selection,
  type Totals,
} from "./usage"

export interface Viewport {
  width: number
  close?: () => void
}

interface Filters extends Selection {
  period: Period
  expanded: string | null
  selected: number | null
}

interface Column {
  bar: Bucket
  total: Totals
  parts: Map<string, number>
}

export class Dashboard {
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
  private static readonly HEIGHT = 128
  private static readonly PERIODS = [
    { id: "7d", label: "7D" },
    { id: "30d", label: "30D" },
    { id: "12w", label: "12W" },
    { id: "all", label: "All" },
  ] as const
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

  constructor(i18n: I18nService, changed: ScriptSignal) {
    this.i18n = i18n
    this.changed = changed
  }

  get period(): Period {
    return this.filters.period
  }

  get timestamp(): number {
    return this.now
  }

  refresh(): void {
    this.now = Date.now()
    this.update({ selected: null })
  }

  private update(patch: Partial<Filters>): void {
    this.filters = { ...this.filters, ...patch }
    this.changed.Fire()
  }

  render(snapshot: Snapshot, viewport: Viewport): UiNode {
    return ui.col({ w: "full", h: "full", scrollY: true }, [
      ui.col({ w: "full", pad: viewport.width < 400 ? 12 : 20, gap: 18 }, [
        this.header(viewport),
        ...this.content(snapshot),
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
      ui.segmented({
        label: "History range",
        value: this.period,
        showLabels: true,
        items: [...Dashboard.PERIODS],
        onChange: ({ value }) => {
          const period = Dashboard.PERIODS.find((item) => item.id === value)?.id
          if (!period || period === this.period) return
          this.now = Date.now()
          this.update({ period, selected: null, expanded: null })
        },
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

  private content(snapshot: Snapshot): UiNode[] {
    if (snapshot.status === "loading") return [this.notice("Loading usage…")]
    if (snapshot.status === "error")
      return [this.retry("Could not read local OpenCode statistics.")]
    const { chart, models } = snapshot
    if (!models.length)
      return [this.notice("No recorded model usage in this period.")]
    const { group, metric, selected } = this.filters
    const total = Usage.totals(models)
    const leaders = Usage.rank(models, this.filters)
    const bar =
      chart.status === "ready"
        ? chart.bars.find((b) => b.from === selected)
        : undefined
    const rows = bar ? Usage.rank(bar.models, this.filters) : leaders
    const visible = bar ? Usage.totals(bar.models) : total
    return [
      this.metrics(total),
      ui.row({ w: "full", align: "center", justify: "between" }, [
        ui.segmented({
          label: "Group usage by",
          value: group,
          showLabels: true,
          items: [
            { id: "model", label: "Models" },
            { id: "provider", label: "Providers" },
          ],
          onChange: ({ value }) => {
            if (value === "model" || value === "provider")
              this.update({ group: value, expanded: null })
          },
        }),
        ui.text(this.periodLabel(), { size: 12, color: "text-weak" }),
      ]),
      this.chart(chart, leaders),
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

  private periodLabel(): string {
    if (this.period === "12w") return "12 weeks · Weekly"
    if (this.period === "all") return "All time"
    return this.period === "7d" ? "7 days · Daily" : "30 days · Daily"
  }

  private metrics(total: Totals): UiNode {
    return ui.col({ w: "full", gap: 8 }, [
      ui.row({ w: "full", gap: 10 }, [
        this.metric("tokens", total),
        this.metric("steps", total),
        this.metric("cost", total),
      ]),
      Usage.hasEstimate(total) &&
        ui.text(
          `* ${this.money(total.cost - total.reportedCost)} at Astra API rates + ${this.money(total.reportedCost)} reported by OpenCode. Not a bill.`,
          { size: 11, color: "text-weak", wrap: true },
        ),
    ])
  }

  private metric(metric: Metric, total: Totals): UiNode {
    const active = metric === this.filters.metric
    const hasEstimate = Usage.hasEstimate(total)
    const value = this.format(total, metric)
    const label = {
      tokens: "Tokens",
      steps: "Steps",
      cost: hasEstimate ? "API equiv." : "Est. cost",
    }[metric]
    const help = {
      tokens: "Includes reasoning and cached tokens",
      steps: "Model steps, not user prompts",
      cost: hasEstimate
        ? "OpenCode’s reported cost plus Astra API estimates for zero-cost usage."
        : "Reported by OpenCode, not an invoice. Some providers report zero.",
    }[metric]
    return ui.col(
      {
        key: metric,
        role: "button",
        focusable: true,
        label: `${label}: ${this.exact(total, metric)}`,
        w: 0,
        grow: 1,
        gap: 4,
        pt: 6,
        hover: "surface-hover",
        cursor: "pointer",
        help,
        onPress: () => this.update({ metric }),
      },
      [
        ui.text(label, { size: 12, color: "text-weak" }),
        ui.text(value, {
          size: value.length > 8 ? 16 : 18,
          lineHeight: 23,
          weight: "semibold",
          tabular: true,
          color: "text-strong",
          truncate: true,
        }),
        ui.box({
          w: "full",
          h: 2,
          mt: 5,
          fill: active ? "text-strong" : "border-weak",
        }),
      ],
    )
  }

  private chart(chart: Chart, leaders: Ranking[]): UiNode {
    if (chart.status === "loading") return this.notice("Loading history…")
    if (chart.status === "error")
      return this.retry("Could not load the chart. Totals are still available.")
    const { metric } = this.filters
    const columns = chart.bars.map((bar) => {
      const parts = new Map<string, number>()
      for (const row of Usage.rank(bar.models, this.filters))
        parts.set(row.name, row[metric])
      return { bar, parts, total: Usage.totals(bar.models) }
    })
    const peak = columns.reduce<Totals>(
      (best, { total }) => (total[metric] > best[metric] ? total : best),
      Usage.totals([]),
    )
    if (!peak[metric])
      return this.notice(`No ${metric} recorded for this period.`)
    const start = columns[0]?.bar.from ?? this.now
    const height = Dashboard.HEIGHT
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
            this.column({ column, leaders, peak: peak[metric] }),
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

  private column({
    column,
    leaders,
    peak,
  }: {
    column: Column
    leaders: Ranking[]
    peak: number
  }): UiNode {
    const { selected, metric } = this.filters
    const { bar, parts, total } = column
    const label = `${this.dates(bar)} · ${this.exact(total, metric)}`
    const active = selected === bar.from
    const blocks: UiNode[] = []
    for (const [index, leader] of leaders.entries()) {
      const amount = parts.get(leader.name) ?? 0
      if (amount <= 0) continue
      blocks.push(
        ui.box({
          w: "full",
          h: (Dashboard.HEIGHT * amount) / peak,
          fill: this.color(index),
        }),
      )
    }
    return ui.col(
      {
        w: 0,
        grow: 1,
        h: Dashboard.HEIGHT,
        justify: "end",
        role: "button",
        key: `bar-${bar.from}`,
        label,
        help: label,
        focusable: true,
        cursor: "pointer",
        hover: "surface-hover",
        opacity: selected === null || active ? 1 : 0.35,
        onPress: () =>
          this.update({ selected: active ? null : bar.from, expanded: null }),
      },
      blocks.toReversed(),
    )
  }

  private color(index: number): Color {
    return Dashboard.COLORS[index] ?? "text-weaker"
  }

  private dates({ from, to }: Bucket): string {
    const start = this.i18n.Date(from, "monthDay")
    const end = this.i18n.Date(to - 1, "monthDay")
    return start === end ? start : `${start} – ${end}`
  }

  private row({
    row,
    index,
    amount,
    color,
  }: {
    row: Ranking
    index: number
    amount: number
    color: Color
  }): UiNode {
    const { group, metric, expanded } = this.filters
    const isOpen = expanded === row.name
    const other = group === "model" ? "provider" : "model"
    const breakdown = Usage.rank(row.sources, { group: other, metric })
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
    const hasEstimate = Usage.hasEstimate(total)
    return ui.col({ w: "full", gap: 7 }, [
      this.line("Input", this.i18n.Number(total.input)),
      this.line("Output", this.i18n.Number(total.output)),
      this.line("Reasoning", this.i18n.Number(total.reasoning)),
      this.line("Cache read", this.i18n.Number(total.read)),
      this.line("Cache write", this.i18n.Number(total.write)),
      this.line(
        "Cached input",
        input ? this.percent(total.read / input) : "N/A",
      ),
      ui.divider(),
      this.line("Total tokens", this.i18n.Number(total.tokens)),
      this.line("Steps", this.i18n.Number(total.steps)),
      this.line("Reported by OpenCode", this.money(total.reportedCost)),
      hasEstimate && this.line("API equivalent", this.format(total, "cost")),
      ui.text(
        hasEstimate
          ? "* Uses Astra API rates where OpenCode reports $0. Not a charge."
          : "OpenCode estimates, not a bill. Some providers report $0.",
        { size: 11, color: "text-weak", wrap: true },
      ),
    ])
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
    if (metric === "cost")
      return this.money(value) + (Usage.hasEstimate(total) ? "*" : "")
    if (value < 10000) return this.i18n.Number(value)
    const power = Math.min(4, Math.floor(Math.log10(value) / 3))
    const divided = value / 1000 ** power
    return `${divided.toFixed(divided < 10 ? 2 : 1)}${" KMBT"[power]}`
  }

  private exact(total: Totals, metric: Metric): string {
    if (metric === "cost") return this.format(total, metric)
    return `${this.i18n.Number(total[metric])} ${metric}`
  }

  private percent(value: number): string {
    if (value > 0 && value < 0.001) return "<0.1%"
    return `${(value * 100).toFixed(1)}%`
  }

  private notice(text: string): UiNode {
    return ui.col({ w: "full", h: Dashboard.HEIGHT, center: true }, [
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
