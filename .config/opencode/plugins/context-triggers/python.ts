import python from "@ast-grep/lang-python"
import type PythonTypes from "@ast-grep/lang-python/type"
import { parse, registerDynamicLanguage, type SgNode } from "@ast-grep/napi"
import { Option } from "effect"
import type { Candidate, PythonRule, SyntaxResult } from "./syntax"

registerDynamicLanguage({ python })

type PythonNode = SgNode<PythonTypes>
type Scope = Map<string, PythonNode | null>

interface Match {
  signal: PythonRule
  node: PythonNode
}

export class PythonMatcher {
  private static readonly SCOPES = new Set([
    "module",
    "function_definition",
    "class_definition",
    "lambda",
    "list_comprehension",
    "set_comprehension",
    "dictionary_comprehension",
    "generator_expression",
  ])
  private readonly scopes = new Map<number, Scope>()
  private readonly comments: SyntaxResult["comments"] = []
  private lastTokenEnd = 0

  static scan(source: string, rules: readonly PythonRule[]): SyntaxResult {
    const root = parse<PythonTypes>("python", source).root()
    const find = Option.liftThrowable((signal: PythonRule) => {
      const any = signal.patterns.map((pattern) => ({ pattern }))
      return root.findAll({ rule: { any } }).map((node) => ({ signal, node }))
    })
    const matches = rules.flatMap((rule) =>
      Option.getOrElse(find(rule), () => []),
    )
    const matcher = new PythonMatcher()
    if (!matches.length || !matcher.index(root, new Map()))
      return { candidates: [], comments: [] }
    const check = Option.liftThrowable((match: Match) => matcher.check(match))
    const candidates = matches.flatMap((match) =>
      Option.getOrElse(check(match), () => []),
    )
    return { candidates, comments: matcher.comments }
  }

  private static span(node: PythonNode) {
    const { start, end } = node.range()
    return { start: start.index, end: end.index }
  }

  private check({ signal, node }: Match): Candidate[] {
    for (const name of signal.imports ?? []) {
      if (!this.lookup(name, node)?.is("import_statement")) return []
    }
    const nodes = [PythonMatcher.span(node)]
    for (const [name, pattern] of Object.entries(signal.resolves ?? {})) {
      const arg = node.getMatch(name)
      if (!arg) return []
      const value = arg.is("identifier") ? this.lookup(arg.text(), arg) : arg
      if (!value?.matches(pattern)) return []
      if (value !== arg) nodes.push(PythonMatcher.span(value))
    }
    return [{ signal, nodes }]
  }

  private lookup(name: string, use: PythonNode): PythonNode | undefined {
    let local = true
    for (const parent of use.ancestors()) {
      const scope = this.scopes.get(parent.id())
      if (!scope) continue
      // A class namespace isn't an enclosing scope for its methods.
      if (!local && parent.is("class_definition")) continue
      local = false
      if (!scope.has(name)) continue
      const value = scope.get(name)
      if (!value || value.range().end.index > use.range().start.index) return
      return value
    }
  }

  private index(node: PythonNode, scope: Scope): boolean {
    if (node.is("ERROR")) return false
    if (node.isLeaf()) return this.token(node)
    this.bindings(node, scope)
    if (PythonMatcher.SCOPES.has(node.kind())) {
      scope = new Map()
      this.scopes.set(node.id(), scope)
    }
    return node.children().every((child) => this.index(child, scope))
  }

  private token(node: PythonNode): boolean {
    const { start, end } = PythonMatcher.span(node)
    // Tree-sitter also recovers missing tokens as zero-width leaves.
    if (start === end) return false
    if (node.is("comment"))
      this.comments.push({ start: this.lastTokenEnd, end })
    this.lastTokenEnd = end
    return true
  }

  private bindings(node: PythonNode, scope: Scope): void {
    const bind = (name: string, value: PythonNode | null = null) =>
      scope.set(name, scope.has(name) ? null : value)
    const shadow = (target: PythonNode | null) => {
      if (!target || target.is("attribute") || target.is("subscript")) return
      if (target.is("identifier")) {
        bind(target.text())
        return
      }
      target.namedChildren().forEach(shadow)
    }
    switch (node.kind()) {
      case "import_statement":
      case "import_from_statement":
        for (const item of node.fieldChildren("name")) {
          const alias = item.field("alias")
          if (alias) shadow(alias)
          else bind(item.text(), PythonMatcher.direct(node) ? node : null)
        }
        break
      case "assignment": {
        const left = node.field("left")
        const statement = node.parent()
        if (
          left?.is("identifier") &&
          statement?.is("expression_statement") &&
          PythonMatcher.direct(statement)
        )
          bind(left.text(), node.field("right"))
        else shadow(left)
        break
      }
      case "function_definition":
      case "class_definition":
      case "named_expression":
        shadow(node.field("name"))
        break
      case "parameters":
      case "lambda_parameters":
        for (const param of node.namedChildren())
          shadow(param.field("name") ?? param.namedChildren()[0] ?? param)
        break
      case "for_statement":
      case "for_in_clause":
      case "augmented_assignment":
        shadow(node.field("left"))
        break
      case "as_pattern":
        shadow(node.field("alias"))
        break
      case "delete_statement":
      case "global_statement":
      case "nonlocal_statement":
        node.namedChildren().forEach(shadow)
    }
  }

  private static direct(statement: PythonNode): boolean {
    const parent = statement.parent()
    if (parent?.is("module")) return true
    const owner = parent?.parent()
    return !!(owner?.is("function_definition") || owner?.is("class_definition"))
  }
}
