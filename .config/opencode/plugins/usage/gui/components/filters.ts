// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type { Period, Selection } from "../../contracts/usage"

interface GroupFilter {
  group: Selection["group"]
  period: Period
  select: (group: Selection["group"]) => void
}
export class Filters {
  private static readonly PERIODS = [
    { id: "7d", label: "7D", description: "7 days · Daily" },
    { id: "30d", label: "30D", description: "30 days · Daily" },
    { id: "12w", label: "12W", description: "12 weeks · Weekly" },
    { id: "all", label: "All", description: "All time" },
  ] as const
  static period(period: Period, select: (period: Period) => void): UiNode {
    return ui.segmented({
      label: "History range",
      value: period,
      showLabels: true,
      items: this.PERIODS.map(({ id, label }) => ({ id, label })),
      onChange: ({ value }) => {
        const item = this.PERIODS.find((option) => option.id === value)
        if (item && item.id !== period) select(item.id)
      },
    })
  }
  static group({ group, period, select }: GroupFilter): UiNode {
    const item = this.PERIODS.find((option) => option.id === period)
    return ui.row({ w: "full", align: "center", justify: "between" }, [
      ui.segmented({
        label: "Group usage by",
        value: group,
        showLabels: true,
        items: [
          { id: "model", label: "Models" },
          { id: "provider", label: "Providers" },
        ],
        onChange: ({ value }) => {
          if (value === "model" || value === "provider") select(value)
        },
      }),
      ui.text(item?.description ?? period, { size: 12, color: "text-weak" }),
    ])
  }
}
