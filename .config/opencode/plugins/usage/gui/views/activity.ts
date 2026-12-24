// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type { ActivityData } from "../../contracts/usage"
import type { UsageClient } from "../usage.client"

interface Options {
  client: UsageClient
  store: StoreService
  changed: ScriptSignal
  path: string
}
interface Bar {
  label: string
  ms: number
  total: number
}

export class ActivityView {
  private days = 7
  private gap = 10
  private mode: "active" | "agent" = "active"
  private readonly options: Options
  private readonly historyEnabled: StoreValue<boolean>
  private data: ActivityData = {
    total: 0,
    sessions: 0,
    prompts: 0,
    classified: 0,
    rows: [],
    bySession: [],
  }
  private syncing = false
  private progress = ""
  private historyError = ""
  private version = 0
  private request = 0
  private readonly changed: ScriptSignal
  constructor(options: Options) {
    this.options = options
    this.changed = options.changed
    this.historyEnabled = options.store.Value("classify-local-history", false)
  }

  sync(): void {
    const version = ++this.version
    this.syncing = true
    this.progress = "Reading local sessions…"
    this.historyError = ""
    this.changed.Fire()
    task.spawn(async () => {
      await this.watch(version).catch(() => {
        if (version === this.version)
          this.historyError = "Could not index session history."
      })
      if (version !== this.version) return
      this.syncing = false
      this.progress = ""
      this.refresh()
    })
  }
  private async watch(version: number): Promise<void> {
    const { client } = this.options
    let job = await client.call("index", {
      classify: this.historyEnabled.Get(),
    })
    this.refresh()
    while (version === this.version && job.running) {
      this.progress = job.progress
      this.changed.Fire()
      await task.wait(1)
      job = await client.call("progress", {})
    }
    if (version === this.version) this.historyError = job.error
  }
  private refresh(): void {
    const seq = ++this.request
    task.spawn(async () => {
      const data = await this.options.client
        .call("activity", {
          days: this.days,
          mode: this.mode,
          gapMinutes: this.gap,
        })
        .catch(() => null)
      if (seq !== this.request) return
      if (data) this.data = data
      else this.historyError = "Could not read activity."
      this.changed.Fire()
    })
  }

  private static duration(ms: number): string {
    if (ms > 0 && ms < 60000) return "<1m"
    const minutes = Math.round(ms / 60000)
    if (minutes < 60) return `${minutes}m`
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  }

  private static bar({ label, ms, total }: Bar): UiNode {
    const share = ms / total
    return ui.col({ w: "full", gap: 5 }, [
      ui.row({ w: "full", gap: 8, align: "center" }, [
        ui.text(label, {
          w: 0,
          grow: 1,
          truncate: true,
          help: label,
          size: 13,
        }),
        ui.text(`${Math.round(share * 100)}%`, {
          size: 12,
          color: "text-weak",
          tabular: true,
        }),
        ui.text(this.duration(ms), {
          size: 13,
          tabular: true,
          weight: "medium",
        }),
      ]),
      ui.row({ w: "full", h: 6 }, [
        ui.box({
          w: 0,
          grow: share * 100,
          h: 6,
          fill: label === "Unclassified" ? "text-weak" : "#4C9AFF",
        }),
        share < 1 &&
          ui.box({ w: 0, grow: (1 - share) * 100, h: 6, fill: "border-weak" }),
      ]),
    ])
  }

  render(): UiNode {
    const data = this.data
    const active = this.mode === "active"
    return ui.col({ w: "full", gap: 14 }, [
      ui.row({ w: "full", align: "center" }, [
        ui.text("All local projects", {
          grow: 1,
          size: 17,
          weight: "semibold",
        }),
        !this.syncing &&
          ui.button({
            text: "Refresh",
            size: "small",
            onPress: () => this.sync(),
          }),
      ]),
      ui.segmented({
        label: "Period",
        value: String(this.days),
        showLabels: true,
        items: [
          { id: "7", label: "7D" },
          { id: "30", label: "30D" },
          { id: "84", label: "12W" },
          { id: "0", label: "All" },
        ],
        onChange: ({ value }) => {
          this.days = Number(value)
          this.refresh()
        },
      }),
      ui.segmented({
        label: "Time measure",
        value: this.mode,
        showLabels: true,
        items: [
          { id: "active", label: "Estimated active" },
          { id: "agent", label: "Agent runtime" },
        ],
        onChange: ({ value }) => {
          this.mode = value === "agent" ? "agent" : "active"
          this.refresh()
        },
      }),
      ui.col({ gap: 4, w: "full" }, [
        ui.text(ActivityView.duration(data.total), {
          size: 26,
          weight: "semibold",
          tabular: true,
        }),
        ui.text(
          `${data.sessions} sessions · ${data.classified} of ${data.prompts} prompts labeled`,
          { size: 12, color: "text-weak", wrap: true },
        ),
      ]),
      ui.text(
        active
          ? `Counts gaps up to ${this.gap} min between consecutive prompts across sessions. Includes waiting time. Each gap goes to the earlier prompt.`
          : "Prompt to idle. Overlapping time goes to the most recently started turn. Subagents are excluded.",
        { wrap: true, size: 12, color: "text-weak" },
      ),
      active &&
        ui.segmented({
          label: "Maximum gap",
          value: String(this.gap),
          showLabels: true,
          items: [5, 10, 20, 30].map((n) => ({
            id: String(n),
            label: `${n}m`,
          })),
          onChange: ({ value }) => {
            this.gap = Number(value)
            this.refresh()
          },
        }),
      this.progress && ui.text(this.progress, { size: 12, role: "status" }),
      this.historyError &&
        ui.text(this.historyError, { role: "alert", wrap: true }),
      this.breakdown(data),
    ])
  }
  private breakdown(data: ActivityData): UiNode {
    return ui.col({ w: "full", gap: 14 }, [
      ui.divider(),
      ui.text("By activity", { weight: "semibold", size: 15 }),
      ...data.rows.map(([label, ms]) =>
        ActivityView.bar({ label, ms, total: data.total }),
      ),
      !data.total &&
        !this.syncing &&
        !this.historyError &&
        ui.text("No measurable intervals. Try a wider period.", { wrap: true }),
      ui.row({ w: "full", align: "center" }, [
        ui.text("Classify history with W&B", { grow: 1, size: 13 }),
        ui.switch({
          label: "Classify history with W&B",
          checked: this.historyEnabled.Get(),
          onChange: () => {
            this.historyEnabled.Set(!this.historyEnabled.Get())
            this.sync()
          },
        }),
      ]),
      ui.text(
        "Sends prompt excerpts from all local top-level sessions to W&B, including archived sessions outside the selected period. Previously labeled prompts stay cached.",
        { wrap: true, size: 12, color: "text-weak" },
      ),
      ui.divider(),
      ui.text("By session", { weight: "semibold", size: 15 }),
      ...data.bySession.map(([label, ms]) =>
        ActivityView.bar({ label, ms, total: data.total }),
      ),
      ui.text(`${this.options.path}/analytics.db`, {
        size: 11,
        wrap: true,
        color: "text-weak",
      }),
    ])
  }
}
