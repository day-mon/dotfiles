import { join } from "node:path"
import * as Bun from "bun"
import { Effect } from "effect"
import { expect } from "vitest"
import { test } from "./fixtures"

test.for([
  {
    path: "UserCard.test.tsx",
    expected: ["TypeScript", "React", "Testing", "Vitest", "React Doctor"],
  },
  {
    path: "web/hooks/use-user.ts",
    expected: ["TypeScript", "React", "React Doctor"],
  },
  {
    path: "lib/useSearch.ts",
    expected: ["TypeScript", "React", "React Doctor"],
  },
  { path: "lib/parse.ts", expected: ["TypeScript"] },
  {
    path: "lib/tests/fixtures.ts",
    expected: ["TypeScript", "Testing", "Vitest"],
  },
  { path: "pyproject.toml", expected: ["Python"] },
  { path: "api/tests/conftest.py", expected: ["Python", "Testing", "pytest"] },
  { path: "api/test_users.py", expected: ["Python", "Testing", "pytest"] },
  { path: "crate/Cargo.toml", expected: ["Rust"] },
  { path: "crate/tests/parser.rs", expected: ["Rust", "Testing"] },
  { path: "server/route_test.go", expected: ["Testing"] },
])(
  "the shipped rules compose the right guides for $path",
  async ({ path, expected }, { standards }) => {
    const matches = await standards(path, "")
    const guides = matches.filter(({ value }) => value.startsWith("# "))
    expect(guides.map(({ value }) => value.split("\n")[0])).toStrictEqual([
      "# Coding standards",
      ...expected.map((heading) => `# ${heading}`),
    ])
  },
)

test("a plain README does not activate source rules", async ({ standards }) => {
  await expect(standards("README.md", "Hello")).resolves.toStrictEqual([])
})

test.for([
  { path: "app/api/items/route.ts", dependencies: { next: "^16.0.0" } },
  { path: "src/main.js", dependencies: { react: "^19.0.0" } },
])(
  "$path gets React Doctor without the component guide or a fixed path",
  async ({ path, dependencies }, { workspace, standards }) => {
    await Bun.write(
      join(workspace.project, "package.json"),
      JSON.stringify({ dependencies }),
    )
    const matches = await standards(path, "")
    const guides = matches.map(({ value }) => value)
    expect(guides).toContainEqual(
      expect.stringContaining("react-doctor@latest"),
    )
    expect(guides).not.toContainEqual(expect.stringContaining("cd web"))
    expect(guides).not.toContainEqual(expect.stringContaining("# React\n"))
  },
)

test.for(["tickets.ts", "app.tsx", "worker.mts", "lib.cts", "tickets.py"])(
  "loads the naming preference on the first read of an empty $0 file",
  async (path, { standards }) => {
    const matches = await standards(path, "")
    const reminders = matches.filter(({ value }) => !value.startsWith("# "))
    expect(reminders.map(({ value }) => value)).toStrictEqual([
      "Assign function and constructor results to a descriptively named variable before accessing their properties. Method chaining is fine.",
    ])
  },
)

test.for(["page.js", "page.jsx", "main.rs", "package.json", "pyproject.toml"])(
  "keeps the naming preference out of %s",
  async (path, { standards }) => {
    const matches = await standards(path, "")
    expect(
      matches.filter(({ value }) => !value.startsWith("# ")),
    ).toStrictEqual([])
  },
)

test("the first TypeScript read covers later Python edits without suppressing the regex reminder", async ({
  workspace,
  standards,
  shippedRules,
}) => {
  const first = await standards("tickets.ts", "input.trim().toLowerCase()")
  const active = new Map(first.map(({ key, value }) => [key, value]))
  const file = join(workspace.directory, "example.py")
  await Bun.write(
    file,
    "import re, json\nprint(User().name)\nre.search(p, json.dumps(data))",
  )
  const pending = shippedRules.pending(active)
  const added = await Effect.runPromise(
    pending.forPatch({ files: [{ file, status: "added" }] }),
  )
  expect(added.map(({ value }) => value)).toStrictEqual([
    expect.stringContaining("# Python"),
    expect.stringContaining("Does this require regex?"),
  ])
})

test("JSX in a .js file still loads the matching package guidance", async ({
  standards,
}) => {
  const matches = await standards(
    "Form.js",
    `import { useForm } from "react-hook-form"
     import { useQuery } from "@tanstack/react-query"
     export const Form = () => <form />`,
  )
  const reminders = matches.filter(({ value }) => !value.startsWith("# "))
  expect(reminders.map(({ value }) => value)).toStrictEqual([
    expect.stringContaining("`react-hook-form`"),
    expect.stringContaining("`tanstack-query`"),
  ])
})

test.for(["ts", "cts", "mts"])(
  "scans generic arrows and ignores type-only imports in .%s",
  async (extension, { standards }) => {
    const matches = await standards(
      `api.${extension}`,
      `import { useQuery } from "@tanstack/react-query"
       import type { Field } from "react-hook-form"
       export const identity = <T>(value: T) => value`,
    )
    const reminders = matches.filter(({ value }) => !value.startsWith("# "))
    expect(reminders.map(({ value }) => value)).toStrictEqual([
      expect.stringContaining("`tanstack-query`"),
      expect.stringContaining("Assign function and constructor results"),
    ])
  },
)

test("package guidance composes with the language preferences", async ({
  workspace,
  standards,
}) => {
  await Bun.write(
    join(workspace.directory, "package.json"),
    JSON.stringify({
      dependencies: { next: "^16.3.0", "better-result": "^3.0.0" },
    }),
  )
  await Bun.write(
    join(workspace.directory, "next.config.mjs"),
    "export default { cacheComponents: true }",
  )
  await Bun.write(join(workspace.directory, "components.json"), "{}")
  const matches = await standards(
    "web/Form.tsx",
    `
    import { useForm } from "react-hook-form"
    import { useQuery } from "@tanstack/react-query"
    export const Form = () => <form>{useForm().formState.isValid && useQuery.name}</form>
  `,
  )
  const guides = matches.filter(({ value }) => value.startsWith("# "))
  const reminders = matches.filter(({ value }) => !value.startsWith("# "))
  expect(guides.map(({ value }) => value.split("\n")[0])).toStrictEqual([
    "# Coding standards",
    "# TypeScript",
    "# better-result",
    "# React Doctor",
    "# Next.js Cache Components",
    "# React",
  ])
  expect(reminders.map(({ value }) => value)).toStrictEqual([
    expect.stringContaining("`react-hook-form`"),
    expect.stringContaining("`shadcn`"),
    expect.stringContaining("`tanstack-query`"),
    expect.stringContaining("Assign function and constructor results"),
  ])
  expect(reminders.every(({ value }) => !value.includes("\n"))).toBe(true)
})
