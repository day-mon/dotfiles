// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import plugin from "@opencode/plugin"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import { Dashboard, type Viewport } from "./views/overview"
import { Timeline } from "./views/session"
import { ActivityView } from "./views/activity"
import { UsageClient } from "./usage.client"
import { SessionState } from "./views/session-state"

export default plugin.defineWindow((ctx) => {
  const { App, Dialog, Layout, Server, I18n } = ctx.services
  const changed = ctx.CreateSignal<[]>()
  const client = new UsageClient(Server)
  const dashboard = new Dashboard({ i18n: I18n, changed, client })
  const analysis = new SessionState({
    client,
    store: ctx.services.Store,
    changed,
  })
  const timeline = new Timeline({ i18n: I18n, analysis, changed })
  const activity = new ActivityView({
    client,
    changed,
    store: ctx.services.Store,
    path: App.PluginDataDir(),
  })
  const { Sessions } = ctx.services
  Sessions.Changed.Connect((session) => timeline.analysis.update(session))
  Sessions.RoutedChanged.Connect((session) => {
    if (!session || !timeline.analysis.matches(session))
      timeline.analysis.focus(null)
  })

  function openUsage(): void {
    const route = App.Route()
    if (route.kind === "session") {
      Layout.OpenPanel("dashboard")
      return
    }
    dashboard.refresh()
    Dialog.Open("overview")
  }

  function renderUsage(view: View, viewport: Viewport): UiNode | null {
    const key = `${changed.Version()}:${viewport.width}`
    return view.Memo("usage", key, () => dashboard.render(viewport))
  }

  type Section = "Overview" | "Activity" | "Session"
  let section: Section = "Overview"

  function tabStatus(label: Section): string | null {
    const analysis = timeline.analysis
    if (label !== "Session") return null
    if (!analysis.error && !analysis.running) return null
    return analysis.error ? "Needs attention" : "Updating"
  }

  function tabBadge(label: Section): UiNode | false {
    const status = tabStatus(label)
    if (!status) return false
    const analysis = timeline.analysis
    return ui.box({
      w: 7,
      h: 7,
      radius: 4,
      fill: analysis.error ? "#FF8904" : "#4C9AFF",
      help: status,
    })
  }

  function tab(label: Section): UiNode {
    const selected = label === section
    const status = tabStatus(label)
    return ui.col(
      {
        key: label,
        w: 0,
        grow: 1,
        role: "tab",
        focusable: true,
        label: status ? `${label}: ${status}` : label,
        selected,
        cursor: "pointer",
        hover: "surface-hover",
        onPress: () => {
          if (selected) return
          section = label
          if (label === "Activity") activity.sync()
          changed.Fire()
        },
      },
      [
        ui.row({ w: "full", h: 42, center: true, gap: 7 }, [
          ui.text(label, {
            size: 13,
            weight: selected ? "semibold" : "medium",
            color: selected ? "text-strong" : "text-weak",
          }),
          tabBadge(label),
        ]),
        ui.box({
          w: "full",
          h: 2,
          fill: selected ? "text-strong" : "border-weak",
        }),
      ],
    )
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
    onFocus: ({ sessionId }) => {
      dashboard.refresh()
      const session = Sessions.Routed()
      timeline.analysis.focus(session?.id === sessionId ? session : null)
      if (section === "Activity" && session?.serverId === "local")
        activity.sync()
    },
    onClose: ({ sessionId }) => {
      const routed = Sessions.Routed()
      if (routed?.id === sessionId) timeline.analysis.focus(null)
    },
    render: (view, { width, active }) => {
      if (!active) return null
      const session = Sessions.Routed()
      if (!session || session.serverId !== "local")
        return renderUsage(view, { width })
      return ui.col({ w: "full", h: "full" }, [
        ui.row({ w: "full", role: "group", label: "Usage views" }, [
          tab("Overview"),
          tab("Activity"),
          tab("Session"),
        ]),
        ui.col({ key: section, w: "full", h: 0, grow: 1 }, [
          section === "Overview"
            ? renderUsage(view, { width })
            : ui.col({ w: "full", h: "full", scrollY: true }, [
                ui.col({ w: "full", pad: width < 400 ? 12 : 20 }, [
                  section === "Activity"
                    ? activity.render()
                    : timeline.render(session),
                ]),
              ]),
        ]),
      ])
    },
  })
})
