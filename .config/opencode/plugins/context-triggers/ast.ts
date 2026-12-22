import { type NapiConfig, parseAsync, type SgNode } from "@ast-grep/napi"
import { Array as Arr, Option } from "effect"
import type {
  Candidate,
  Constraint,
  Signal,
  Span,
  SyntaxResult,
} from "./syntax"

export interface Scope {
  names: Map<string, SgNode | null>
  hoisted?: Scope
  localOnly?: boolean
}

interface Match {
  signal: Signal
  node: SgNode
}

export interface Check {
  capture: SgNode
  value: SgNode
  constraint: Constraint
}

export abstract class AstMatcher {
  private readonly scopes = new Map<number, Scope>()
  private readonly trivia: Span[] = []
  private lastTokenEnd = 0

  protected constructor(private readonly parser: string) {}

  protected abstract enter(node: SgNode, outer: Scope): Scope
  protected abstract resolve(capture: SgNode): SgNode | null

  async scan(source: string, rules: readonly Signal[]): Promise<SyntaxResult> {
    const root = (await parseAsync(this.parser, source)).root()
    const find = Option.liftThrowable((signal: Signal) =>
      root.findAll(AstMatcher.query(signal)).map((node) => ({ signal, node })),
    )
    const matches = rules.flatMap((rule) =>
      Option.getOrElse(find(rule), () => []),
    )
    if (!matches.length || !this.index(root, { names: new Map() }))
      return { candidates: [], trivia: [] }
    const check = Option.liftThrowable((match: Match) => this.check(match))
    const candidates = matches.flatMap((match) =>
      Option.getOrElse(check(match), () => []),
    )
    return { candidates, trivia: this.trivia }
  }

  private static query({
    patterns,
    strictness = "smart",
    has,
    not,
  }: Pick<Signal, "patterns" | "strictness" | "has" | "not">): NapiConfig {
    const alternatives = patterns.map((context) => ({
      pattern: { context, strictness },
    }))
    return { rule: { any: alternatives, has, not } }
  }

  private static span(node: SgNode): Span {
    const { start, end } = node.range()
    return { start: start.index, end: end.index }
  }

  private index(node: SgNode, outer: Scope): boolean {
    if (node.is("ERROR")) return false
    if (node.isLeaf()) return this.token(node)
    const scope = this.enter(node, outer)
    if (scope !== outer) this.scopes.set(node.id(), scope)
    return node.children().every((child) => this.index(child, scope))
  }

  private token(node: SgNode): boolean {
    const { start, end } = AstMatcher.span(node)
    // Tree-sitter also recovers missing tokens as zero-width leaves.
    if (start === end) return false
    if (node.is("comment")) return true
    if (start > this.lastTokenEnd)
      this.trivia.push({ start: this.lastTokenEnd, end: start })
    this.lastTokenEnd = end
    return true
  }

  protected lookup(name: string, use: SgNode): SgNode | null | undefined {
    let isLocal = true
    for (const parent of use.ancestors()) {
      const scope = this.scopes.get(parent.id())
      if (!scope || (!isLocal && scope.localOnly)) continue
      isLocal = false
      const value = scope.names.get(name)
      if (value === undefined) continue
      if (!value || value.range().end.index > use.range().start.index)
        return null
      return value
    }
  }

  private check({ signal, node }: Match): Candidate[] {
    for (const name of signal.imports ?? []) {
      if (!this.lookup(name, node)?.is("import_statement")) return []
    }
    const references = this.references(node, signal)
    if (!references) return []
    const nodes = AstMatcher.editedSpans([node, ...references], signal)
    return [{ signal, nodes }]
  }

  private static editedSpans(nodes: SgNode[], signal: Signal): Span[] {
    let spans = nodes.map(this.span)
    for (const name of signal.ignoreEdits ?? []) {
      const ignored = nodes.flatMap(
        (node) => node.getMatch(name) ?? node.getMultipleMatches(name),
      )
      for (const item of ignored) spans = this.exclude(spans, item)
    }
    return spans
  }

  private static exclude(spans: Span[], item: SgNode): Span[] {
    const previous = item.prev()
    const start = this.span(previous?.is(",") ? previous : item).start
    const { end } = this.span(item)
    return spans.flatMap((span) => {
      if (start >= span.end || end <= span.start) return [span]
      const kept: Span[] = []
      if (span.start < start) kept.push({ start: span.start, end: start })
      if (end < span.end) kept.push({ start: end, end: span.end })
      return kept
    })
  }

  private references(
    node: SgNode,
    rule: Pick<Signal, "globals" | "resolves">,
  ): SgNode[] | null {
    if (rule.globals?.some((name) => this.lookup(name, node) !== undefined))
      return null
    const references: SgNode[] = []
    for (const [key, conditions] of Object.entries(rule.resolves ?? {})) {
      const capture = node.getMatch(key)
      if (!capture) return null
      const value = this.resolve(capture)
      if (!value) return null
      const matched = Arr.ensure(conditions).some((constraint) => {
        const nested = this.test({ capture, value, constraint })
        if (!nested) return false
        references.push(...nested)
        if (!nested.length && capture.id() !== value.id())
          references.push(value)
        return true
      })
      if (!matched) return null
    }
    return references
  }

  protected test({ value, constraint }: Check): SgNode[] | null {
    if (typeof constraint === "string")
      return value.matches(constraint) ? [] : null
    if ("kind" in constraint) return value.is(constraint.kind) ? [] : null
    if (!("patterns" in constraint)) return null
    const match = value.find(AstMatcher.query(constraint))
    if (match?.id() !== value.id()) return null
    const references = this.references(match, constraint)
    return references && [match, ...references]
  }
}
