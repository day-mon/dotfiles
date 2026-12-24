import {
  OpenCode,
  type OpenCodeClient,
  type SessionInfo,
} from "@opencode/client"
import { Service } from "@opencode/client/service"
import { Context, Effect, Layer } from "effect"
import type { Prompt } from "../../contracts/usage"
import { Activity } from "../analytics/activity"

export class SessionService extends Context.Service<
  SessionService,
  Effect.Effect<OpenCodeClient, unknown>
>()("usage/OpenCode") {
  static readonly layer = Layer.effect(
    this,
    Effect.cached(
      Effect.gen(function* () {
        const endpoint = yield* Effect.tryPromise(() => Service.discover())
        if (!endpoint)
          return yield* Effect.fail(
            new Error("OpenCode local service unavailable"),
          )
        return OpenCode.make({
          baseUrl: endpoint.url,
          headers: Service.headers(endpoint),
        })
      }),
    ),
  )

  static readonly list = Effect.gen(function* () {
    const client = yield* SessionService.pipe(Effect.flatten)
    const seen = new Set<string>()
    const sessions = new Map<string, SessionInfo>()
    let cursor: string | undefined
    do {
      const page = yield* Effect.tryPromise((signal) =>
        client.session.list({ limit: 100, order: "desc", cursor }, { signal }),
      )
      for (const session of page.data.filter((row) => !row.parentID))
        sessions.set(session.id, session)
      cursor = page.cursor.next ?? undefined
      if (cursor && seen.has(cursor))
        return yield* Effect.fail(new Error("Repeated session page"))
      if (cursor) seen.add(cursor)
    } while (cursor)
    return sessions
  })

  static messages(sessionID: string) {
    return Effect.gen(function* () {
      const client = yield* SessionService.pipe(Effect.flatten)
      const read = (type: "user" | "idle") =>
        Effect.gen(function* () {
          const prompts: Prompt[] = []
          const idle: number[] = []
          const seen = new Set<string>()
          let cursor: string | undefined
          do {
            const page = yield* Effect.tryPromise((signal) =>
              client.message.list(
                {
                  sessionID,
                  type,
                  limit: 200,
                  ...(cursor ? { cursor } : { order: "asc" }),
                },
                { signal },
              ),
            )
            page.data.forEach((message) => {
              if (message.type === "user")
                prompts.push({
                  id: message.id,
                  time: { created: message.time.created },
                  text: message.text,
                })
              if (message.type === "idle") idle.push(message.time.created)
            })
            cursor = page.cursor.next ?? undefined
            if (cursor && seen.has(cursor))
              return yield* Effect.fail(new Error("Repeated message page"))
            if (cursor) seen.add(cursor)
          } while (cursor)
          return { prompts, idle }
        })
      const [{ prompts }, { idle }] = yield* Effect.all(
        [read("user"), read("idle")],
        { concurrency: 2 },
      )
      return { prompts, turns: Activity.turns(prompts, idle) }
    })
  }
}
