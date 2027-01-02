import type { Items, Request, Snapshot } from "@/contracts/github"

interface Lookup extends Pick<Request, "mode" | "term"> {
  readonly directory: string
}

type Reply = Pick<ServerResponse<{ output: Snapshot }>, "ok" | "json" | "error">

export interface Source {
  load(input: Lookup): Promise<Reply>
  failed(message: string): void
}

interface Loading {
  readonly phase: "loading"
  readonly request: Lookup
  readonly items: Items
}

type Index =
  | { phase: "empty"; items: Items }
  | Loading
  | { phase: "ready"; items: Items; expires: number }
  | { phase: "failed"; items: Items; retryAt: number }

type Live =
  | { phase: "idle" }
  | { phase: "waiting"; cancel(): void }
  | Loading
  | { phase: "ready"; items: Items }
  | { phase: "failed"; retryAt: number }

export class Search {
  private static readonly MAX_ROWS = 32
  private static readonly MIN_LOCAL_RESULTS = 5
  private static readonly MAX_TERM_LENGTH = 128
  private static readonly DEBOUNCE_MS = 250
  private static readonly RETRY_MS = 10_000

  private readonly source: Source
  private directory = ""
  private term = ""
  private index: Index = { phase: "empty", items: [] }
  private live: Live = { phase: "idle" }

  constructor(source: Source) {
    this.source = source
  }

  warm(directory: string): void {
    if (!directory) return
    if (this.directory !== directory) {
      this.cancelLive()
      this.directory = directory
      this.term = ""
      this.index = { phase: "empty", items: [] }
    }
    if (this.needsLoad()) this.loadIndex()
  }

  query(directory: string, text: string): Items {
    if (!directory) return []
    this.warm(directory)
    const term = text.toLowerCase().trim()
    if (term !== this.term) {
      this.changeTerm(term)
    }
    const matches = this.matches()
    this.schedule(matches.length)
    const rows = new Map(matches.map((item) => [item.url, item]))
    if (this.live.phase === "ready") {
      for (const item of this.live.items) rows.set(item.url, item)
    }
    return [...rows.values()].slice(0, Search.MAX_ROWS)
  }

  private needsLoad(): boolean {
    if (this.index.phase === "ready") return Date.now() >= this.index.expires
    if (this.index.phase === "failed") return Date.now() >= this.index.retryAt
    return this.index.phase === "empty"
  }

  private matches(): Items {
    return this.index.items.filter((item) =>
      `${item.repository?.nameWithOwner ?? ""}#${item.number} ${item.title} @${item.author.login}`
        .toLowerCase()
        .includes(this.term),
    )
  }

  private loadIndex(): void {
    const mode = this.index.phase === "ready" ? "refresh" : "cached"
    const request = {
      directory: this.directory,
      mode,
      term: "",
    } satisfies Lookup
    this.cancelLive()
    this.index = { phase: "loading", request, items: this.index.items }
    this.dispatch(this.index)
  }

  private cancelLive(): void {
    if (this.live.phase === "waiting") this.live.cancel()
    this.live = { phase: "idle" }
  }

  private changeTerm(term: string): void {
    if (this.live.phase !== "failed") this.cancelLive()
    this.term = term
  }

  private canSearch(): boolean {
    if (this.live.phase === "failed") return Date.now() >= this.live.retryAt
    return this.live.phase === "idle"
  }

  private schedule(count: number): void {
    if (this.index.phase !== "ready" || count >= Search.MIN_LOCAL_RESULTS)
      return
    if (!this.term || this.term.length > Search.MAX_TERM_LENGTH) return
    if (!this.canSearch()) return
    const timer = setTimeout(() => this.loadLive(), Search.DEBOUNCE_MS)
    this.live = { phase: "waiting", cancel: () => clearTimeout(timer) }
  }

  private loadLive(): void {
    this.live = {
      phase: "loading",
      request: { directory: this.directory, mode: "search", term: this.term },
      items: [],
    }
    this.dispatch(this.live)
  }

  private dispatch(loading: Loading): void {
    this.source.load(loading.request).then(
      (reply) => this.complete(loading, reply),
      () =>
        this.complete(loading, {
          ok: false,
          error: "Could not reach the GitHub mentions plugin.",
        }),
    )
  }

  private complete(loading: Loading, reply: Reply): void {
    if (this.index !== loading && this.live !== loading) return
    const output = reply.json?.output
    if (!reply.ok || !output) {
      this.fail(loading, reply.error ?? "Invalid GitHub mentions response.")
      return
    }
    if (loading === this.live) {
      this.live = { phase: "ready", items: output.items }
      return
    }
    this.acceptIndex(loading.request.mode, output)
  }

  private acceptIndex(mode: Request["mode"], output: Snapshot): void {
    this.index = {
      phase: "ready",
      items: output.items,
      expires: output.expires,
    }
    if (mode === "cached" && this.needsLoad()) {
      this.loadIndex()
      return
    }
    const matches = this.matches()
    this.schedule(matches.length)
  }

  private fail(loading: Loading, message: string): void {
    const retryAt = Date.now() + Search.RETRY_MS
    if (loading === this.live) this.live = { phase: "failed", retryAt }
    else this.index = { phase: "failed", retryAt, items: [] }
    this.source.failed(message)
  }
}
