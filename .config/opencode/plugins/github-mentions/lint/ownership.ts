import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins"

const noPromiseField = defineRule({
  create(context) {
    const check = (node: ESTree.Node) => {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (
          parent.type === "TSFunctionType" ||
          parent.type === "ArrowFunctionExpression" ||
          parent.type === "FunctionExpression"
        )
          return
        if (
          parent.type === "PropertyDefinition" ||
          parent.type === "TSParameterProperty" ||
          parent.type === "AccessorProperty"
        ) {
          context.report({
            node,
            message:
              "Keep promises local to the operation. Store explicit state on the instance.",
          })
          return
        }
      }
    }
    return {
      TSTypeReference(node) {
        const name = node.typeName
        if (name.type !== "Identifier") return
        if (name.name === "Promise" || name.name === "PromiseLike") check(node)
      },
      NewExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "Promise")
          check(node)
      },
      CallExpression(node) {
        const target = node.callee
        if (
          target.type !== "MemberExpression" ||
          target.object.type !== "Identifier"
        )
          return
        if (target.object.name === "Promise") check(node)
      },
    }
  },
})

const noFreeFunctions = defineRule({
  create(context) {
    return {
      Program(program) {
        for (const statement of program.body) {
          const node =
            statement.type === "ExportNamedDeclaration" ||
            statement.type === "ExportDefaultDeclaration"
              ? statement.declaration
              : statement
          if (!node) continue
          const free =
            node.type === "FunctionDeclaration" ||
            (node.type === "VariableDeclaration" &&
              node.declarations.some(
                ({ init }) =>
                  init?.type === "ArrowFunctionExpression" ||
                  init?.type === "FunctionExpression",
              ))
          if (free)
            context.report({
              node,
              message:
                "Move the helper onto the service or repository that owns it.",
            })
        }
      },
    }
  },
})

export default definePlugin({
  meta: { name: "ownership" },
  rules: {
    "no-promise-field": noPromiseField,
    "no-free-functions": noFreeFunctions,
  },
})
