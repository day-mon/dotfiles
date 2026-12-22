import type { SessionStatsInfo } from "@opencode/client"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import plugin from "@opencode/plugin"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import { Dashboard, type Viewport } from "./dashboard"
import { History } from "./history"

export default plugin.defineWindow((ctx) => {
  const { App, Dialog, Layout, Server, I18n } = ctx.services
  const changed = ctx.CreateSignal<[]>()
  const dashboard = new Dashboard(I18n, changed)
  const history = new History((path) =>
    Server.Resource<{ data: SessionStatsInfo }>(path, dashboard.timestamp, {
      server: "local",
    }),
  )

  function openUsage(): void {
    if (App.Route().kind === "session") {
      Layout.OpenPanel("dashboard")
      return
    }
    dashboard.refresh()
    Dialog.Open("overview")
  }

  function renderUsage(view: View, viewport: Viewport): UiNode | null {
    const snapshot = history.snapshot(dashboard.period, dashboard.timestamp)
    const state =
      snapshot.status === "ready" ? snapshot.chart.status : "pending"
    const key = `${changed.Version()}:${viewport.width}:${snapshot.status}:${state}`
    return view.Memo("usage", key, () => dashboard.render(snapshot, viewport))
  }

  ctx.AddSlot({
    id: "my-usage",
    at: "sidebar.section",
    order: -1,
    render: (view) =>
      view.Memo("navigation", 1, () =>
        ui.row(
          {
            key: "my-usage",
            role: "button",
            label: "My Usage",
            focusable: true,
            w: "full",
            h: 28,
            // Desktop inserts 10 points above plugin sections but 3 between navigation rows.
            mt: -7,
            px: 8,
            gap: 8,
            align: "center",
            radius: 6,
            hover: "surface-hover",
            press: "surface-press",
            hoverGroup: true,
            onPress: view.Handler(openUsage),
          },
          [
            ui.icon("usage-chart", {
              size: 16,
              color: "text-faint",
              hoverGroupColor: "text-strong",
            }),
            ui.text("My Usage", {
              size: 13,
              weight: 440,
              lineHeight: 16,
              color: "text-faint",
              hoverGroupColor: "text-strong",
            }),
          ],
        ),
      ),
  })

  ctx.AddCommand({
    id: "open",
    title: "Show my usage",
    slash: { name: "myusage" },
    description: "Compare model and provider usage across local projects",
    keywords: "stats tokens cost providers models",
    run: openUsage,
  })

  ctx.AddDialog({
    id: "overview",
    title: "My Usage",
    size: "large",
    render: (view) =>
      renderUsage(view, {
        width: Layout.Narrow() ? 320 : 500,
        close: () => Dialog.Close(),
      }),
  })

  ctx.AddPanel({
    id: "dashboard",
    title: "My Usage",
    icon: "usage-chart",
    width: 500,
    description: "Tokens, steps and estimated cost by model and provider",
    mobile: { kind: "menu", title: "My Usage", icon: "usage-chart", order: 10 },
    onFocus: () => dashboard.refresh(),
    render: (view, { width, active }) =>
      active ? renderUsage(view, { width }) : null,
  })
})
