import python from "@ast-grep/lang-python"
import { registerDynamicLanguage, type SgNode } from "@ast-grep/napi"
import { AstMatcher, type Scope } from "./ast"

registerDynamicLanguage({ python })

export class Python extends AstMatcher {
  private static readonly SCOPES = new Set<string | number>([
    "module",
    "function_definition",
    "class_definition",
    "lambda",
    "list_comprehension",
    "set_comprehension",
    "dictionary_comprehension",
    "generator_expression",
  ])

  constructor() {
    super("python")
  }

  protected resolve(capture: SgNode): SgNode | null {
    if (!capture.is("identifier")) return capture
    return this.lookup(capture.text(), capture) ?? null
  }

  protected enter(node: SgNode, outer: Scope): Scope {
    Python.bindings(node, outer)
    if (!Python.SCOPES.has(node.kind())) return outer
    // A method doesn't close over the class namespace.
    return { names: new Map(), localOnly: node.is("class_definition") }
  }

  private static bindings(node: SgNode, { names }: Scope): void {
    const bind = (name: string, value: SgNode | null) =>
      names.set(name, names.has(name) ? null : value)
    const shadow = (target: SgNode | null) => {
      if (!target || target.is("attribute") || target.is("subscript")) return
      if (target.is("identifier")) {
        bind(target.text(), null)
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
          else bind(item.text(), this.direct(node) ? node : null)
        }
        break
      case "assignment": {
        const left = node.field("left")
        const statement = node.parent()
        if (
          left?.is("identifier") &&
          statement?.is("expression_statement") &&
          this.direct(statement)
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

  private static direct(statement: SgNode): boolean {
    const parent = statement.parent()
    if (parent?.is("module")) return true
    const owner = parent?.parent()
    return !!(owner?.is("function_definition") || owner?.is("class_definition"))
  }
}
