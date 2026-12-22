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
    reportedCost: 0.07,
  })
})

test.for([
  { id: "gpt-6.3-astra", usd: 23.6 },
  { id: "gpt-6.3-astra-fast", usd: 47.2 },
  { id: "gpt-6.2-astra", usd: 23.6 },
  { id: "gpt-6.2-astra-fast", usd: 47.2 },
  { id: "gpt-6.2-astra-ultrafast", usd: 70.8 },
  { id: "gpt-6-astra", usd: 31.5 },
  { id: "gpt-6-astra-fast", usd: 63 },
  { id: "gpt-6-astra-ultrafast", usd: 189 },
])("$id uses its API tier for zero-cost usage", ({ id, usd }) => {
  const source = model.build({
    model: { id, providerID: "openai", variant: "xhigh" },
    tokens: {
      input: 1_000_000,
      output: 200_000,
      reasoning: 50_000,
      cache: { read: 4_000_000, write: 400_000 },
    },
  })
  const total = Usage.totals([source])
  expect(total.cost).toBeCloseTo(usd, 8)
  expect(Usage.hasEstimate(total)).toBe(true)
  expect(total.reportedCost).toBe(0)
  expect(source.cost).toBe(0)
})

test.for([
  { id: "gpt-6.3-astra-fast", providerID: "openai", cost: 0.42 },
  { id: "gpt-6.3-astra-fast", providerID: "proxy", cost: 0 },
  { id: "gpt-6.3-astra-unknown", providerID: "openai", cost: 0 },
])(
  "preserves $providerID/$id reported cost of $cost",
  ({ id, providerID, cost }) => {
    const source = model.build({ model: { id, providerID }, cost })
    const total = Usage.totals([source])
    expect(total).toMatchObject({ cost, reportedCost: cost })
    expect(Usage.hasEstimate(total)).toBe(false)
  },
)

test.for(["model", "provider"] as const)(
  "ranks by API equivalent without double-counting paid usage by $0",
  (group) => {
    const astra = { id: "gpt-6.3-astra-fast", providerID: "openai" }
    const rows = [
      model.build({ cost: 5 }),
      model.build({ model: astra, cost: 1 }),
      model.build({
        model: { ...astra, variant: "medium" },
        tokens: {
          input: 500_000,
          output: 0,
          reasoning: 0,
          cache: { read: 0, write: 0 },
        },
      }),
    ]
    expect(Usage.totals(rows)).toMatchObject({ cost: 14, reportedCost: 6 })
    expect(Usage.rank(rows, { group, metric: "cost" })).toMatchObject([
      { cost: 9, reportedCost: 1 },
      { cost: 5, reportedCost: 5 },
    ])
  },
)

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
