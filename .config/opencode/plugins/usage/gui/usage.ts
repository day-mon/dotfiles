import type { SessionStatsModelUsage as Source } from "@opencode/client"

export type Group = "model" | "provider"
export type Metric = "tokens" | "steps" | "cost"

export interface Selection {
  group: Group
  metric: Metric
}

export interface Totals {
  tokens: number
  input: number
  output: number
  reasoning: number
  read: number
  write: number
  steps: number
  cost: number
  reportedCost: number
}

export interface Ranking extends Totals {
  name: string
  sources: Source[]
}

export class Usage {
  // USD per 1M, short context (Astra capped at 272k), 2026-12-22: https://developers.openai.com/api/docs/pricing
  private static readonly ASTRA_RATES = new Map([
    ["gpt-6.3-astra", { input: 8, read: 0.4, write30m: 10, output: 40 }],
    ["gpt-6.3-astra-fast", { input: 16, read: 0.8, write30m: 20, output: 80 }],
    ["gpt-6.2-astra", { input: 8, read: 0.4, write30m: 10, output: 40 }],
    ["gpt-6.2-astra-fast", { input: 16, read: 0.8, write30m: 20, output: 80 }],
    [
      "gpt-6.2-astra-ultrafast",
      { input: 24, read: 1.2, write30m: 30, output: 120 },
    ],
    ["gpt-6-astra", { input: 10, read: 1, write30m: 12.5, output: 50 }],
    ["gpt-6-astra-fast", { input: 20, read: 2, write30m: 25, output: 100 }],
    [
      "gpt-6-astra-ultrafast",
      { input: 60, read: 6, write30m: 75, output: 300 },
    ],
  ])

  static hasEstimate({ cost, reportedCost }: Totals): boolean {
    return cost > reportedCost
  }

  private static cost({ model, tokens, cost }: Source): number {
    if (cost !== 0 || model.providerID !== "openai") return cost
    const rate = this.ASTRA_RATES.get(model.id)
    if (!rate) return cost
    return (
      (tokens.input * rate.input +
        tokens.cache.read * rate.read +
        tokens.cache.write * rate.write30m +
        (tokens.output + tokens.reasoning) * rate.output) /
      1_000_000
    )
  }

  static totals(sources: Source[]): Totals {
    const total = {
      tokens: 0,
      input: 0,
      output: 0,
      reasoning: 0,
      read: 0,
      write: 0,
      steps: 0,
      cost: 0,
      reportedCost: 0,
    }
    for (const source of sources) {
      const { tokens, steps, cost } = source
      total.input += tokens.input
      total.output += tokens.output
      total.reasoning += tokens.reasoning
      total.read += tokens.cache.read
      total.write += tokens.cache.write
      total.steps += steps
      total.reportedCost += cost
      total.cost += this.cost(source)
    }
    total.tokens =
      total.input + total.output + total.reasoning + total.read + total.write
    return total
  }

  static rank(sources: Source[], { group, metric }: Selection): Ranking[] {
    const groups = new Map<string, Source[]>()
    for (const source of sources) {
      const name = group === "model" ? source.model.id : source.model.providerID
      const rows = groups.get(name) ?? []
      rows.push(source)
      groups.set(name, rows)
    }
    const rankings: Ranking[] = []
    for (const [name, rows] of groups) {
      rankings.push({ name, sources: rows, ...this.totals(rows) })
    }
    return rankings.toSorted(
      (a, b) => b[metric] - a[metric] || b.tokens - a.tokens,
    )
  }
}
