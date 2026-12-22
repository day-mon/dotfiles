import { extname, relative } from "node:path"
import * as Bun from "bun"
import type { StructuredPatchHunk } from "diff"
import { Array as Arr, Effect, Schema } from "effect"
import type { AstMatcher } from "./ast"
import type { FileChange } from "./rules"

export type Signal = typeof SyntaxMatcher.SIGNAL.Type
export type Constraint = typeof SyntaxMatcher.CONSTRAINT.Type
export type Language = typeof SyntaxMatcher.LANGUAGE.Type

interface Resolutions {
  readonly [capture: string]: Constraint | readonly Constraint[]
}

export interface Span {
  start: number
  end: number
}

export interface Candidate {
  signal: Signal
  nodes: Span[]
}

export interface SyntaxResult {
  candidates: Candidate[]
  trivia: Span[]
}

interface LineEdit {
  before: string | undefined
  after: string
}

interface AddedOffsets {
  source: string
  patch: string
  candidates: Candidate[]
}

export interface ScanFile {
  project: string
  target: string
  size: number
  change: FileChange | null
  signals: readonly Signal[]
}

export class SyntaxMatcher {
  private static readonly TEXT = Schema.NonEmptyString.check(Schema.isTrimmed())
  private static readonly LIST = Schema.NonEmptyArray(this.TEXT)
  private static readonly KIND = Schema.Struct({ kind: this.TEXT })
  private static readonly CHILD = Schema.Union([
    this.KIND,
    Schema.Struct({ pattern: this.TEXT }),
  ])
  private static readonly MATCH = {
    patterns: this.LIST,
    strictness: Schema.optionalKey(Schema.Literals(["smart", "relaxed"])),
    has: Schema.optionalKey(
      Schema.Struct({
        field: this.TEXT,
        any: Schema.mutable(Schema.NonEmptyArray(this.CHILD)),
      }),
    ),
    not: Schema.optionalKey(
      Schema.Struct({
        inside: Schema.Struct({ kind: this.TEXT, field: this.TEXT }),
      }),
    ),
    globals: Schema.optionalKey(this.LIST),
    resolves: Schema.optionalKey(Schema.suspend(() => this.RESOLUTIONS)),
  }
  static readonly CONSTRAINT = Schema.Union([
    this.TEXT,
    this.KIND,
    Schema.Struct({ literal: Schema.Boolean }),
    Schema.Struct({ from: this.LIST }),
    Schema.Struct({ names: this.LIST }),
    Schema.Struct(this.MATCH),
  ])
  private static readonly RESOLUTIONS: Schema.Codec<Resolutions> =
    Schema.Record(
      this.TEXT,
      Schema.Union([this.CONSTRAINT, Schema.NonEmptyArray(this.CONSTRAINT)]),
    )
  static readonly LANGUAGE = Schema.Literals([
    "python",
    "javascript",
    "typescript",
  ])
  static readonly SIGNAL = Schema.Struct({
    language: Schema.Union([
      this.LANGUAGE,
      Schema.NonEmptyArray(this.LANGUAGE),
    ]),
    ...this.MATCH,
    imports: Schema.optionalKey(this.LIST),
    ignoreEdits: Schema.optionalKey(this.LIST),
  })
  private static readonly MAX_BYTES = 512 * 1024
  private static readonly MAX_INLINE_EDITS = 32
  private static readonly LANGUAGES = new Map<string, Language>([
    [".py", "python"],
    [".js", "javascript"],
    [".mjs", "javascript"],
    [".cjs", "javascript"],
    [".jsx", "javascript"],
    [".ts", "typescript"],
    [".mts", "typescript"],
    [".cts", "typescript"],
    [".tsx", "typescript"],
  ])
  private static readonly EXCLUDED = new Bun.Glob(
    "**/{{generated,node_modules,vendor}/**,*.generated.*}",
  )

  constructor(private readonly file: ScanFile) {}

