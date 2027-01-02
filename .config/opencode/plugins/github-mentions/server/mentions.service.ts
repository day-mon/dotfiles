import type { Plugin } from "@opencode/plugin/effect"
import {
  Cache,
  Clock,
  Context,
  Data,
  Effect,
  Exit,
  Layer,
  Option,
  Schema,
} from "effect"
import { Snapshot, type Request } from "../contracts/github"
import { GitHub, type GitHubError, type Query } from "./github.client"

class Lookup extends Data.Class<Query & { key: string }> {}

export class Mentions extends Context.Service<
  Mentions,
  {
    readonly list: (request: Request) => Effect.Effect<Snapshot, GitHubError>
  }
>()("github-mentions/Mentions") {
  private static readonly SNAPSHOT_TTL_MS = 120_000
  private static readonly CACHE_CAPACITY = 64
  private static readonly SEARCH_TTL = "30 seconds"

  static layer(storage: Pick<Plugin.Context["storage"], "get" | "set">) {
    const ttl = this.SNAPSHOT_TTL_MS
    const capacity = this.CACHE_CAPACITY
    const searchTTL = this.SEARCH_TTL
    return Layer.effect(
      this,
      Effect.gen({ self: this }, function* () {
        const github = yield* GitHub
        const fetch = Effect.fn("Mentions.fetch")(function* (lookup: Lookup) {
          const items = yield* github.list(lookup)
          const snapshot = {
            items,
            expires: (yield* Clock.currentTimeMillis) + ttl,
          }
          if (!lookup.term) yield* storage.set(lookup.key, snapshot)
          return snapshot
        })
        const requests = yield* Cache.makeWith(fetch, {
          capacity,
          timeToLive: (exit, lookup) =>
            Exit.isSuccess(exit) && lookup.term ? searchTTL : 0,
        })
        const list = Effect.fn("Mentions.list")(function* ({
          kind,
          mode,
          term,
        }: Request) {
          const { scope, viewer } = yield* github.identity(kind)
          const key = JSON.stringify([
            "v1",
            scope.url,
            scope.id,
            viewer.id,
            kind,
          ])
          if (mode === "cached") {
            const cached = Schema.decodeUnknownOption(Snapshot)(
              yield* storage.get(key),
            )
            if (Option.isSome(cached)) return cached.value
          }
          return yield* Cache.get(
            requests,
            new Lookup({
              key,
              kind,
              url: scope.url,
              term: mode === "search" ? term : "",
            }),
          )
        })
        return this.of({ list })
      }),
    )
  }
}
