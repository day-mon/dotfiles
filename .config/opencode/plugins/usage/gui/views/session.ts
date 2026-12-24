import type { SessionState } from "./session-state"
// oxlint-disable-next-line import/default -- Desktop supplies the default export at runtime.
import ui from "@opencode/ui"
import type { Decisions, Prompt, TimelineData } from "../../contracts/usage"

interface Services {
  i18n: I18nService
  analysis: SessionState
  changed: ScriptSignal
}

export class Timeline {
  private static readonly COLORS: Color[] = [
    "#4C9AFF",
    "#FF8904",
    "#00B884",
    "#AA83EF",
    "#E364B0",
  ]
  readonly analysis: SessionState
  private readonly services: Services
  private readonly changed: ScriptSignal
  private expanded: string | null = null
  private showAll = false

  constructor(services: Services) {
    this.services = services
    this.changed = services.changed
    this.analysis = services.analysis
  }

  render(session: Session): UiNode {
    const state = this.analysis
    const data = state.matches(session) ? state.data : null
    return ui.col({ w: "full", gap: 12 }, [
      ui.row({ w: "full", align: "center", gap: 8 }, [
        ui.col({ w: 0, grow: 1, gap: 3 }, [
          ui.text("This session", {
            role: "heading",
            size: 19,
            weight: "semibold",
            color: "text-strong",
          }),
          ui.text(session.title, {
            size: 12,
            color: "text-weak",
            truncate: true,
          }),
        ]),
        ui.text("W&B auto", {
          size: 11,
          color: "text-weak",
          help: "Analyze user prompt excerpts with DeepSeek or GLM on W&B.",
        }),
        ui.switch({
          label: "Automatic W&B classification",
          checked: state.automatic,
          onChange: () => state.toggle(session),
        }),
      ]),
      state.error &&
        ui.row({ w: "full", align: "center", gap: 8 }, [
          ui.text(state.error, {
            role: "alert",
            size: 12,
            w: 0,
            grow: 1,
            wrap: true,
          }),
          state.automatic &&
            ui.button({
              text: "Retry",
              size: "small",
              onPress: () => state.focus(session),
            }),
        ]),
      state.running &&
        ui.text("Updating timeline…", {
          role: "status",
          size: 12,
          color: "text-weak",
        }),
      data && this.details(data),
    ])
  }

  private details(data: TimelineData): UiNode {
    const {
      id,
      classified,
      models,
      switches,
      returns,
      segments,
      tasks,
      activityChanges,
      decisions,
    } = data
    const visible = this.showAll ? segments : segments.slice(-3)
    if (!classified)
      return ui.text(
        data.count ? "No classified prompts yet." : "No prompts yet.",
        { size: 12, color: "text-weak" },
      )
    return ui.col({ w: "full", gap: 12 }, [
      ui.row({ w: "full", gap: 10 }, [
        this.stat("Tasks", tasks.length),
        this.stat("Switches", switches),
        this.stat("Returns", returns),
        this.stat("Prompts", classified),
      ]),
      ui.row(
        { w: "full", h: 12 },
        segments.map(({ task, prompts }) =>
          ui.box({
            w: 0,
            grow: prompts.length,
            h: 12,
            fill: this.color(task),
            help: `Task ${task + 1} · ${prompts.length} prompts`,
          }),
        ),
      ),
      ui.text(`Width by prompt count · ${activityChanges} activity changes`, {
        size: 11,
        color: "text-weak",
        wrap: true,
        help: `Returns count as switches. ${models.join(", ")}`,
      }),
      ...visible.toReversed().map((segment) => {
        const first = segment.prompts[0]
        if (!first) return ui.spacer()
        const open = this.expanded === first.id
        const title = `${segment.activity} · Task ${segment.task + 1}`
        return ui.col({ w: "full", gap: 6 }, [
          ui.divider(),
          ui.row(
            {
              w: "full",
              align: "center",
              gap: 8,
              py: 6,
              role: "button",
              label: title,
              focusable: true,
              cursor: "pointer",
              hover: "surface-hover",
              onPress: () => {
                this.expanded = open ? null : first.id
                this.changed.Fire()
              },
            },
            [
              ui.box({
                w: 8,
                h: 24,
                radius: 2,
                fill: this.color(segment.task),
              }),
              ui.col({ w: 0, grow: 1, gap: 4 }, [
                ui.row({ w: "full", align: "center", gap: 6 }, [
                  ui.text(title, {
                    size: 13,
                    weight: "medium",
                    truncate: true,
                    w: 0,
                    grow: 1,
                  }),
                  ui.text(segment.transition, { size: 11, color: "text-weak" }),
                ]),
                ui.text(
                  `${this.services.i18n.Date(first.time.created, "time")} · ${first.text.slice(0, 90) || "Attachment"}`,
                  { truncate: true, size: 12, color: "text-weak" },
                ),
              ]),
              ui.icon(open ? "chevron-down" : "chevron-right", { size: 14 }),
            ],
          ),
          ...(open
            ? segment.prompts.map((prompt) =>
                this.editor({ id, prompt, tasks, decisions }),
              )
            : []),
        ])
      }),
      segments.length > 3 &&
        ui.button({
          text: this.showAll
            ? "Show recent activity"
            : `Show all ${segments.length} segments`,
          size: "small",
          onPress: () => {
            this.showAll = !this.showAll
            this.changed.Fire()
          },
        }),
      ui.divider(),
    ])
  }

  private stat(label: string, value: number): UiNode {
    return ui.col({ w: 0, grow: 1, gap: 2 }, [
      ui.text(String(value), {
        size: 20,
        weight: "semibold",
        color: "text-strong",
        tabular: true,
      }),
      ui.text(label, { size: 11, color: "text-weak" }),
    ])
  }

  private editor({ id, prompt, tasks, decisions }: Editor): UiNode {
    const prior = tasks.filter(
      (task) => task.time.created < prompt.time.created,
    )
    return ui.col({ w: "full", gap: 5 }, [
      ui.text(prompt.text.slice(0, 160) || "Attachment", {
        size: 12,
        wrap: true,
      }),
      prior.length > 0 &&
        ui.select({
          key: prompt.id,
          label: "Task assignment",
          value: decisions[prompt.id] ?? "auto",
          options: [
            { value: "auto", label: "Automatic" },
            { value: "continue", label: "Continue previous task" },
            { value: "new", label: "Start new task" },
            ...prior.map((task, index) => ({
              value: task.id,
              label: `Task ${index + 1} · ${task.text.slice(0, 40)}`,
            })),
          ],
          onChange: ({ value }) => {
            if (!value) return
            this.analysis.correct({ id, prompt: prompt.id, value })
          },
        }),
    ])
  }

  private color(task: number): Color {
    return Timeline.COLORS[task % Timeline.COLORS.length] ?? "text-weak"
  }
}

interface Editor {
  id: string
  prompt: Prompt
  tasks: readonly Prompt[]
  decisions: Decisions
}
