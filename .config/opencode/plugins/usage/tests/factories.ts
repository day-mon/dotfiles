import type { SessionStatsModelUsage } from "@opencode/client"
import { Factory } from "fishery"

export const model = Factory.define<SessionStatsModelUsage>(() => ({
  model: { id: "alpha", providerID: "east" },
  steps: 1,
  cost: 0,
  tokens: { input: 1, output: 2, reasoning: 3, cache: { read: 4, write: 5 } },
}))
