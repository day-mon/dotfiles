import { Context, Effect, Schema } from "effect"
import * as Model from "effect/schema/Model"
import { SqlClient, SqlModel } from "effect/sql"
import { Snapshot, Decisions } from "../../contracts/usage"
import { migrate } from "./migrations/activity"

class ActivityRow extends Model.Class<ActivityRow>("ActivityRow")({
  id: Schema.String,
  snapshot: Schema.NullOr(Schema.fromJsonString(Snapshot)),
  overrides: Schema.NullOr(Schema.fromJsonString(Decisions)),
}) {}

export class Repository {
  static readonly open = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* migrate
    const rows = yield* SqlModel.makeRepository(ActivityRow, {
      tableName: "activity",
      idColumn: "id",
      spanPrefix: "usage.activity",
    })
    const load = Effect.gen(function* () {
      const result = yield* sql`SELECT id,snapshot,overrides FROM activity`
      return yield* Schema.decodeUnknownEffect(Schema.Array(ActivityRow))(
        result,
      )
    })
    const save = (snapshot: typeof Snapshot.Type) =>
      Effect.gen(function* () {
        const json = yield* Schema.encodeEffect(
          Schema.fromJsonString(Snapshot),
        )(snapshot)
        yield* sql`INSERT INTO activity(id,snapshot) VALUES (${snapshot.id},${json})
        ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot`
      })
    const index = (
      record: typeof Snapshot.Type,
      legacy: typeof Decisions.Type | undefined,
    ) => {
      if (!legacy) return save(record)
      const keys = Object.keys(legacy)
      if (!keys.length) return save(record)
      return sql.withTransaction(
        Effect.gen(function* () {
          yield* save(record)
          const json = yield* Schema.encodeEffect(
            Schema.fromJsonString(Decisions),
          )(legacy)
          yield* sql`UPDATE activity SET overrides=${json} WHERE id=${record.id} AND overrides IS NULL`
        }),
      )
    }
    const correct = (id: string, overrides: typeof Decisions.Type) =>
      Effect.gen(function* () {
        const json = yield* Schema.encodeEffect(
          Schema.fromJsonString(Decisions),
        )(overrides)
        yield* sql`INSERT INTO activity(id,overrides) VALUES (${id},${json})
        ON CONFLICT(id) DO UPDATE SET overrides=excluded.overrides`
      })
    const status = Effect.gen(function* () {
      const [count] = yield* sql<{
        sessions: number
      }>`SELECT count(*) AS sessions FROM activity`
      const [journal] = yield* sql<{
        journal_mode: string
      }>`PRAGMA journal_mode`
      return {
        sessions: count?.sessions ?? 0,
        journal: journal?.journal_mode ?? "unknown",
      }
    })
    const read = (id: string) =>
      rows
        .findById(id)
        .pipe(Effect.catchTag("NoSuchElementError", () => Effect.succeed(null)))
    return {
      load,
      index,
      save,
      correct,
      status,
      read,
      find: rows.findById,
      transaction: sql.withTransaction,
    }
  })
}
export class ActivityRepository extends Context.Service<
  ActivityRepository,
  Effect.Success<typeof Repository.open>
>()("usage/ActivityRepository") {}
