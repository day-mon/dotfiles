import { join } from "node:path"
import * as Bun from "bun"
import { expect } from "vitest"
import { test } from "./fixtures"

test.for([
  {
    path: "UserCard.test.tsx",
    expected: ["TypeScript", "React", "Testing", "Vitest"],
  },
  { path: "web/hooks/use-user.ts", expected: ["TypeScript", "React"] },
  { path: "lib/useSearch.ts", expected: ["TypeScript", "React"] },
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
    expect(matches.map(({ value }) => value.split("\n")[0])).toStrictEqual([
      "# Coding standards",
      ...expected.map((heading) => `# ${heading}`),
    ])
  },
)

test("a plain README does not activate source rules", async ({ standards }) => {
  await expect(standards("README.md", "Hello")).resolves.toStrictEqual([])
})

test("package guidance composes with a short reminder for useForm().formState", async ({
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
