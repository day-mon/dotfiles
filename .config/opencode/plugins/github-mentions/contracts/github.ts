import { Schema } from "effect"

export const Kind = Schema.Literals(["pr", "issue", "review"])
export type Kind = typeof Kind.Type

export const Items = Schema.Array(
  Schema.Struct({
    number: Schema.Int,
    title: Schema.String,
    url: Schema.String,
    author: Schema.Struct({ login: Schema.String }),
    repository: Schema.optional(
      Schema.Struct({ nameWithOwner: Schema.String }),
    ),
    state: Schema.Literals(["OPEN", "CLOSED", "MERGED"]),
    isDraft: Schema.optional(Schema.Boolean),
  }),
)
export type Items = typeof Items.Type

export const Snapshot = Schema.Struct({ items: Items, expires: Schema.Number })
export type Snapshot = typeof Snapshot.Type
export const Request = Schema.Struct({
  kind: Kind,
  mode: Schema.Literals(["cached", "refresh", "search"]),
  term: Schema.String.check(Schema.isMaxLength(128)),
})
export type Request = typeof Request.Type

export const Failure = Schema.Literals([
  "process",
  "authentication",
  "command",
  "timeout",
  "response",
])
export type Failure = typeof Failure.Type
