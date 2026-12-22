import { expect, test } from "vitest"
import { History } from "#gui/history"
import { model } from "./factories"

test.for([
  { period: "7d", days: 7, bars: 7 },
  { period: "30d", days: 30, bars: 30 },
  { period: "12w", days: 84, bars: 12 },
] as const)(
  "$period includes today, starts at local midnight and has no gaps",
  ({ period, days, bars }) => {
    const now = new Date(2026, 2, 10, 12).getTime()
    const range = History.range(period, now)
    const start = new Date(2026, 2, 11 - days).getTime()
    expect(range).toStrictEqual({ from: start, to: now })
    const buckets = History.buckets({ from: start, to: now }, period)
    expect(buckets).toHaveLength(bars)
    expect(buckets[0]?.from).toBe(start)
    expect(buckets.at(-1)?.to).toBe(now)
    expect(buckets.slice(1).map((b) => b.from)).toStrictEqual(
      buckets.slice(0, -1).map((b) => b.to),
    )
    expect(buckets.every((b) => new Date(b.from).getHours() === 0)).toBe(true)
  },
)

test("all time preserves the first recorded instant and bounds the chart size", () => {
  const from = new Date(2022, 0, 1, 3).getTime()
  const to = new Date(2026, 0, 1, 12).getTime()
  expect(History.range("all", to)).toStrictEqual({ to })
  const bars = History.buckets({ from, to }, "all")
  expect(bars.length).toBeLessThanOrEqual(31)
  expect(bars[0]?.from).toBe(from)
  expect(bars.at(-1)?.to).toBe(to)
})

test("rankings include steps that completed while the chart loaded", () => {
  const from = Date.UTC(2026, 3, 2, 10)
  const to = from + 1000
  const history = new History((path) => ({
    status: "ready",
    json: {
      data: {
        range: { from, to },
        activity: [{ date: "2026-04-02", steps: 1 }],
        models: [model.build({ steps: path.includes("&from=") ? 2 : 1 })],
      },
    },
  }))
  expect(history.snapshot("all", to)).toMatchObject({
    status: "ready",
    models: [{ steps: 2 }],
    chart: { status: "ready", bars: [{ models: [{ steps: 2 }] }] },
  })
})

test("an unavailable history slice never shows a partial chart as the full total", () => {
  const from = Date.UTC(2026, 3, 2, 10)
  const to = from + 1000
  const history = new History((path) =>
    path.includes("&from=")
      ? { status: "error" }
      : {
          status: "ready",
          json: {
            data: {
              range: { from, to },
              activity: [{ date: "2026-04-02", steps: 3 }],
              models: [model.build({ steps: 3 })],
            },
          },
        },
  )
  expect(history.snapshot("all", to)).toMatchObject({
    status: "ready",
    models: [{ steps: 3 }],
    chart: { status: "error" },
  })
})

test("a malformed response is not an empty usage report", () => {
  const history = new History(() => ({ status: "ready" }))
  expect(history.snapshot("7d", Date.now())).toStrictEqual({ status: "error" })
})
