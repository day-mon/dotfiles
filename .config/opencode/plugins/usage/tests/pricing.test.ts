import { expect, test } from "vitest"
import { Pricing } from "../server/pricing/pricing.service"
import { Usage } from "../server/analytics/usage"
import { model } from "./factories"

test.for([
  {
    providerID: "openai",
    modelID: "gpt-6.3-astra",
    rate: [8, 40, 0.4, 10, 40],
  },
  {
    providerID: "openai",
    modelID: "gpt-6.3-astra-fast",
    rate: [16, 80, 0.8, 20, 80],
  },
  {
    providerID: "openai",
    modelID: "gpt-6.2-astra-ultrafast",
    rate: [24, 120, 1.2, 30, 120],
  },
  {
    providerID: "openai",
    modelID: "gpt-6-astra-fast",
    rate: [20, 100, 2, 25, 100],
  },
  {
    providerID: "openai",
    modelID: "gpt-5.6-sol",
    rate: [5, 30, 0.5, 6.25, 30],
  },
  {
    providerID: "opencode",
    modelID: "gpt-5.6-sol",
    rate: [4, 20, 0.4, 5, 20],
  },
  {
    providerID: "vercel",
    modelID: "openai/gpt-6.3-astra-fast",
    rate: [16, 80, 0.8, 20, 80],
  },
  {
    providerID: "alibaba",
    modelID: "qwen-plus",
    rate: [0.4, 1.2, 0.08, 0.5, 4],
  },
])(
  "maps $providerID/$modelID to its models.dev rate",
  ({ providerID, modelID, rate }) => {
    expect(Pricing.rate(providerID, modelID)).toStrictEqual(rate)
  },
)

test.for([
  { providerID: "litellm", modelID: "gpt-6.3-astra" },
  { providerID: "openai", modelID: "openai/gpt-6.3-astra-fast" },
  { providerID: "openai", modelID: "gpt-6.3-astra-unknown" },
])(
  "does not guess a rate for $providerID/$modelID",
  ({ providerID, modelID }) => {
    expect(Pricing.rate(providerID, modelID)).toBeUndefined()
  },
)

test("prices reasoning tokens at the models.dev reasoning rate", () => {
  const source = model.build({
    model: { id: "qwen-plus", providerID: "alibaba" },
    tokens: {
      input: 0,
      output: 1_000_000,
      reasoning: 2_000_000,
      cache: { read: 0, write: 0 },
    },
  })
  const total = Usage.totals([source])
  expect(total.cost).toBeCloseTo(1.2 + 8, 8)
  expect(total.estimatedCost).toBeCloseTo(9.2, 8)
  expect(total.unpricedTokens).toBe(0)
})

test("falls back to input and output rates when cache or reasoning rates are absent", () => {
  const source = model.build({
    model: { id: "gpt-4o", providerID: "openai" },
    tokens: {
      input: 0,
      output: 1_000_000,
      reasoning: 1_000_000,
      cache: { read: 0, write: 1_000_000 },
    },
  })
  const total = Usage.totals([source])
  expect(total.cost).toBeCloseTo(10 + 10 + 2.5, 8)
})

test("uses standard rates above a context-tier threshold", () => {
  const source = model.build({
    model: { id: "gpt-6.3-astra", providerID: "openai" },
    tokens: {
      input: 1_000_000,
      output: 0,
      reasoning: 0,
      cache: { read: 0, write: 0 },
    },
  })
  const total = Usage.totals([source])
  expect(total.cost).toBeCloseTo(8, 8)
  expect(total.estimatedCost).toBeCloseTo(8, 8)
  expect(total.unpricedTokens).toBe(0)
})

test("treats a known zero-price model as priced rather than unpriced", () => {
  const source = model.build({
    model: { id: "deepseek-v4.1-flash-free", providerID: "opencode" },
    tokens: {
      input: 1_000_000,
      output: 0,
      reasoning: 0,
      cache: { read: 0, write: 0 },
    },
  })
  const total = Usage.totals([source])
  expect(total).toMatchObject({
    cost: 0,
    estimatedCost: 0,
    unpricedTokens: 0,
  })
  expect(Usage.hasUnpriced(total)).toBe(false)
  expect(Usage.coverage(total)).toBe(1)
})
