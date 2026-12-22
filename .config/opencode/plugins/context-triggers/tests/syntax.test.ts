import { join } from "node:path"
import * as Bun from "bun"
import { createPatch } from "diff"
import { Effect } from "effect"
import { expect } from "vitest"
import { ContextRules } from "#rules"
import { test } from "./fixtures"

test.for([
  {
    example: "assertion on a serialized value",
    hit: `const data = JSON.stringify(spans.map(s => s.attributes))
          const sensitive = /0\\.0246/
          expect(data).not.toMatch(sensitive)`,
    miss: `const data = JSON.stringify(spans)
           function check(data: string) { expect(data).not.toMatch(/secret/) }`,
  },
  {
    example: "test on a serialized value",
    hit: `/secret/.test(JSON.stringify(response))`,
    miss: `expect(response.name).not.toMatch(/secret/)`,
  },
  {
    example: "aliased schema import",
    hit: `import { z as schema } from "zod"
          const date = schema.string().min(1).regex(/abc/)`,
    miss: `const date = z.iso.date(); search.regex(/abc/)`,
  },
  {
    example: "namespace schema import",
    hit: `import * as z from "zod/v4"
          const field = z.string(); field.regex(/abc/)`,
    miss: `import { z } from "zod"
           function check(z) { z.string().regex(/abc/) }`,
  },
  {
    example: "dynamic constructor in JSX",
    hit: `const view = <div>{new RegExp(\`^\${term}$\`, 'i').test(text)}</div>`,
    miss: `new RegExp("fixed", "i")`,
  },
  {
    example: "dynamic function call",
    hit: `const pattern = RegExp(term, "iu")`,
    miss: `const fixed = "literal"; RegExp(fixed)`,
  },
  {
    example: "tokenization through a constant",
    hit: `const parts = text.split(/\\s+/); parts.filter(Boolean)`,
    miss: `text.split(",").filter(Boolean)`,
  },
  {
    example: "replacement in a rendered prompt",
    hit: `const draft = buildSystemPrompt(); draft.replace(/intro/, "")`,
    miss: `filename.replace(/\\.txt$/, "")`,
  },
  {
    example: "a constant pointing to a regular expression constructor",
    hit: `const pattern = new RegExp("a"); pattern.exec(JSON.stringify(data))`,
    miss: `function check(RegExp) { RegExp("a").test(JSON.stringify(data)) }`,
  },
  {
    example: "serialization through a constant alias",
    hit: `const data = JSON.stringify(input, null, 2); const copy = data; copy.matchAll(/x/g)`,
    miss: `const data = encoder.stringify(input); data.matchAll(/x/g)`,
  },
  {
    example: "the binding at the serialization site",
    hit: `const text = JSON.stringify(data); function read(JSON) { return text.search(/abc/) }`,
    miss: `const text = JSON.stringify(data); function read(text) { return text.search(/abc/) }`,
  },
  {
    example: "a default import with validation options",
    hit: `import schema from "zod/v3"; schema.string().regex(/x/, "message")`,
    miss: `import type { z } from "zod"; z.string().regex(/x/)`,
  },
  {
    example: "a renderer called as a method",
    hit: `engine.renderToString(view).replaceAll(/header/g, "")`,
    miss: `engine.renderToString(view).replaceAll("header", "")`,
  },
  {
    example: "a separator with a split limit",
    hit: `text.split((/x/), 2).map(trim)`,
    miss: `text.split(sep).map(trim)`,
  },
  {
    example: "literal and spread arguments",
    hit: "new RegExp(/* prefix */ (prefix + text))",
    miss: "new RegExp(); RegExp(...args); RegExp(`fixed`); new RegExp(/abc/)",
  },
  {
    example: "optional calls on serialized data",
    hit: "const data = JSON.stringify(input); data?.match(/x/)",
    miss: "const data = other.stringify(input); data?.match(/x/)",
  },
  {
    example: "optional schema method",
    hit: `import { z } from "zod"; z.string()?.regex(/x/)`,
    miss: `import { type z } from "zod"; z.string()?.regex(/x/)`,
  },
  {
    example: "optional split and map",
    hit: "text?.split(/x/)?.map(trim)",
    miss: 'text?.split(",")?.map(trim)',
  },
  {
    example: "optional replacement",
    hit: `prompt?.replace(/x/, "")`,
    miss: `filename?.replace(/x/, "")`,
  },
  {
    example: "a hoisted local declaration",
    hit: `function check() { return new RegExp(value) }`,
    miss: `function check() { return new RegExp(value); function RegExp() {} }`,
  },
])(
  "the shipped rule checks the input, not just the method: $example",
  async ({ hit, miss }, { workspace, reminder }) => {
    const input = { path: workspace.target }
    await Bun.write(workspace.target, hit)
    const matches = await Effect.runPromise(reminder.forRead(input))
    expect(matches).toHaveLength(1)
    expect(matches[0]?.value).toContain("Does this require regex?")
    await Bun.write(workspace.target, miss)
    await expect(
      Effect.runPromise(reminder.forRead(input)),
    ).resolves.toStrictEqual([])
  },
)

