import { expect, test } from "vitest"
import { Factory } from "fishery"
import { Activity } from "../server/analytics/activity"
import type { SessionRecord } from "../contracts/usage"

const record = Factory.define<SessionRecord>(({ sequence }) => ({
  id: `session-${sequence}`,
  updated: 0,
  assignments: [],
  turns: [],
}))

test("overlapping agents count once and the earlier agent resumes", () => {
  const first = record.build({ turns: [{ id: "a", start: 0, end: 100 }] })
  const second = record.build({ turns: [{ id: "b", start: 20, end: 50 }] })
  const result = Activity.summarize([first, second], {
    mode: "agent",
    gapMinutes: 10,
    from: 10,
    to: 90,
  })
  expect(result.total).toBe(80)
  expect(result.bySession).toStrictEqual([
    [first.id, 50],
    [second.id, 30],
  ])
})

test("active time spans sessions but excludes long gaps and trailing time", () => {
  const first = record.build({
    turns: [
      { id: "a", start: 0, end: null },
      { id: "c", start: 130000, end: null },
    ],
  })
  const second = record.build({ turns: [{ id: "b", start: 60000, end: null }] })
  const result = Activity.summarize([first, second], {
    mode: "active",
    gapMinutes: 1,
    to: 200000,
  })
  expect(result.rows).toStrictEqual([["Unclassified", 60000]])
  expect(result.bySession).toStrictEqual([[first.id, 60000]])
})

test("idle events close only preceding prompts", () => {
  const turns = Activity.turns(
    [
      { id: "a", time: { created: 2 } },
      { id: "b", time: { created: 5 } },
    ],
    [1, 4],
  )
  expect(turns.map((turn) => turn.end)).toStrictEqual([4, null])
})
