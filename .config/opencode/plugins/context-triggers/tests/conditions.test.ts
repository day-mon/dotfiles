import * as Bun from "bun"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { expect } from "vitest"
import { ContextRules } from "#rules"
import { test } from "./fixtures"

test("matches imports, not comments or strings, and rescans on the next read", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "imports.md"),
    `---
paths: ["**/*.tsx"]
when: { imports: react-hook-form }
---
Form`,
  )
  await Bun.write(
    workspace.target,
    `// import { useForm } from "react-hook-form"
const message = 'import { useForm } from "react-hook-form"'`,
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const input = { path: workspace.target }
  await expect(Effect.runPromise(rules.forRead(input))).resolves.toStrictEqual(
    [],
  )
  await Bun.write(
    workspace.target,
    `import { useForm } from "react-hook-form"
export const Form = () => <div>{useForm().formState.isValid}</div>`,
  )
  const matched = await Effect.runPromise(rules.forRead(input))
  expect(matched.map(({ value }) => value)).toStrictEqual(["Form"])
})

test("uses the nearest package without leaking root dependencies into a sibling", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "result.md"),
    `---
paths: ["**/*.tsx"]
when: { dependency: better-result }
---
Results`,
  )
  await Bun.write(
    join(workspace.project, "package.json"),
    '{"dependencies":{"better-result":"^3"}}',
  )
  await Bun.write(
    join(workspace.directory, "package.json"),
    '{"dependencies":{"another":"1"}}',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const input = { path: workspace.target }
  await expect(Effect.runPromise(rules.forRead(input))).resolves.toStrictEqual(
    [],
  )
  await Bun.write(
    join(workspace.directory, "package.json"),
    '{"devDependencies":{"better-result":"3"}}',
  )
  const matched = await Effect.runPromise(rules.forRead(input))
  expect(matched.map(({ value }) => value)).toStrictEqual(["Results"])
})

test.for([
  {
    name: "current",
    version: "^16.3.0",
    flag: "cacheComponents: true",
    expected: ["Cache"],
  },
  {
    name: "newer",
    version: "17.0.0",
    flag: "cacheComponents: true,",
    expected: ["Cache"],
  },
  {
    name: "too old",
    version: "16.2.2",
    flag: "cacheComponents: true",
    expected: [],
  },
  {
    name: "disabled",
    version: "16.3.0",
    flag: "cacheComponents: false",
    expected: [],
  },
  {
    name: "comment",
    version: "16.3.0",
    flag: "/* cacheComponents: true */",
    expected: [],
  },
  {
    name: "dynamic",
    version: "16.3.0",
    flag: "cacheComponents: enabled()",
    expected: [],
  },
])(
  "Next.js static configuration: $name",
  async ({ version, flag, expected }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "next.md"),
      `---
paths: ["**/*.tsx"]
when: next-cache-components
---
Cache`,
    )
    await Bun.write(
      join(workspace.project, "package.json"),
      JSON.stringify({ dependencies: { next: version } }),
    )
    await Bun.write(
      join(workspace.project, "next.config.ts"),
      `throw new Error("Never execute configs"); export default { ${flag} }`,
    )
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const matched = await Effect.runPromise(
      rules.forRead({ path: workspace.target }),
    )
    expect(matched.map(({ value }) => value)).toStrictEqual(expected)
  },
)

test("the installed Next version takes precedence over the package range", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "next.md"),
    '---\npaths: ["**/*.tsx"]\nwhen: next-cache-components\n---\nCache',
  )
  await Bun.write(
    join(workspace.project, "package.json"),
    '{"dependencies":{"next":"^16.0.0"}}',
  )
  await Bun.write(
    join(workspace.project, "node_modules/next/package.json"),
    '{"version":"16.3.1"}',
  )
  await Bun.write(
    join(workspace.project, "next.config.js"),
    "module.exports = { cacheComponents: true }",
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Cache"])
})

test("missing or linked package metadata cannot enable project signals or block normal rules", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "base.md"),
    '---\npaths: ["**"]\n---\nBase',
  )
  await Bun.write(
    join(workspace.globalRules, "shadcn.md"),
    '---\npaths: ["**/*.tsx"]\nwhen: shadcn\n---\nUI',
  )
  await Bun.write(
    join(workspace.globalRules, "typo.md"),
    '---\npaths: ["**"]\nwhen: shadcnn\n---\nTypo',
  )
  await Bun.write(join(workspace.globalRules, "outside.json"), "{}")
  await symlink(
    join(workspace.globalRules, "outside.json"),
    join(workspace.project, "components.json"),
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matched = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matched.map(({ value }) => value)).toStrictEqual(["Base"])
})
