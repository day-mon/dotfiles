import type {
  Assignment,
  Decisions,
  TimelineData,
  Input,
} from "../../contracts/usage"
import type { UsageClient } from "../usage.client"

interface Options {
  client: UsageClient
  store: StoreService
  changed: ScriptSignal
}
export class SessionState {
  private readonly options: Options
  private readonly enabled: StoreValue<boolean>
  private readonly legacy: SessionStoreValue<Assignment[]>
  private readonly decisions: SessionStoreValue<Decisions>
  private current: { id: string; version: number } | null = null
  data: TimelineData | null = null
  running = false
  error = ""
  constructor(options: Options) {
    this.options = options
    this.enabled = options.store.Value("auto-task-analysis", true)
    this.legacy = options.store.SessionValue<Assignment[]>("task-model-v1", [])
    this.decisions = options.store.SessionValue<Decisions>(
      "task-boundaries",
      {},
    )
  }
  get automatic(): boolean {
    return this.enabled.Get()
  }
  toggle(session: Session): void {
    this.enabled.Set(!this.automatic)
    this.focus(session)
  }
  matches(session: Session): boolean {
    return session.serverId === "local" && this.current?.id === session.id
  }
  update(session: Session): void {
    if (
      !this.matches(session) ||
      session.busy ||
      session.messagesVersion === this.current?.version
    )
      return
    this.focus(session)
  }
  focus(session: Session | null): void {
    const local = session?.serverId === "local" ? session : null
    if (local?.id !== this.current?.id) this.data = null
    this.current = local
      ? { id: local.id, version: local.messagesVersion }
      : null
    this.running = !!local
    this.error = ""
    this.options.changed.Fire()
    if (!this.current) return
    const current = this.current
    task.spawn(async () => {
      await this.load(current).catch((cause: unknown) => {
        if (this.current === current)
          this.error =
            cause instanceof Error ? cause.message : "Session unavailable."
      })
      if (this.current !== current) return
      this.running = false
      this.options.changed.Fire()
    })
  }
  private async load(current: { id: string; version: number }): Promise<void> {
    const { client } = this.options
    const { id } = current
    await client.call("session", {
      id,
      classify: this.automatic,
      legacy: this.legacy.Get(id),
      decisions: this.decisions.Get(id),
    })
    while (current === this.current) {
      const { job, data } = await client.call("timeline", { id })
      if (current !== this.current) return
      if (!job.running) {
        this.data = data
        this.error = job.error
        return
      }
      await task.wait(1)
    }
  }
  correct(input: Input<"correct">): void {
    task.spawn(async () => {
      const data = await this.options.client
        .call("correct", input)
        .catch(() => null)
      if (this.current?.id !== input.id) return
      if (data) this.data = data
      else this.error = "Could not save the task correction."
      this.options.changed.Fire()
    })
  }
}
