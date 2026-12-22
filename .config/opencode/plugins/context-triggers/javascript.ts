import { Lang, type SgNode } from "@ast-grep/napi"
import { AstMatcher, type Check, type Scope } from "./ast"

export class JavaScript extends AstMatcher {
  private static readonly LITERALS = new Set<string | number>([
    "string",
    "number",
    "true",
    "false",
    "null",
    "regex",
  ])

  constructor(language: "javascript" | "typescript", isTsx: boolean) {
    const typescript = isTsx ? Lang.Tsx : Lang.TypeScript
    super(language === "javascript" ? Lang.JavaScript : typescript)
  }

  protected enter(node: SgNode, outer: Scope): Scope {
    const name = node.field("name")
    switch (node.kind()) {
      case "program":
        return { names: new Map() }
      case "function_declaration":
      case "generator_function_declaration":
      case "class_declaration":
      case "abstract_class_declaration":
        this.shadow(name, outer)
        return { names: new Map() }
      case "function_expression":
      case "generator_function":
      case "class":
      case "arrow_function":
      case "method_definition": {
        const inner: Scope = { names: new Map() }
        if (!node.is("method_definition")) this.shadow(name, inner)
        this.shadow(node.field("parameter"), inner)
        return inner
      }
      case "statement_block":
      case "switch_body":
      case "for_statement":
      case "for_in_statement":
      case "catch_clause": {
        const block = {
          names: new Map<string, SgNode | null>(),
          hoisted: outer.hoisted ?? outer,
        }
        this.shadow(node.field("parameter") ?? node.field("left"), block)
        return block
      }
      case "formal_parameters":
        for (const param of node.namedChildren()) this.shadow(param, outer)
        break
      case "import_statement":
        this.imports(node, outer)
        break
      case "variable_declarator": {
        const declaration = node.parent()
        if (name?.is("identifier") && declaration?.field("kind")?.is("const"))
          outer.names.set(name.text(), node.field("value"))
        else if (declaration?.is("variable_declaration"))
          this.shadow(name, outer.hoisted ?? outer)
        else this.shadow(name, outer)
        break
      }
      case "enum_declaration":
        this.shadow(name, outer)
    }
    return outer
  }

  private shadow(node: SgNode | null, scope: Scope): void {
    if (!node) return
    switch (node.kind()) {
      case "identifier":
      case "type_identifier":
      case "shorthand_property_identifier_pattern":
        scope.names.set(node.text(), null)
        break
      case "required_parameter":
      case "optional_parameter":
        this.shadow(node.field("pattern"), scope)
        break
      case "pair_pattern":
        this.shadow(node.field("value"), scope)
        break
      case "assignment_pattern":
      case "object_assignment_pattern":
        this.shadow(node.field("left"), scope)
        break
      case "rest_pattern":
      case "object_pattern":
      case "array_pattern":
        for (const child of node.namedChildren()) this.shadow(child, scope)
    }
  }

  private imports(node: SgNode, scope: Scope): void {
    if (node.children().some((child) => child.is("type"))) return
    const clause = node
      .namedChildren()
      .find((child) => child.is("import_clause"))
    const bind = (item: SgNode): void => {
      if (item.children().some((child) => child.is("type"))) return
      const local = item.is("identifier")
        ? item
        : (item.field("alias") ?? item.field("name"))
      if (local) {
        scope.names.set(local.text(), node)
        return
      }
      item.namedChildren().forEach(bind)
    }
    clause?.namedChildren().forEach(bind)
  }

  protected resolve(capture: SgNode): SgNode | null {
    if (capture.is("spread_element")) return null
    let value = capture
    while (value.is("identifier") || value.is("parenthesized_expression")) {
      const binding = value.is("identifier")
        ? this.lookup(value.text(), value)
        : value.namedChildren().find((child) => !child.is("comment"))
      if (!binding || binding.is("import_statement")) return value
      value = binding
    }
    return value
  }

  protected override test(check: Check): SgNode[] | null {
    const { capture, value, constraint } = check
    if (typeof constraint === "string") return super.test(check)
    if ("literal" in constraint)
      return JavaScript.isLiteral(value) === constraint.literal ? [] : null
    if ("names" in constraint) {
      const names = [JavaScript.nameOf(capture), JavaScript.nameOf(value)]
      return names.some((name) => name && constraint.names.includes(name))
        ? []
        : null
    }
    if (!("from" in constraint)) return super.test(check)
    const receiver = JavaScript.receiver(value)
    if (!receiver) return null
    const binding = this.lookup(receiver.text(), receiver)
    const source = binding?.field("source")?.text().slice(1, -1)
    return source && constraint.from.includes(source) ? [] : null
  }

  private static isLiteral(node: SgNode): boolean {
    if (!node.is("template_string")) return this.LITERALS.has(node.kind())
    return !node
      .namedChildren()
      .some((child) => child.is("template_substitution"))
  }

  private static nameOf(node: SgNode): string | undefined {
    if (node.is("identifier")) return node.text()
    const callee = node.field("function")
    if (callee?.is("identifier")) return callee.text()
    return callee?.field("property")?.text()
  }

  private static receiver(node: SgNode): SgNode | undefined {
    let current: SgNode | null = node
    while (current?.is("call_expression"))
      current = current.field("function")?.field("object") ?? null
    if (current?.is("identifier")) return current
  }
}
