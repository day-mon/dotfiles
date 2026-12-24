// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type { Bucket, Ranking } from "../../contracts/usage"

interface Column {
  column: { bar: Bucket; parts: Map<string, number> }
  leaders: Ranking[]
  peak: number
  label: string
  selected: number | null
  select: (selected: number | null) => void
  color: (index: number) => Color
}

export class Charts {
  static label(label: string, active: boolean): UiNode {
    return ui.text(label, {
      w: 72,
      size: 12,
      weight: active ? "semibold" : "regular",
      color: active ? "text-strong" : "text-weak",
    })
  }
  static readonly HEIGHT = 128
  static share(share: number, fill: Color): UiNode {
    return ui.row({ w: 0, grow: 1, h: 7 }, [
      share > 0 && ui.box({ w: 0, grow: share * 100, fill, h: 7 }),
      share < 1 &&
        ui.box({ w: 0, grow: (1 - share) * 100, fill: "border-weak", h: 7 }),
    ])
  }
  static column({
    column,
    leaders,
    peak,
    label,
    selected,
    color,
    select,
  }: Column): UiNode {
    const { bar, parts } = column
    const active = selected === bar.from
    const blocks = leaders.flatMap(({ name }, index) => {
      const amount = parts.get(name) ?? 0
      if (amount <= 0) return []
      return [
        ui.box({
          w: "full",
          h: (this.HEIGHT * amount) / peak,
          fill: color(index),
        }),
      ]
    })
    return ui.col(
      {
        w: 0,
        grow: 1,
        h: this.HEIGHT,
        justify: "end",
        role: "button",
        key: `bar-${bar.from}`,
        label,
        help: label,
        focusable: true,
        cursor: "pointer",
        hover: "surface-hover",
        opacity: selected === null || active ? 1 : 0.35,
        onPress: () => select(active ? null : bar.from),
      },
      blocks.toReversed(),
    )
  }
}
