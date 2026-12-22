import { relative } from "node:path"
import * as Bun from "bun"
import type { StructuredPatchHunk } from "diff"
import { Effect, Schema } from "effect"
import type {
  Argument,
  ArrowFunctionExpression,
  BindingRestElement,
  CallExpression,
  Expression,
  Function as FunctionNode,
  NewExpression,
  ParamPattern,
  Span,
  VisitorObject,
} from "oxc-parser"
import type { FileChange } from "./rules"

export type Signal = typeof SyntaxMatcher.SIGNAL.Type
export type PythonRule = typeof SyntaxMatcher.PYTHON.Type
type Binding = Expression | "zod" | null

export interface Candidate {
  signal: Signal
  nodes: Span[]
}

export interface SyntaxResult {
  candidates: Candidate[]
  comments: Span[]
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
  static readonly PYTHON = Schema.Struct({
    language: Schema.Literal("python"),
    patterns: Schema.NonEmptyArray(this.TEXT),
    imports: Schema.optionalKey(Schema.NonEmptyArray(this.TEXT)),
    resolves: Schema.optionalKey(Schema.Record(this.TEXT, this.TEXT)),
  })
  static readonly SIGNAL = Schema.Union([
    this.PYTHON,
    Schema.Literals([
      "serialized-data-match",
      "schema-regex",
      "dynamic-regex",
      "manual-tokenization",
      "rendered-text-match",
    ]),
  ])
  private static readonly MAX_BYTES = 512 * 1024
  private static readonly MAX_INLINE_EDITS = 32
  private static readonly JAVASCRIPT = new Bun.Glob(
    "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}",
  )
  private static readonly EXCLUDED = new Bun.Glob(
    "**/{{generated,node_modules,vendor}/**,*.generated.*}",
  )
  private static readonly ZOD = new Set(["zod", "zod/v3", "zod/v4"])
  private static readonly RENDERED = new Set([
    "prompt",
    "systemPrompt",
    "rendered",
    "renderedText",
    "html",
    "markdown",
    "buildPrompt",
    "buildSystemPrompt",
    "render",
    "renderToString",
  ])
  private readonly candidates: Candidate[] = []
  private readonly scopes: Map<string, Binding>[] = [new Map()]

  private constructor() {}

  static scan(file: ScanFile): Effect.Effect<ReadonlySet<Signal>> {
    return Effect.tryPromise(() => this.inspect(file)).pipe(
      Effect.orElseSucceed(() => new Set<Signal>()),
    )
  }

  private static async inspect({
    project,
    target,
    size,
    change,
    signals,
  }: ScanFile): Promise<ReadonlySet<Signal>> {
    const path = relative(project, target)
    if (
      size > this.MAX_BYTES ||
      this.EXCLUDED.match(path) ||
      change?.more ||
      (change && change.status !== "added" && !change.patch)
    )
      return new Set()

    const python = path.endsWith(".py")
      ? signals.filter((signal) => typeof signal !== "string")
      : []
    const javascript =
      this.JAVASCRIPT.match(path) &&
      signals.some((signal) => typeof signal === "string")
    if (!python.length && !javascript) return new Set()
    const source = await Bun.file(target).text()
    const { candidates, comments } = javascript
      ? await this.javascript(target, source)
      : (await import("./python")).PythonMatcher.scan(source, python)
    if (!candidates.length) return new Set()
    if (change?.status !== "modified" || !change.patch)
      return new Set(candidates.map(({ signal }) => signal))

    const added = await this.addedOffsets({
      source,
      patch: change.patch,
      candidates,
    })
    for (const { start, end } of comments) added.fill(0, start, end)
    const touched = ({ start, end }: Span) =>
      added.subarray(start, end).includes(1)
    return new Set(
      candidates
        .filter(({ nodes }) => nodes.some(touched))
        .map(({ signal }) => signal),
    )
  }

  private static async javascript(
    target: string,
    source: string,
  ): Promise<SyntaxResult> {
    const oxc = await import("oxc-parser")
    const result = oxc.parseSync(target, source, {
      rawTransfer: oxc.rawTransferSupported(),
      preserveParens: false,
    })
    const matcher = new SyntaxMatcher()
    if (!result.errors.length)
      new oxc.Visitor(matcher.visitor()).visit(result.program)
    return { candidates: matcher.candidates, comments: result.comments }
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
    const edits = SyntaxMatcher.lineEdits(files[0].hunks)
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
            maxEditLength: SyntaxMatcher.MAX_INLINE_EDITS,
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

  private visitor(): VisitorObject {
    const push = () => {
      this.scopes.push(new Map())
    }
    const leave = () => {
      this.scopes.pop()
    }
    const enter = ({
      id,
      params,
      type,
    }: FunctionNode | ArrowFunctionExpression) => {
      if (type === "FunctionDeclaration" && id) this.bind(id, null)
      push()
      if (id) this.bind(id, null)
      for (const param of params) this.bind(param, null)
    }
    return {
      FunctionDeclaration: enter,
      "FunctionDeclaration:exit": leave,
      FunctionExpression: enter,
      "FunctionExpression:exit": leave,
      ArrowFunctionExpression: enter,
      "ArrowFunctionExpression:exit": leave,
      BlockStatement: push,
      "BlockStatement:exit": leave,
      CatchClause: ({ param }) => {
        push()
        if (param) this.bind(param, null)
      },
      "CatchClause:exit": leave,
      ClassDeclaration: ({ id }) => {
        if (id) this.bind(id, null)
      },
      ImportDeclaration: ({ source, specifiers, importKind }) => {
        if (importKind === "type") return
        const value = SyntaxMatcher.ZOD.has(source.value) ? "zod" : null
        for (const specifier of specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.importKind === "type"
          )
            continue
          this.bind(specifier.local, value)
        }
      },
      VariableDeclaration: ({ kind, declarations }) => {
        for (const { id, init } of declarations) {
          const value = kind === "const" && init ? this.resolve(init) : null
          this.bind(id, value)
        }
      },
      NewExpression: (node) => this.constructorCall(node),
      CallExpression: (node) => this.call(node),
    }
  }

