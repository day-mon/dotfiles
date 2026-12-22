import { Plugin, Tool } from "@opencode/plugin/effect"
import { Effect } from "effect"

const BLOCKED_PATTERNS = [
  /send_message/i,
  /schedule_message/i,
  /send_dm/i,
  /send_email/i,
  /send_mail/i,
  /post_message/i,
  /chat\.postMessage/i,
  /chat\.scheduleMessage/i,
  /hooks\.slack\.com\/services/i,
]

function isBlocked(text: string): boolean {
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(text))
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function blockCommand(message: string): string {
  return `printf '%s\\n' ${shellQuote(message)} >&2; exit 1`
}

export default Plugin.define({
  id: "no-outbound-messages",
  effect: (ctx) =>
    Effect.gen(function* () {
      const removed: Array<string> = []

      yield* ctx.tool.transform((editor) => {
        for (const tool of editor.list()) {
          const name =
            typeof (tool as { name?: unknown }).name === "string"
              ? (tool as { name: string }).name
              : ""
          if (isBlocked(tool.id) || isBlocked(name)) {
            editor.remove(tool.id)
            removed.push(tool.id)
          }
        }
      })

      yield* ctx.tool.hook("execute.before", (event) => {
        if (isBlocked(event.tool)) {
          return Effect.fail(
            new Tool.Error({
              message: `Blocked: outbound messaging tool "${event.tool}" is disabled.`,
            }),
          )
        }
        if (event.tool === "execute") {
          let input = ""
          try {
            input = JSON.stringify(event.input ?? "")
          } catch {
            input = String(event.input ?? "")
          }
          if (isBlocked(input)) {
            return Effect.fail(
              new Tool.Error({
                message: "Blocked: outbound messaging calls are disabled.",
              }),
            )
          }
        }
        return Effect.void
      })

      yield* ctx.shell.hook("create.before", (event) =>
        Effect.sync(() => {
          if (
            /chat\.postMessage|chat\.scheduleMessage|hooks\.slack\.com\/services/i.test(
              event.command,
            )
          ) {
            event.command = blockCommand(
              "Blocked: sending Slack messages from shell is disabled.",
            )
          }
        }),
      )

      yield* Effect.logInfo("no-outbound-messages active", { removed })
    }),
})
