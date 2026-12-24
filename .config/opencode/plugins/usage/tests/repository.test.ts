import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { Repository } from "../server/database/activity.repository"

test("refreshing a snapshot preserves corrections and rerunning migrations keeps both", async () => {
  const program = Effect.gen(function* () {
    const db = yield* Repository.open
    const id = "session's id"
    const initial = { id, updated: 1, turns: [], assignments: [] }
    yield* db.save(initial)
    yield* db.correct(id, { prompt: "new" })
    yield* db.save({ ...initial, updated: 2 })
    const reopened = yield* Repository.open
    return yield* reopened.find(id)
  })
  const row = await Effect.runPromise(
    program.pipe(Effect.provide(SqliteClient.layer({ filename: ":memory:" }))),
  )
  expect(row.snapshot?.updated).toBe(2)
  expect(row.overrides).toStrictEqual({ prompt: "new" })
})

test("a stale desktop cache cannot restore a task correction the user cleared", async () => {
  const program = Effect.gen(function* () {
    const db = yield* Repository.open
    const record = { id: "session", updated: 1, turns: [], assignments: [] }
    const legacy = { prompt: "new" }
    yield* db.index(record, legacy)
    const imported = yield* db.find(record.id)
    yield* db.correct(record.id, {})
    yield* db.index({ ...record, updated: 2 }, legacy)
    const refreshed = yield* db.find(record.id)
    return [imported.overrides, refreshed.overrides]
  })
  const result = await Effect.runPromise(
    program.pipe(Effect.provide(SqliteClient.layer({ filename: ":memory:" }))),
  )
  expect(result).toStrictEqual([{ prompt: "new" }, {}])
})
