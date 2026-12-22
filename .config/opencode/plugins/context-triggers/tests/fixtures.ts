import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import * as Bun from "bun"
import { Effect } from "effect"
import { test as base } from "vitest"
import { ContextRules } from "#rules"

const withWorkspace = base.extend(
  "workspace",
  async ({ task }, { onCleanup }) => {
    const root = await mkdtemp(
      join(await realpath(tmpdir()), `context-triggers-${task.id}-`),
    )
    onCleanup(() => rm(root, { recursive: true, force: true }))
    const project = join(root, "checkout")
    const directory = join(project, "web")
    const globalRules = join(root, "config", "rules")
    const skills = join(root, "config", "skills")
    const projectRules = join(project, ".opencode", "rules")
    const trust = join(globalRules, "private", "trusted-projects.json")
    const target = join(directory, "page.test.tsx")
    await Bun.write(target, "export {}")
    return {
      project,
      directory,
      globalRules,
      projectRules,
      trust,
      target,
      skills,
    }
  },
)

const withReminder = withWorkspace.extend("reminder", async ({ workspace }) => {
  await Bun.write(
    join(workspace.globalRules, "regex.md"),
    Bun.file(join(import.meta.dirname, "../../../rules/regex.md")),
  )
  return Effect.runPromise(ContextRules.load(workspace))
})

const withStandards = withReminder.extend(
  "shippedRules",
  async ({ workspace }) => {
    const config = join(import.meta.dirname, "../../..")
    for (const pattern of [
      "rules/**/*.md",
      "skills/coding-standards/**/*.md",
    ]) {
      for await (const name of new Bun.Glob(pattern).scan({ cwd: config })) {
        if (name.startsWith("rules/private/")) continue
        await Bun.write(
          join(workspace.globalRules, "..", name),
          Bun.file(join(config, name)),
        )
      }
    }
    return Effect.runPromise(ContextRules.load(workspace))
  },
)

export const test = withStandards.extend(
  "standards",
  ({ workspace, shippedRules }) => {
    return async (path: string, source: string) => {
      const target = join(workspace.project, path)
      await Bun.write(target, source)
      return Effect.runPromise(shippedRules.forRead({ path: target }))
    }
  },
)
