import type { SessionStatsModelUsage as Source } from "@opencode/client"
import { Pricing } from "../pricing/pricing.service"

export type Group = "model" | "provider"
export type TokenType = "input" | "output" | "reasoning" | "read" | "write"
export type Metric = "tokens" | TokenType | "steps" | "cost"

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
  estimatedCost: number
  unpricedTokens: number
}

export interface Ranking extends Totals {
  name: string
  sources: Source[]
}

export class Usage {
  static hasEstimate({ estimatedCost }: Totals): boolean {
    return estimatedCost > 0
  }

  static hasUnpriced({ unpricedTokens }: Totals): boolean {
    return unpricedTokens > 0
  }

  static coverage({ tokens, unpricedTokens }: Totals): number {
    if (tokens === 0) return 1
    return (tokens - unpricedTokens) / tokens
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
      estimatedCost: 0,
      unpricedTokens: 0,
    }
    for (const source of sources) {
      const { tokens, steps, cost, model } = source
      total.input += tokens.input
      total.output += tokens.output
      total.reasoning += tokens.reasoning
      total.read += tokens.cache.read
      total.write += tokens.cache.write
      total.steps += steps
      if (cost !== 0) {
        total.reportedCost += cost
        continue
      }
      const estimate = Pricing.estimate({
        providerID: model.providerID,
        modelID: model.id,
        tokens,
      })
      if (estimate.status === "priced") {
        total.estimatedCost += estimate.cost
        continue
      }
      total.unpricedTokens +=
        tokens.input +
        tokens.output +
        tokens.reasoning +
        tokens.cache.read +
        tokens.cache.write
    }
    total.tokens =
      total.input + total.output + total.reasoning + total.read + total.write
    total.cost = total.reportedCost + total.estimatedCost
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