  static languageOf(path: string): Language | undefined {
    return this.LANGUAGES.get(extname(path))
  }

  scan(): Effect.Effect<ReadonlySet<Signal>> {
    return Effect.tryPromise(() => this.inspect()).pipe(
      Effect.orElseSucceed(() => new Set<Signal>()),
    )
  }

  private async parser(language: Language): Promise<AstMatcher> {
    if (language === "python") {
      const { Python } = await import("./python")
      return new Python()
    }
    const { JavaScript } = await import("./javascript")
    return new JavaScript(language, this.file.target.endsWith(".tsx"))
  }

  private async inspect(): Promise<ReadonlySet<Signal>> {
    const { project, target, size, change, signals } = this.file
    const path = relative(project, target)
    if (
      size > SyntaxMatcher.MAX_BYTES ||
      SyntaxMatcher.EXCLUDED.match(path) ||
      (change?.status === "modified" && (change.more || !change.patch))
    )
      return new Set()

    const language = SyntaxMatcher.languageOf(path)
    if (!language) return new Set()
    const rules = signals.filter((rule) =>
      Arr.ensure(rule.language).includes(language),
    )
    if (!rules.length) return new Set()
    const [source, parser] = await Promise.all([
      Bun.file(target).text(),
      this.parser(language),
    ])
    const { candidates, trivia } = await parser.scan(source, rules)
    if (!candidates.length) return new Set()
    if (change?.status !== "modified" || !change.patch)
      return new Set(candidates.map(({ signal }) => signal))

    const added = await SyntaxMatcher.addedOffsets({
      source,
      patch: change.patch,
      candidates,
    })
    for (const { start, end } of trivia) added.fill(0, start, end)
    const touched = ({ start, end }: Span) =>
      added.subarray(start, end).includes(1)
    return new Set(
      candidates
        .filter(({ nodes }) => nodes.some(touched))
        .map(({ signal }) => signal),
    )
  }

  private static lineEdits(
    hunks: StructuredPatchHunk[],
  ): Map<number, LineEdit> {
    const edits = new Map<number, LineEdit>()
    for (const hunk of hunks) {
      let number = hunk.newStart - 1
      let removed: string[] = []
      let previous = 0
      for (const line of hunk.lines) {
        if (line.startsWith("-")) removed.push(line.slice(1).trim())
        if (line.startsWith("+")) {
          edits.set(number++, {
            before: removed[previous++],
            after: line.slice(1).trim(),
          })
        }
        if (!line.startsWith(" ")) continue
        removed = []
        previous = 0
        number++
      }
    }
    return edits
  }

  private static async addedOffsets({
    source,
    patch,
    candidates,
  }: AddedOffsets): Promise<Uint8Array> {
    const { parsePatch, diffWordsWithSpace } = await import("diff")
    const files = parsePatch(patch)
    if (files.length !== 1 || !files[0]) return new Uint8Array()
    const edits = this.lineEdits(files[0].hunks)
    const relevant = new Uint8Array(source.length)
    for (const { nodes } of candidates) {
      for (const { start, end } of nodes) relevant.fill(1, start, end)
    }
    const offsets = new Uint8Array(source.length)
    let next = 0
    for (const [index, line] of source.split("\n").entries()) {
      const edit = edits.get(index)
      const start = next
      const end = start + line.length
      next = end + 1
      if (!edit) continue
      // OpenCode strips common indentation from preview hunks.
      if (line.trim() !== edit.after) return new Uint8Array()
      if (!relevant.subarray(start, end).includes(1)) continue
      let pos = end - line.trimStart().length
      const changes = edit.before
        ? diffWordsWithSpace(edit.before, edit.after, {
            maxEditLength: this.MAX_INLINE_EDITS,
          })
        : undefined
      if (!changes) offsets.fill(1, pos, end)
      for (const part of changes ?? []) {
        if (part.removed) continue
        if (part.added) offsets.fill(1, pos, pos + part.value.length)
        pos += part.value.length
      }
    }
    return offsets
  }
}
