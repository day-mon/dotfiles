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
}

export interface Ranking extends Totals {
  name: string
  sources: Source[]
}

export class Usage {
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
    }
    for (const { tokens, steps, cost } of sources) {
      total.input += tokens.input
      total.output += tokens.output
      total.reasoning += tokens.reasoning
      total.read += tokens.cache.read
      total.write += tokens.cache.write
      total.steps += steps
      total.cost += cost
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
