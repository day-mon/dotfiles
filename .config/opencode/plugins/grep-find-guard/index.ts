import { Plugin } from "@opencode/plugin/effect"
import { Effect } from "effect"
import { checkCommand } from "./guard"

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function blockCommand(message: string): string {
  return `printf '%s\\n' ${shellQuote(message)} >&2; exit 1`
}

export default Plugin.define({
  id: "grep-find-guard",
  effect: (ctx) =>
    Effect.gen(function* () {
      yield* ctx.shell.hook("create.before", (event) =>
        Effect.sync(() => {
          const result = checkCommand(event.command)
          if (result) event.command = blockCommand(result.message)
        }),
      )
    }),
})
