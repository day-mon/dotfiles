import { join } from "node:path"
import * as Bun from "bun"
import { createPatch } from "diff"
import { Effect } from "effect"
import { expect } from "vitest"
import { ContextRules } from "#rules"
import { test } from "./fixtures"

test.for([
  {
    matcher: "serialized-data-match",
    hit: `const data = JSON.stringify(spans.map(s => s.attributes))
          const sensitive = /0\\.0246/
          expect(data).not.toMatch(sensitive)`,
    miss: `const data = JSON.stringify(spans)
           function check(data: string) { expect(data).not.toMatch(/secret/) }`,
  },
  {
    matcher: "serialized-data-match",
    hit: `/secret/.test(JSON.stringify(response))`,
    miss: `expect(response.name).not.toMatch(/secret/)`,
  },
  {
    matcher: "schema-regex",
    hit: `import { z as schema } from "zod"
          const date = schema.string().min(1).regex(/abc/)`,
    miss: `const date = z.iso.date(); search.regex(/abc/)`,
  },
  {
    matcher: "schema-regex",
    hit: `import * as z from "zod/v4"
          const field = z.string(); field.regex(/abc/)`,
    miss: `import { z } from "zod"
           function check(z) { z.string().regex(/abc/) }`,
  },
  {
    matcher: "dynamic-regex",
    hit: `const view = <div>{new RegExp(\`^\${term}$\`, 'i').test(text)}</div>`,
    miss: `new RegExp("fixed", "i")`,
  },
  {
    matcher: "dynamic-regex",
    hit: `const pattern = RegExp(term, "iu")`,
    miss: `const fixed = "literal"; RegExp(fixed)`,
  },
  {
    matcher: "manual-tokenization",
    hit: `const parts = text.split(/\\s+/); parts.filter(Boolean)`,
    miss: `text.split(",").filter(Boolean)`,
  },
  {
    matcher: "rendered-text-match",
    hit: `const draft = buildSystemPrompt(); draft.replace(/intro/, "")`,
    miss: `filename.replace(/\\.txt$/, "")`,
  },
])(
  "$matcher checks the syntax and the input, not just the method name",
  async ({ matcher, hit, miss }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "check.md"),
      `---\npaths: ["**/*.tsx"]\nwhen: { syntax: [${matcher}] }\n---\nCheck`,
    )
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const input = { path: workspace.target }
    await Bun.write(workspace.target, hit)
    const matches = await Effect.runPromise(rules.forRead(input))
    expect(matches.map(({ value }) => value)).toStrictEqual(["Check"])
    await Bun.write(workspace.target, miss)
    await expect(
      Effect.runPromise(rules.forRead(input)),
    ).resolves.toStrictEqual([])
  },
)

test.for([
  { path: "src/plain.ts", source: `const pattern = /^[0-9a-f]{32}$/` },
  { path: "src/errors.ts", source: `result.match({ ok, err })` },
  {
    path: "src/other.ts",
    source: `import z from "other"; z.string().regex(/abc/)`,
  },
  {
    path: "src/param.ts",
    source: `function build(RegExp) { return new RegExp(term) }`,
  },
  {
    path: "src/local.ts",
    source: `const JSON = service; /x/.test(JSON.stringify(input))`,
  },
  {
    path: "src/destructured.ts",
    source: `const text = JSON.stringify(input)
             records.map(({ text }) => expect(text).toMatch(/abc/))`,
  },
  {
    path: "src/catch.ts",
    source: `const text = JSON.stringify(input)
             try { run() } catch (text) { expect(text).toMatch(/abc/) }`,
  },
  {
    path: "src/example.js",
    source: `// new RegExp(term)\n"prompt.replace(/x/)"`,
  },
  { path: "src/typing.ts", source: `new RegExp(term); const broken = ` },
  { path: "src/generated/sdk.ts", source: `new RegExp(term)` },
  { path: "src/client.generated.ts", source: `new RegExp(term)` },
  { path: "src/huge.ts", source: `new RegExp(term) //${"x".repeat(524288)}` },
])(
  "keeps ordinary guidance without a syntax reminder for $path",
  async ({ path, source }, { standards }) => {
    const matches = await standards(path, source)
    expect(matches[0]?.value).toContain("# Coding standards")
    expect(
      matches.some(({ value }) => value.startsWith("Does this require regex?")),
    ).toBe(false)
  },
)

test("the shipped reminder covers multiple signals only once", async ({
  standards,
}) => {
  const matches = await standards(
    "src/example.mjs",
    `const pattern = RegExp(input)
     expect(JSON.stringify(result)).toMatch(pattern)
     prompt.replace(/header/, "")`,
  )
  const reminders = matches.filter(({ value }) =>
    value.startsWith("Does this require regex?"),
  )
  expect(reminders).toHaveLength(1)
  expect(reminders[0]?.value).not.toContain("JSON.stringify")
})