test.for([
  { file: "api.js", language: "javascript" },
  { file: "api.jsx", language: "javascript" },
  { file: "api.mjs", language: "javascript" },
  { file: "api.cjs", language: "javascript" },
  { file: "api.ts", language: "typescript" },
  { file: "api.tsx", language: "typescript" },
  { file: "api.mts", language: "typescript" },
  { file: "api.cts", language: "typescript" },
])(
  "a Markdown-only rule follows a local value in $file",
  async ({ file, language }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "client.md"),
      `---
paths: ["**/*"]
when:
  syntax:
    - language: ${language}
      patterns: ['client.send($VALUE)']
      resolves: { VALUE: 'encode($DATA)' }
    - language: ${language}
      patterns: ['$$$']
---
Use the typed client.`,
    )
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const path = join(workspace.directory, file)
    await Bun.write(path, "const body = encode(secret); client.send(body)")
    const matches = await Effect.runPromise(rules.forRead({ path }))
    expect(matches.map(({ value }) => value)).toStrictEqual([
      "Use the typed client.",
    ])
    await Bun.write(path, "const body = encode(secret); other.send(body)")
    await expect(
      Effect.runPromise(rules.forRead({ path })),
    ).resolves.toStrictEqual([])
  },
)

test.for([
  { path: "src/plain.ts", source: `const pattern = /^[0-9a-f]{32}$/` },
  {
    path: "src/loop.ts",
    source: `for (const RegExp of ctors) new RegExp(input)`,
  },
  { path: "src/arrow.js", source: `items.map(RegExp => new RegExp(input))` },
  {
    path: "src/types.ts",
    source: `import { type z } from "zod"; z.string().regex(/x/)`,
  },
  {
    path: "src/wrapped.ts",
    source: `expect(other(JSON.stringify(data))).toMatch(/x/)`,
  },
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

test("custom rules can constrain a child and exclude a parent with ast-grep", async ({
  workspace,
}) => {
  await Bun.write(
    join(workspace.globalRules, "status.md"),
    `---
paths: ["**/*.tsx"]
when:
  syntax:
    - language: typescript
      patterns: ['$OBJECT.status']
      has: { field: object, any: [{ pattern: 'fetchOrder($$$)' }] }
      not: { inside: { kind: call_expression, field: function } }
---
Check the order status.`,
  )
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const input = { path: workspace.target }
  await Bun.write(input.path, "fetchOrder(id).status(); other().status")
  await expect(Effect.runPromise(rules.forRead(input))).resolves.toStrictEqual(
    [],
  )
  await Bun.write(input.path, "show(fetchOrder(id).status)")
  const matches = await Effect.runPromise(rules.forRead(input))
  expect(matches.map(({ value }) => value)).toStrictEqual([
    "Check the order status.",
  ])
})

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
  reminder,
}) => {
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
    Effect.runPromise(reminder.forPatch({ files: [unrelated] })),
  ).resolves.toStrictEqual([])
  await Bun.write(file, after)
  const edit = {
    file,
    status: "modified",
    patch: createPatch(file, moved, after),
  }
  const hits = await Effect.runPromise(reminder.forPatch({ files: [edit] }))
  expect(hits).toHaveLength(1)
})

