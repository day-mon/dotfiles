import type { SessionStatsInfo } from "@opencode/client"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import plugin from "@opencode/plugin"
import { Dashboard } from "./dashboard"
import { History } from "./history"

export default plugin.defineWindow((ctx) => {
  const { Layout, Server, I18n } = ctx.services
  const changed = ctx.CreateSignal<[]>()
  const dashboard = new Dashboard(I18n, changed)
  const history = new History((path) =>
    Server.Resource<{ data: SessionStatsInfo }>(path, dashboard.timestamp, {
      server: "local",
    }),
  )

  ctx.AddCommand({
    id: "open",
    title: "Show my usage",
    slash: { name: "myusage" },
    description: "Compare model and provider usage across local projects",
    keywords: "stats tokens cost providers models",
    requiresSession: true,
    run: () => Layout.OpenPanel("dashboard"),
  })

  ctx.AddPanel({
    id: "dashboard",
    title: "My Usage",
    icon: "models",
    width: 500,
    description: "Tokens, steps and estimated cost by model and provider",
    mobile: { kind: "menu", title: "My Usage", icon: "models", order: 10 },
    onFocus: () => dashboard.refresh(),
    render: (view, { width, active }) => {
      if (!active) return null
      const snapshot = history.snapshot(dashboard.period, dashboard.timestamp)
      const state =
        snapshot.status === "ready" ? snapshot.chart.status : "pending"
      const key = `${changed.Version()}:${width}:${snapshot.status}:${state}`
      return view.Memo("usage", key, () => dashboard.render(snapshot, width))
    },
  })
})
