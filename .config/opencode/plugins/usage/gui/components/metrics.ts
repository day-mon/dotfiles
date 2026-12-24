import type { Metric, Totals } from "../../contracts/usage"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
interface MetricButton {
  metric: "tokens" | "steps" | "cost"
  total: Totals
  active: boolean
  exact: string
  value: string
  onPress: () => void
}
export class Usage {
  static metric({
    metric,
    total,
    active,
    value,
    exact,
    onPress,
  }: MetricButton): UiNode {
    const equivalent = this.hasEstimate(total) || this.hasUnpriced(total)
    const label = {
      tokens: "Tokens",
      steps: "Steps",
      cost: equivalent ? "API equiv." : "Est. cost",
    }[metric]
    const help = {
      tokens: "Includes reasoning and cached tokens",
      steps: "Model steps, not user prompts",
      cost: equivalent
        ? "OpenCode’s reported cost plus models.dev API estimates for zero-cost usage. Unpriced usage is excluded."
        : "Reported by OpenCode, not an invoice. Some providers report zero.",
    }[metric]
    return ui.col(
      {
        key: metric,
        role: "button",
        focusable: true,
        label: `${label}: ${exact}`,
        w: 0,
        grow: 1,
        gap: 4,
        pt: 6,
        hover: "surface-hover",
        cursor: "pointer",
        help,
        onPress,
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
  static action(label: string, active: boolean): string {
    return active ? "Show all tokens" : `Chart ${label.toLowerCase()} tokens`
  }
  static sort<T extends Totals>(rows: readonly T[], metric: Metric): T[] {
    return rows.toSorted((a, b) => b[metric] - a[metric] || b.tokens - a.tokens)
  }
  static hasEstimate(total: Totals): boolean {
    return total.estimatedCost > 0
  }
  static hasUnpriced(total: Totals): boolean {
    return total.unpricedTokens > 0
  }
  static coverage(total: Totals): number {
    return total.tokens ? 1 - total.unpricedTokens / total.tokens : 1
  }
}
