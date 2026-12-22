import * as Bun from "bun"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { expect } from "vitest"
import { ContextRules } from "#rules"
import { test } from "./fixtures"

test("combines include-only and inline rules, deduplicating across scopes and files", async ({
  workspace,
}) => {
  await Bun.write(workspace.trust, JSON.stringify([workspace.project]))
  await Bun.write(
    join(workspace.skills, "standards/SKILL.md"),
    "---\nname: standards\n---\nUniversal",
  )
  await Bun.write(
    join(workspace.skills, "standards/references/tests.md"),
    "Testing",
  )
  await Bun.write(
    join(workspace.globalRules, "base.md"),
    `---
paths: ["**/*.tsx"]
include: [standards/SKILL.md, standards/references/tests.md]
---`,
  )
  await Bun.write(
    join(workspace.projectRules, "tests.md"),
    `---
paths: ["**/*.test.tsx"]
include: [standards/references/tests.md, standards/references/tests.md]
---
Local advice`,
  )
  await Bun.write(join(workspace.directory, "other.tsx"), "export {}")
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const first = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  const second = await Effect.runPromise(rules.forRead({ path: "other.tsx" }))
  expect(first.map(({ value }) => value)).toStrictEqual([
    "Universal",
    "Testing",
    "Local advice",
  ])
  expect(second).toStrictEqual(first.slice(0, 2))
  expect(new Set(first.map(({ key }) => key)).size).toBe(3)
})

test("unavailable references and symlinks cannot suppress safe siblings or expose other files", async ({
  workspace,
}) => {
  await Bun.write(join(workspace.skills, "safe/references/guide.md"), "Safe")
  await Bun.write(join(workspace.project, "outside.md"), "Do not inject.")
  await symlink(
    join(workspace.project, "outside.md"),
    join(workspace.skills, "safe/references/link.md"),
  )
  await Bun.write(
    join(workspace.globalRules, "test.md"),
    `---
paths: ["**"]
include:
  - safe/references/link.md
  - safe/references/missing.md
  - safe/references/guide.md
---
Inline`,
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(
    rules.forRead({ path: workspace.target }),
  )
  expect(matches.map(({ value }) => value)).toStrictEqual(["Safe", "Inline"])
})

test.for([
  "/tmp/secrets.md",
  "standards/references/../../other/SKILL.md",
  "standards/references/token.txt",
  "standards/.env",
  "standards/references/../SKILL.md",
])("rejects unsafe include %s", async (name, { workspace }) => {
  await Bun.write(
    join(workspace.globalRules, "bad.md"),
    `---
paths: ["**"]
include: ["${name}"]
---
Must not apply`,
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  await expect(
    Effect.runPromise(rules.forRead({ path: workspace.target })),
  ).resolves.toStrictEqual([])
})

test("reads edited guidance on reload using the original session key", async ({
  workspace,
}) => {
  const guide = join(workspace.skills, "standards/references/guide.md")
  await Bun.write(guide, "Original")
  await Bun.write(
    join(workspace.globalRules, "base.md"),
    `---
paths: ["**"]
include: [standards/references/guide.md]
---
`,
  )
  const before = await Effect.runPromise(ContextRules.load(workspace))
  const first = await Effect.runPromise(
    before.forRead({ path: workspace.target }),
  )
  await Bun.write(guide, "Updated")
  const after = await Effect.runPromise(ContextRules.load(workspace))
  const second = await Effect.runPromise(
    after.forRead({ path: workspace.target }),
  )
  expect(first.map(({ value }) => value)).toStrictEqual(["Original"])
  expect(second).toStrictEqual([{ key: first[0]?.key, value: "Updated" }])
})
