import type { Items, Request, Snapshot } from "../contracts/github"

interface Lookup extends Pick<Request, "mode" | "term"> {
  directory: string
}
type Reply = Pick<ServerResponse<{ output: Snapshot }>, "ok" | "json" | "error">
interface Source {
  load(input: Lookup): Promise<Reply>
  failed(message: string): void
}
interface Results {
  term: string
  items: Items
}

export class Search {
  private readonly source: Source
  private directory = ""
  private snapshot?: Snapshot
  private pending?: Promise<Reply>
  private term = ""
  private cancelTimer?: () => void
  private live?: Results
  private retryAt = 0

  constructor(source: Source) {
    this.source = source
  }

  warm(directory: string): void {
    if (!directory) return
    if (this.directory === directory && (this.pending || this.snapshot)) return
    this.query(directory, "")
  }

  private load(input: Lookup): Promise<Reply> {
    return this.source.load(input).catch(() => ({
      ok: false,
      error: "Could not reach the GitHub mentions plugin.",
    }))
  }

  private output(response: Reply): Snapshot | undefined {
    if (response.ok && response.json?.output) return response.json.output
    this.retryAt = Date.now() + 10_000
    this.source.failed(response.error ?? "Invalid GitHub mentions response.")
    return undefined
  }

  query(directory: string, text: string): Items {
    const term = text.toLowerCase().trim()
    if (directory !== this.directory) {
      this.directory = directory
      this.snapshot = undefined
      this.retryAt = 0
      this.pending = undefined
      this.resetLive()
    }
    if (this.term !== term) this.resetLive()
    this.term = term
    if (
      !this.pending &&
      Date.now() >= this.retryAt &&
      Date.now() >= (this.snapshot?.expires ?? 0)
    ) {
      void this.refresh()
    }
    const local = this.matches()
    this.schedule(local.length)
    const combined = new Map(local.map((item) => [item.url, item]))
    for (const item of this.live?.items ?? []) combined.set(item.url, item)
    return [...combined.values()].slice(0, 32)
  }

  private matches(): Items {
    return (
      this.snapshot?.items.filter((item) =>
        `${item.repository?.nameWithOwner ?? ""}#${item.number} ${item.title} @${item.author.login}`
          .toLowerCase()
          .includes(this.term),
      ) ?? []
    )
  }

  private resetLive(): void {
    this.cancelTimer?.()
    this.cancelTimer = undefined
    this.live = undefined
  }

  private schedule(count: number): void {
    if (!this.snapshot || this.pending || this.live || this.cancelTimer) return
    if (
      !this.term ||
      this.term.length > 128 ||
      count >= 5 ||
      Date.now() < this.retryAt
    )
      return
    const timer = setTimeout(() => {
      this.cancelTimer = undefined
      void this.search()
    }, 250)
    this.cancelTimer = () => clearTimeout(timer)
  }

  private async search(): Promise<void> {
    const result: Results = { term: this.term, items: [] }
    this.live = result
    const response = await this.load({
      directory: this.directory,
      mode: "search",
      term: result.term,
    })
    if (this.live !== result) return
    const output = this.output(response)
    if (output) result.items = output.items
    else this.live = undefined
  }

  private async refresh(): Promise<void> {
    const mode = this.snapshot ? "refresh" : "cached"
    const request = this.load({
      directory: this.directory,
      mode,
      term: "",
    })
    this.pending = request
    const response = await request
    if (this.pending !== request) return
    this.pending = undefined
    this.resetLive()
    this.snapshot = this.output(response)
    if (!this.snapshot) return
    if (mode === "cached" && this.snapshot.expires <= Date.now()) {
      return this.refresh()
    }
    this.schedule(this.matches().length)
  }
}