test("only new or changed patterns trigger a patch reminder, including a changed local constant", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "check.md"),
    '---\npaths: ["**/*.tsx"]\nwhen: { syntax: [serialized-data-match] }\n---\nCheck',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const file = workspace.target
  const before = `const pattern = /old/\nexpect(JSON.stringify(data)).toMatch(pattern)\n`
  const moved = `const title = "🏡"\n${before}`
  const after = moved.replace("/old/", "/new/")
  await Bun.write(file, moved)
  const unrelated = {
    file,
    status: "modified",
    patch: createPatch(file, before, moved),
  }
  await expect(
    Effect.runPromise(rules.forPatch({ files: [unrelated] })),
  ).resolves.toStrictEqual([])
  await Bun.write(file, after)
  const edit = {
    file,
    status: "modified",
    patch: createPatch(file, moved, after),
  }
  const hits = await Effect.runPromise(rules.forPatch({ files: [edit] }))
  expect(hits.map(({ value }) => value)).toStrictEqual(["Check"])
})

test.for([
  {
    edit: "trailing comment",
    before: "new RegExp(term)",
    after: "new RegExp(term) // unrelated",
    expected: [],
  },
  {
    edit: "comment inside an expression",
    before: "new RegExp(prefix + /* old */ term)",
    after: "new RegExp(prefix + /* revised */ term)",
    expected: [],
  },
  {
    edit: "neighbor on the same line",
    before: "log(1); new RegExp(term); other(1)",
    after: "log(2); new RegExp(term); other(2)",
    expected: [],
  },
  {
    edit: "multiline pattern",
    before: "new RegExp(\n  prefix +\n  original\n)",
    after: "new RegExp(\n  prefix +\n  updated\n)",
    expected: ["Check"],
  },
  {
    edit: "new expression after a Unicode character",
    before: `log("🏡")`,
    after: `log("🏡"); new RegExp(term)`,
    expected: ["Check"],
  },
])(
  "checks only the modified expression: $edit",
  async ({ before, after, expected }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "check.md"),
      '---\npaths: ["**/*.tsx"]\nwhen: { syntax: [dynamic-regex] }\n---\nCheck',
    )
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const file = workspace.target
    await Bun.write(file, `    ${after}`)
    const patch = createPatch(file, before, after)
    const results = await Effect.runPromise(
      rules.forPatch({ files: [{ file, status: "modified", patch }] }),
    )
    expect(results.map(({ value }) => value)).toStrictEqual(expected)
  },
)

test("a shared reminder is deduplicated across files and later reads in the same session", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "check.md"),
    '---\npaths: ["**/*.tsx"]\nwhen: { syntax: [dynamic-regex, manual-tokenization] }\n---\nCheck',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const other = join(workspace.directory, "two.tsx")
  await Bun.write(workspace.target, `new RegExp(input)`)
  await Bun.write(other, `text.split(/\\s+/).map(trim)`)
  const files = [workspace.target, other].map((file) => ({
    file,
    status: "added",
  }))
  const matches = await Effect.runPromise(rules.forPatch({ files }))
  expect(matches.map(({ value }) => value)).toStrictEqual(["Check"])
  const active = new Map(matches.map(({ key, value }) => [key, value]))
  const read = { path: workspace.target }
  await expect(
    Effect.runPromise(rules.pending(active).forRead(read)),
  ).resolves.toStrictEqual([])
  await expect(Effect.runPromise(rules.forRead(read))).resolves.toStrictEqual(
    matches,
  )
})

test("missing, truncated, or malformed diffs don't turn a patch into a whole-file scan", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "base.md"),
    '---\npaths: ["**"]\n---\nBase',
  )
  await Bun.write(
    join(workspace.globalRules, "check.md"),
    '---\npaths: ["**/*.tsx"]\nwhen: { syntax: [dynamic-regex] }\n---\nCheck',
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const file = workspace.target
  const source = "new RegExp(term)\n"
  await Bun.write(file, source)
  const results = await Effect.runPromise(
    Effect.forEach(
      [
        {},
        { patch: "broken" },
        { patch: createPatch(file, "", "other()\n") },
        { patch: createPatch(file, "", source), more: true },
      ],
      (detail) =>
        rules.forPatch({ files: [{ file, status: "modified", ...detail }] }),
    ),
  )
  expect(results.map((hits) => hits.map(({ value }) => value))).toStrictEqual([
    ["Base"],
    ["Base"],
    ["Base"],
    ["Base"],
  ])
})
