import { homedir } from "node:os"
import { join } from "node:path"
import { Plugin } from "@opencode/plugin/effect"
import { Effect } from "effect"
import { ContextRules } from "./rules"

export default Plugin.define({
  id: "context-triggers",
  effect: (ctx) =>
    Effect.gen(function* () {
      const config = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config")
      const { directory, project } = ctx.location
      const rules = yield* ContextRules.load({
        directory,
        project: project.id === "global" ? directory : project.directory,
        globalRules: join(config, "opencode", "rules"),
      })
      const entries = ctx.session.instructions.entry
      yield* ctx.tool.hook("execute.after", (event) => {
        if (event.status !== "completed") return Effect.void
        if (event.tool !== "read" && event.tool !== "patch") return Effect.void
        return Effect.gen(function* () {
          const { sessionID } = event
          const current = yield* entries.list({ sessionID })
          const active = new Map(current.map(({ key, value }) => [key, value]))
          const pending = rules.pending(active)
          const matches = yield* event.tool === "read"
            ? pending.forRead(event.input)
            : pending.forPatch(event.result.metadata)
          for (const { key, value } of matches) {
            if (active.get(key) === value) continue
            yield* entries
              .put({ sessionID, key, value })
              .pipe(
                Effect.catch(() =>
                  Effect.logWarning("context_triggers.put_failed", { key }),
                ),
              )
          }
        }).pipe(
          Effect.catch(() => Effect.logWarning("context_triggers.list_failed")),
        )
      })
    }),
})
