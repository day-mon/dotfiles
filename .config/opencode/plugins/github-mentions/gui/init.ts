// oxlint-disable-next-line import/default -- Desktop supplies this default export instead of the server SDK.
import plugin from "@opencode/plugin"
import type { Request, Snapshot, Kind } from "@/contracts/github"
import { Search } from "./search"

const labels = {
  pr: "My pull requests",
  review: "Requested reviews",
  issue: "Open issues",
} satisfies Record<Kind, string>

export default plugin.defineWindow((ctx) => {
  const { Composer, Server, Servers, Toast } = ctx.services
  for (const kind of ["pr", "review", "issue"] as const) {
    const search = new Search({
      load({ directory, mode, term }) {
        return Server.RpcAsync<{ output: Snapshot }, Request>(
          "opencode-github-mentions",
          "list",
          { kind, mode, term },
          { directory, server: "local" },
        )
      },
      failed(message) {
        Toast.Error(labels[kind], message)
      },
    })
    if (kind === "pr") {
      Composer.FocusChanged.Connect((focused) => {
        if (focused && Servers.Current() === "local")
          search.warm(Composer.Directory())
      })
    }
    ctx.AddMentionProvider({
      id: kind,
      label: labels[kind],
      icon: "github",
      prefix: `${kind}:`,
      query(text, { directory }) {
        if (!directory || Servers.Current() !== "local") return []
        return search.query(directory, text).map((item) => {
          const label = `${item.repository?.nameWithOwner ?? ""}#${item.number} ${item.title}`
          const description = `${item.isDraft ? "Draft" : item.state} · @${item.author.login}`
          return {
            id: item.url,
            label,
            description,
            text: item.url,
            note: `${label}\n${description}\n${item.url}`,
          }
        })
      },
    })
  }
})