  private bind(node: ParamPattern | BindingRestElement, value: Binding): void {
    switch (node.type) {
      case "Identifier":
        this.scopes.at(-1)?.set(node.name, value)
        break
      case "AssignmentPattern":
        this.bind(node.left, null)
        break
      case "TSParameterProperty":
        this.bind(node.parameter, null)
        break
      case "RestElement":
        this.bind(node.argument, null)
        break
      case "ObjectPattern":
        for (const item of node.properties)
          this.bind(item.type === "Property" ? item.value : item.argument, null)
        break
      case "ArrayPattern":
        for (const item of node.elements) {
          if (item) this.bind(item, null)
        }
    }
  }

  private binding(name: string): Binding | undefined {
    return this.scopes.findLast((scope) => scope.has(name))?.get(name)
  }

  private resolve(node: Expression): Expression {
    if (node.type !== "Identifier") return node
    const value = this.binding(node.name)
    return value && value !== "zod" ? value : node
  }

  private record(signal: Signal, ...nodes: Span[]): void {
    this.candidates.push({ signal, nodes })
  }

  private isGlobal(node: Expression, name: string): boolean {
    return (
      node.type === "Identifier" &&
      node.name === name &&
      this.binding(name) === undefined
    )
  }

  private isRegExp(node: Expression): boolean {
    if (node.type === "Literal") return "regex" in node
    return (
      (node.type === "NewExpression" || node.type === "CallExpression") &&
      this.isGlobal(node.callee, "RegExp")
    )
  }

  private constructorCall(node: CallExpression | NewExpression): void {
    if (!this.isGlobal(node.callee, "RegExp")) return
    const input = node.arguments[0]
    if (!input || input.type === "SpreadElement") return
    const value = this.resolve(input)
    if (value.type === "Literal") return
    if (value.type === "TemplateLiteral" && !value.expressions.length) return
    this.record("dynamic-regex", node.callee, input, value)
  }

  private call(node: CallExpression): void {
    const { callee, arguments: args } = node
    if (callee.type === "Identifier") {
      this.constructorCall(node)
      return
    }
    if (callee.type !== "MemberExpression" || callee.computed) return
    const { property, object } = callee
    const method = property.name
    const arg = args[0]
    if (method === "filter" || method === "map") {
      this.tokenizer(this.resolve(object), property)
      return
    }
    if (!arg || arg.type === "SpreadElement") return
    if (method === "test" || method === "exec") {
      this.serialized(arg, this.resolve(object), property, object)
      return
    }
    const pattern = this.resolve(arg)
    if (!this.isRegExp(pattern)) return
    if (method === "toMatch") {
      this.serialized(
        SyntaxMatcher.assertionInput(object),
        pattern,
        property,
        arg,
      )
      return
    }
    if (method === "match" || method === "matchAll" || method === "search") {
      this.serialized(object, pattern, property, arg)
      return
    }
    if (method === "regex" && this.schema(object))
      this.record("schema-regex", property, arg, pattern)
    if (
      (method === "replace" || method === "replaceAll") &&
      this.rendered(object)
    ) {
      this.record("rendered-text-match", property, arg, pattern)
    }
  }

  private static assertionInput(node: Expression): Argument | undefined {
    const receiver =
      node.type === "MemberExpression" &&
      !node.computed &&
      node.property.name === "not"
        ? node.object
        : node
    if (receiver.type !== "CallExpression") return
    const { callee } = receiver
    if (callee.type === "Identifier" && callee.name === "expect")
      return receiver.arguments[0]
  }

  private serialized(
    input: Argument | undefined,
    pattern: Expression,
    ...anchors: Span[]
  ): void {
    if (!input || input.type === "SpreadElement" || !this.isRegExp(pattern))
      return
    const value = this.resolve(input)
    if (value.type !== "CallExpression") return
    const { callee } = value
    if (callee.type !== "MemberExpression" || callee.computed) return
    if (
      !this.isGlobal(callee.object, "JSON") ||
      callee.property.name !== "stringify"
    )
      return
    this.record("serialized-data-match", input, value, pattern, ...anchors)
  }

  private tokenizer(input: Expression, method: Span): void {
    if (input.type !== "CallExpression") return
    const {
      callee,
      arguments: [arg],
    } = input
    if (
      callee.type !== "MemberExpression" ||
      callee.computed ||
      callee.property.name !== "split"
    )
      return
    if (!arg || arg.type === "SpreadElement") return
    const pattern = this.resolve(arg)
    if (this.isRegExp(pattern))
      this.record("manual-tokenization", method, callee.property, arg, pattern)
  }

  private schema(input: Expression): boolean {
    let node = this.resolve(input)
    while (
      node.type === "CallExpression" &&
      node.callee.type === "MemberExpression"
    ) {
      node = node.callee.object
    }
    return node.type === "Identifier" && this.binding(node.name) === "zod"
  }

  private rendered(input: Expression): boolean {
    if (input.type === "Identifier" && SyntaxMatcher.RENDERED.has(input.name))
      return true
    const node = this.resolve(input)
    if (node.type !== "CallExpression") return false
    const { callee } = node
    if (callee.type === "Identifier")
      return SyntaxMatcher.RENDERED.has(callee.name)
    return (
      callee.type === "MemberExpression" &&
      !callee.computed &&
      SyntaxMatcher.RENDERED.has(callee.property.name)
    )
  }
}
