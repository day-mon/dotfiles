import * as Bun from "bun"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { expect } from "vitest"
import { ContextRules } from "#rules"
import { test } from "./fixtures"

test("a multi-file patch loads shared guidance once and skips deletions and outside files", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "source.md"),
    '---\npaths: ["**/*.{ts,tsx}"]\n---\nSource',
  )
  await Bun.write(
    join(workspace.globalRules, "other.md"),
    '---\npaths: ["**/*.py"]\n---\nPython',
  )
  await Bun.write(join(workspace.directory, "new.ts"), "export {}")
  await Bun.write(join(workspace.directory, "old.py"), "")
  const outside = join(workspace.project, "..", "outside.py")
  await Bun.write(outside, "")
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forPatch({
      files: [
        { file: workspace.target, status: "modified" },
        { file: "new.ts", status: "added" },
        { file: "old.py", status: "deleted" },
        { file: outside, status: "modified" },
      ],
    }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Source"])
  await expect(
    Effect.runPromise(rules.forPatch(undefined)),
  ).resolves.toStrictEqual([])
})

test("matches from the checkout root and returns each rule body once", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "private", "tests.md"),
    '---\r\npaths:\r\n  - "**/*.test.{ts,tsx}"\r\n  - "web/*.tsx"\r\n---\r\nTest behavior.\r\n',
  )
  await Bun.write(
    join(workspace.globalRules, "page.md"),
    "---\npaths: [web/page.test.tsx]\n---\nCheck accessibility.",
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const relative = await Effect.runPromise(
    rules.forRead({ path: "page.test.tsx" }),
  )
  const absolute = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(relative.map(({ value }) => value)).toStrictEqual([
    "Check accessibility.",
    "Test behavior.",
  ])
  expect(absolute).toStrictEqual(relative)
})

test.for([
  { name: "empty list", list: "[]" },
  { name: "broken JSON", list: "{" },
  { name: "wildcard", list: '["*"]' },
  { name: "wrong shape", list: '{"paths":["*"]}' },
])(
  "ignores project rules with $name but keeps global guidance",
  async ({ list }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "tests.md"),
      '---\npaths: ["**/*.tsx"]\n---\nGlobal',
    )
    await Bun.write(
      join(workspace.projectRules, "tests.md"),
      '---\npaths: ["**/*.tsx"]\n---\nLocal',
    )
    await Bun.write(
      join(workspace.projectRules, "private", "trusted-projects.json"),
      JSON.stringify([workspace.project]),
    )
    await Bun.write(workspace.trust, list)
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const matches = await Effect.runPromise(
      rules.forRead({ path: workspace.target }),
    )
    expect(matches.map(({ value }) => value)).toStrictEqual(["Global"])
  },
)

test("trust applies only to the exact checkout, not a parent", async ({
  workspace,
}) => {
  await Bun.write(
    workspace.trust,
    JSON.stringify([join(workspace.project, "..")]),
  )
  await Bun.write(
    join(workspace.projectRules, "tests.md"),
    '---\npaths: ["**"]\n---\nLocal',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  await expect(
    Effect.runPromise(rules.forRead({ path: workspace.target })),
  ).resolves.toStrictEqual([])
})

test("a checkout cannot grant itself trust when the global list is missing", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.projectRules, "private", "trusted-projects.json"),
    JSON.stringify([workspace.project]),
  )
  await Bun.write(
    join(workspace.projectRules, "local.md"),
    '---\npaths: ["**"]\n---\nLocal',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  await expect(
    Effect.runPromise(rules.forRead({ path: workspace.target })),
  ).resolves.toStrictEqual([])
})

test("combines same-named rules in a trusted checkout without key collisions", async ({
  workspace,
}) => {
  await Bun.write(workspace.trust, JSON.stringify([workspace.project]))
  await Bun.write(
    join(workspace.globalRules, "tests.md"),
    '---\npaths: ["**"]\n---\nGlobal',
  )
  await Bun.write(
    join(workspace.projectRules, "tests.md"),
    '---\npaths: ["**"]\n---\nLocal',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Global", "Local"])
  expect(new Set(matches.map(({ key }) => key)).size).toBe(2)
})

test("skips malformed rules without losing valid siblings", async ({
  workspace,
}) => {
  await Bun.write(join(workspace.globalRules, "missing.md"), "No header.")
  await Bun.write(
    join(workspace.globalRules, "invalid.md"),
    "---\npaths: [\n---\nBroken",
  )
  await Bun.write(
    join(workspace.globalRules, "empty.md"),
    '---\npaths: ["**"]\n---\n  ',
  )
  await Bun.write(
    join(workspace.globalRules, "wrong.md"),
    "---\npaths: [1]\n---\nWrong type",
  )
  await Bun.write(
    join(workspace.globalRules, "valid.md"),
    '---\npaths: ["**"]\n---\nValid',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Valid"])
})

test("ignores directory reads, missing files, nonmatches and malformed inputs", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "web.md"),
    '---\npaths: ["web", "**/*.ts"]\n---\nTypeScript',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const inputs = [
    { path: "." },
    { path: "absent.ts" },
    { path: workspace.target },
    { path: 1 },
  ]
  const results = await Effect.runPromise(
    Effect.forEach(inputs, (input) => rules.forRead(input)),
  )
  expect(results).toStrictEqual([[], [], [], []])
})

test("does not follow symlinks out of the checkout or a linked project rule directory", async ({
  workspace,
}) => {
  await Bun.write(workspace.trust, JSON.stringify([workspace.project]))
  await Bun.write(
    join(workspace.globalRules, "tests.md"),
    '---\npaths: ["**"]\n---\nGlobal',
  )
  await Bun.write(join(workspace.project, ".opencode", "placeholder"), "")
  await symlink(workspace.globalRules, workspace.projectRules)
  await symlink(workspace.trust, join(workspace.directory, "linked.json"))
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Global"])
  await expect(
    Effect.runPromise(rules.forRead({ path: "linked.json" })),
  ).resolves.toStrictEqual([])
  await expect(
    Effect.runPromise(rules.forRead({ path: workspace.trust })),
  ).resolves.toStrictEqual([])
})