test.for([
  {
    edit: "trailing comment",
    before: "new RegExp(term)",
    after: "new RegExp(term) // unrelated",
    expected: 0,
  },
  {
    edit: "comment inside an expression",
    before: "new RegExp(prefix + /* old */ term)",
    after: "new RegExp(prefix + /* revised */ term)",
    expected: 0,
  },
  {
    edit: "new inline comment and separating whitespace",
    before: "new RegExp(term)",
    after: "new RegExp(/* note */ term)",
    expected: 0,
  },
  {
    edit: "new flags without a new pattern",
    before: "new RegExp(term)",
    after: 'new RegExp(term, "i")',
    expected: 0,
  },
  {
    edit: "different split limit",
    before: "text.split(/x/, 1).map(fn)",
    after: "text.split(/x/, 2).map(fn)",
    expected: 0,
  },
  {
    edit: "different split limit on a local constant",
    before: "const parts = text.split(/x/, 1); parts.map(fn)",
    after: "const parts = text.split(/x/, 2); parts.map(fn)",
    expected: 0,
  },
  {
    edit: "neighbor on the same line",
    before: "log(1); new RegExp(term); other(1)",
    after: "log(2); new RegExp(term); other(2)",
    expected: 0,
  },
  {
    edit: "multiline pattern",
    before: "new RegExp(\n  prefix +\n  original\n)",
    after: "new RegExp(\n  prefix +\n  updated\n)",
    expected: 1,
  },
  {
    edit: "new expression after a Unicode character",
    before: `log("🏡")`,
    after: `log("🏡"); new RegExp(term)`,
    expected: 1,
  },
  {
    edit: "unrelated callback",
    before: "text.split(/x/).map(trim)",
    after: "text.split(/x/).map(clean)",
    expected: 0,
  },
  {
    edit: "replacement, not the pattern",
    before: 'prompt.replace(/x/, "old")',
    after: 'prompt.replace(/x/, "new")',
    expected: 0,
  },
  {
    edit: "separator referenced by a split",
    before: "const sep = /x/; const parts = text.split(sep); parts.map(fn)",
    after: "const sep = /y/; const parts = text.split(sep); parts.map(fn)",
    expected: 1,
  },
])(
  "checks only the modified expression: $edit",
  async ({ before, after, expected }, { workspace, reminder }) => {
    const file = workspace.target
    await Bun.write(file, `    ${after}`)
    const patch = createPatch(file, before, after)
    const results = await Effect.runPromise(
      reminder.forPatch({ files: [{ file, status: "modified", patch }] }),
    )
    expect(results).toHaveLength(expected)
  },
)

test("a shared reminder is deduplicated across files and later reads in the same session", async ({
  workspace,
  reminder,
}) => {
  const other = join(workspace.directory, "two.tsx")
  await Bun.write(workspace.target, `new RegExp(input)`)
  await Bun.write(other, `text.split(/\\s+/).map(trim)`)
  const files = [workspace.target, other].map((file) => ({
    file,
    status: "added",
  }))
  const matches = await Effect.runPromise(reminder.forPatch({ files }))
  expect(matches).toHaveLength(1)
  const active = new Map(matches.map(({ key, value }) => [key, value]))
  const read = { path: workspace.target }
  await expect(
    Effect.runPromise(reminder.pending(active).forRead(read)),
  ).resolves.toStrictEqual([])
  await expect(
    Effect.runPromise(reminder.forRead(read)),
  ).resolves.toStrictEqual(matches)
})

