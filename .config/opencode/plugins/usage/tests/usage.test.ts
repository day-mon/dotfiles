import { expect, test } from "vitest"
import { Usage } from "#gui/usage"
import { model } from "./factories"

test("counts each token category once, including both sides of the cache", () => {
  expect(Usage.totals([model.build({ steps: 3, cost: 0.07 })])).toStrictEqual({
    input: 1,
    output: 2,
    reasoning: 3,
    read: 4,
    write: 5,
    tokens: 15,
    steps: 3,
    cost: 0.07,
  })
})

test("merges variants by model without losing the provider breakdown", () => {
  const rows = [
    model.build({ model: { variant: "fast" } }),
    model.build({ model: { variant: "slow" } }),
    model.build({ model: { providerID: "west" } }),
    model.build({ model: { id: "beta" }, cost: 1.25 }),
  ]
  const models = Usage.rank(rows, { group: "model", metric: "tokens" })
  expect(models.map((r) => [r.name, r.tokens, r.sources.length])).toStrictEqual(
    [
      ["alpha", 45, 3],
      ["beta", 15, 1],
    ],
  )
  const providers = Usage.rank(rows, { group: "provider", metric: "tokens" })
  expect(providers.map((r) => [r.name, r.tokens])).toStrictEqual([
    ["east", 45],
    ["west", 15],
  ])
  expect(Usage.rank(rows, { group: "model", metric: "cost" })[0]?.name).toBe(
    "beta",
  )
})

test("keeps identically named models from different providers visible in a drill-down", () => {
  const rows = [
    model.build(),
    model.build({ model: { providerID: "west" }, steps: 4 }),
  ]
  const providers = Usage.rank(rows, { group: "provider", metric: "steps" })
  expect(providers.map((r) => [r.name, r.steps])).toStrictEqual([
    ["west", 4],
    ["east", 1],
  ])
})

test("empty history has no rankings or synthetic activity", () => {
  expect(Usage.rank([], { group: "model", metric: "tokens" })).toStrictEqual([])
  expect(Usage.totals([]).tokens).toBe(0)
})
