import { assert, it as test } from "@effect/vitest"
import { Context, Effect, Layer, Ref, type Schema } from "effect"
import { TestClock } from "effect/testing"
import type { Request } from "../contracts/github"
import { GitHub, GitHubError } from "../server/github.client"
import { Mentions } from "../server/mentions.service"

const search = { kind: "pr", mode: "search", term: "auth" } satisfies Request
const cached = { kind: "pr", mode: "cached", term: "" } satisfies Request

const setup = Effect.gen(function* () {
  const storage = yield* Ref.make(new Map<string, Schema.Json>())
  const viewer = yield* Ref.make("first")
  const calls = yield* Ref.make(0)
  const failure = yield* Ref.make(false)
  const github = Layer.succeed(
    GitHub,
    GitHub.of({
      identity: () =>
        Ref.get(viewer).pipe(
          Effect.map((id) => ({
            viewer: { id },
            scope: { id: "repo", url: "https://github.com/example/project" },
          })),
        ),
      list: Effect.fn(function* () {
        yield* Ref.update(calls, (n) => n + 1)
        if (yield* Ref.get(failure))
          return yield* new GitHubError({ reason: "authentication" })
        return []
      }),
    }),
  )
  const layer = Mentions.layer({
    get: (key) => Ref.get(storage).pipe(Effect.map((rows) => rows.get(key))),
    set: (key, value) =>
      Ref.update(storage, (rows) => new Map(rows).set(key, value)),
  }).pipe(Layer.provide(github))
  const { list } = Context.get(yield* Layer.build(layer), Mentions)
  return { calls, storage, viewer, failure, list }
})

test.effect(
  "live results expire after 30 seconds and never replace persistent lists",
  () =>
    Effect.gen(function* () {
      const { list, calls, storage } = yield* setup
      yield* list(search)
      yield* TestClock.adjust("29 seconds")
      yield* list(search)
      assert.strictEqual(yield* Ref.get(calls), 1)
      yield* TestClock.adjust("2 seconds")
      yield* list(search)
      assert.strictEqual(yield* Ref.get(calls), 2)
      assert.strictEqual((yield* Ref.get(storage)).size, 0)
    }),
)

test.effect("persistent and live results cannot cross GitHub accounts", () =>
  Effect.gen(function* () {
    const { list, calls, viewer, storage } = yield* setup
    yield* list(cached)
    yield* list(cached)
    yield* list(search)
    yield* Ref.set(viewer, "second")
    yield* list(cached)
    yield* list(search)
    assert.strictEqual((yield* Ref.get(storage)).size, 2)
    assert.strictEqual(yield* Ref.get(calls), 4)
  }),
)

test.effect(
  "authentication failures remain typed and do not poison live results",
  () =>
    Effect.gen(function* () {
      const { list, failure } = yield* setup
      yield* Ref.set(failure, true)
      const error = yield* Effect.flip(list(search))
      assert.strictEqual(error.reason, "authentication")
      yield* Ref.set(failure, false)
      assert.deepStrictEqual((yield* list(search)).items, [])
    }),
)
