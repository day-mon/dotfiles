import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Effect, Layer } from "effect"
import { mkdir } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { ActivityRepository, Repository } from "./activity.repository"

const directory = join(
  homedir(),
  "Library/Application Support/rune-opencode.stable/plugin-data/opencode-usage",
)
const sqlite = Layer.unwrap(
  Effect.gen(function* () {
    yield* Effect.tryPromise(() =>
      mkdir(directory, { recursive: true, mode: 0o700 }),
    )
    return SqliteClient.layer({
      filename: join(directory, "analytics.db"),
      create: true,
    })
  }),
)
export const database = Layer.effect(ActivityRepository, Repository.open).pipe(
  Layer.provide(sqlite),
)