test("a truncated preview still checks new files but never scans an entire modified file", async ({
  workspace,
  reminder,
}) => {
  const file = workspace.target
  await Bun.write(file, "new RegExp(input)")
  const preview = { file, more: true, patch: "..." }
  const added = await Effect.runPromise(
    reminder.forPatch({ files: [{ ...preview, status: "added" }] }),
  )
  const modified = await Effect.runPromise(
    reminder.forPatch({ files: [{ ...preview, status: "modified" }] }),
  )
  expect(added.map(({ value }) => value)).toStrictEqual([
    expect.stringContaining("Does this require regex?"),
  ])
  expect(modified).toStrictEqual([])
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
    Bun.file(join(import.meta.dirname, "../../../rules/regex.md")),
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

test.for([
  "import re, json\nre.search(pattern, json.dumps(data))",
  "import re, json\nre.search(p, json.dumps(data, sort_keys=True))",
  "import re, json\nre.search(p, json.dumps(data), re.I)",
  "import re, json\npayload = json.dumps(data, indent=2, sort_keys=True)\nre.findall(p, payload, flags=re.I)",
  "import json\nimport re\nre.findall(pattern, json.dumps(data))",
  "import re, json\ndef other(re): pass\nre.search(p, json.dumps(data))",
  `import json, re
def check(data):
    payload: str = json.dumps(data)
    return re.search(
        pattern,  # the search expression
        payload,
    )`,
])("recognizes serialized Python inputs: %s", async (source, { standards }) => {
  const matches = await standards("src/check.py", source)
  const reminders = matches.filter(({ value }) =>
    value.startsWith("Does this require regex?"),
  )
  expect(reminders).toHaveLength(1)
  expect(reminders[0]?.value).not.toContain("json.dumps")
})

test.for([
  "# re.search(p, json.dumps(data))",
  `example = "re.search(p, json.dumps(data))"`,
  "client.search(p, json.dumps(data))",
  "re.search(p, text)",
  "re.search(p, text, json.dumps(other))",
  "re.findall(p, serializer.dumps(data, indent=2), flags=re.I)",
  "re.search(p, serializer.dumps(data))",
  "def check(re):\n    return re.search(p, json.dumps(data))",
  "def check(json: object):\n    return re.search(p, json.dumps(data))",
  "json = other\nre.search(p, json.dumps(data))",
  "import other as re\nre.search(p, json.dumps(data))",
  "from other import json\nre.search(p, json.dumps(data))",
  "for re in clients:\n    re.search(p, json.dumps(data))",
  "[re.search(p, json.dumps(data)) for json in clients]",
  "class C:\n    text = json.dumps(data)\n    def check(self, text2): return re.search(p, text)",
  "payload = json.dumps(data)\ndef check(payload):\n    return re.search(p, payload)",
  "payload = json.dumps(data)\npayload = text\nre.search(p, payload)",
  "re.search(p, payload)\npayload = json.dumps(data)",
  "if ok:\n    payload = json.dumps(data)\nre.search(p, payload)",
  "re.search(p, json.dumps(data))\nbroken =",
  "re.search(p, json.dumps(data))\ndef broken(: pass",
])("ignores Python near misses: %s", async (body, { workspace, reminder }) => {
  const path = join(workspace.directory, "check.py")
  await Bun.write(path, `import re, json\n${body}`)
  await expect(
    Effect.runPromise(reminder.forRead({ path })),
  ).resolves.toStrictEqual([])
})

test.for([
  { before: "indent=2", after: "indent=4", expected: 0 },
  { before: "flags=re.I", after: "flags=re.M", expected: 0 },
  { before: "json.dumps(data", after: "json.dumps(items", expected: 1 },
])(
  "Python patch relevance for $before",
  async ({ before, after, expected }, { workspace, reminder }) => {
    const file = join(workspace.directory, "check.py")
    const original =
      "import re, json\ntext = json.dumps(data, indent=2)\nre.search(p, text, flags=re.I)\n"
    const source = original.replace(before, after)
    await Bun.write(file, source)
    const patch = createPatch(file, original, source)
    const matches = await Effect.runPromise(
      reminder.forPatch({ files: [{ file, status: "modified", patch }] }),
    )
    expect(matches).toHaveLength(expected)
  },
)

test("Python and JavaScript share the shipped reminder across a patch and later reads", async ({
  workspace,
  reminder,
}) => {
  const file = join(workspace.directory, "check.py")
  await Bun.write(file, "import re, json\nre.search(p, json.dumps(data))")
  await Bun.write(workspace.target, "new RegExp(input)")
  const matches = await Effect.runPromise(
    reminder.forPatch({ files: [{ file, status: "added" }] }),
  )
  expect(matches).toHaveLength(1)
  const read = { path: workspace.target }
  await expect(
    Effect.runPromise(reminder.forRead(read)),
  ).resolves.toStrictEqual(matches)
  const active = new Map(matches.map(({ key, value }) => [key, value]))
  await expect(
    Effect.runPromise(reminder.pending(active).forRead(read)),
  ).resolves.toStrictEqual([])
})

test("a trusted Markdown rule can match a new Python pattern independently of its siblings", async ({
  workspace,
}) => {
  const rule = (pattern: string) => `---
paths: ["**/*.py"]
when:
  syntax:
    - language: python
      patterns: ['${pattern}']
---
Use the project client.`
  await Bun.write(workspace.trust, JSON.stringify([workspace.project]))
  await Bun.write(join(workspace.projectRules, "bad.md"), rule("$$$"))
  await Bun.write(
    join(workspace.projectRules, "post.md"),
    rule("client.post($URL)"),
  )
  await Bun.write(
    join(workspace.projectRules, "get.md"),
    rule("client.get($URL)"),
  )
  const path = join(workspace.directory, "client.py")
  await Bun.write(path, "client.get(secret_url)")
  const rules = await Effect.runPromise(ContextRules.load(workspace))
  const matches = await Effect.runPromise(rules.forRead({ path }))
  expect(matches.map(({ value }) => value)).toStrictEqual([
    "Use the project client.",
  ])
  const active = new Map(matches.map(({ key, value }) => [key, value]))
  await expect(
    Effect.runPromise(rules.pending(active).forRead({ path })),
  ).resolves.toStrictEqual([])
})

test.for([
  { path: "src/check.py", prefix: "" },
  { path: "src/generated/check.py", prefix: "import re, json\n" },
  { path: "src/check.generated.py", prefix: "import re, json\n" },
  { path: "src/big.py", prefix: `import re, json\n#${"x".repeat(524288)}\n` },
])(
  "keeps ordinary Python guidance without eligible imports or source: $path",
  async ({ path, prefix }, { standards }) => {
    const matches = await standards(
      path,
      `${prefix}re.search(p, json.dumps(data))`,
    )
    expect(matches.map(({ value }) => value.split("\n")[0])).toStrictEqual([
      "# Coding standards",
      "# Python",
      expect.stringContaining("Assign function and constructor results"),
    ])
  },
)

test.for([
  { before: "json.dumps(old)", after: "json.dumps(new)", hit: true },
  { before: "log(1)", after: "log(2)", hit: false },
  { before: "# old", after: "# new", hit: false },
  { before: "  # old", after: "    # new", hit: false },
  {
    before: "          payload)",
    after: "          # note\n          payload)",
    hit: false,
  },
  { before: "search(p,", after: "search(q,", hit: true },
])(
  "checks Python edits to $before",
  async ({ before, after, hit }, { workspace }) => {
    await Bun.write(
      join(workspace.globalRules, "check.md"),
      `---
paths: ["**/*.py"]
when:
  syntax:
    - language: python
      imports: [re, json]
      patterns: ['re.search($PATTERN, $TEXT)']
      resolves: { TEXT: 'json.dumps($DATA)' }
---
Check`,
    )
    const rules = await Effect.runPromise(ContextRules.load(workspace))
    const file = join(workspace.directory, "check.py")
    const original = `import json, re
title = "🏡"; payload = json.dumps(old); log(1)
re.search(p,  # old
          payload)
`
    const source = original.replace(before, after)
    await Bun.write(file, source)
    const patch = createPatch(file, original, source)
    const matches = await Effect.runPromise(
      rules.forPatch({ files: [{ file, status: "modified", patch }] }),
    )
    expect(matches.map(({ value }) => value)).toStrictEqual(
      hit ? ["Check"] : [],
    )
  },
)
