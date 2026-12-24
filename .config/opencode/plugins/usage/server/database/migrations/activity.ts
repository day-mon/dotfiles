import { Effect } from "effect"
import { Migrator, SqlClient } from "effect/sql"
const run = Migrator.make({})
export const migrate = run({
  loader: Migrator.fromRecord({
    "001_activity": Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql`CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY,snapshot TEXT,overrides TEXT)`
    }),
  }),
})
