import * as Bun from "bun"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test as base } from "vitest"

export const test = base.extend(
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
