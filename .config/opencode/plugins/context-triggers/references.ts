import * as Bun from "bun"
import { realpath } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"

export interface Instruction {
  key: string
  value: string
}

export class SkillReferences {
  static readonly PATH = Schema.String.check(
    Schema.isPattern(
      /^[\w-]+\/(?:SKILL|references\/(?:[\w-]+\/)*[\w-][\w.-]*)\.md$/,
    ),
  )

  static load(
    globalRules: string,
    names: Set<string>,
  ): Effect.Effect<Map<string, Instruction>> {
    if (!names.size) return Effect.succeed(new Map())
    const skills = join(globalRules, "..", "skills")
    return Effect.tryPromise(() => realpath(skills)).pipe(
      Effect.flatMap((root) =>
        Effect.forEach(names, (name) => this.read(root, name)),
      ),
      Effect.map((entries) => new Map(entries.flat())),
      Effect.catch(() =>
        Effect.logWarning("context_triggers.skills_unavailable").pipe(
          Effect.as(new Map()),
        ),
      ),
    )
  }

  private static read(
    root: string,
    name: string,
  ): Effect.Effect<Array<readonly [string, Instruction]>> {
    const path = join(root, name)
    return Effect.gen(function* () {
      const resolved = yield* Effect.tryPromise(() => realpath(path))
      if (resolved !== path) return yield* Effect.fail("linked_reference")
      const file = Bun.file(resolved)
      const stat = yield* Effect.tryPromise(() => file.stat())
      if (!stat.isFile()) return yield* Effect.fail("not_a_file")
      const markdown = yield* Effect.tryPromise(() => file.text())
      const value = markdown
        .replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "")
        .trim()
      if (!value) return yield* Effect.fail("empty_reference")
      const key = `context-triggers.include.${Bun.hash(name).toString(16)}`
      return [[name, { key, value }] as const]
    }).pipe(
      Effect.catch(() =>
        Effect.logWarning("context_triggers.reference_unavailable", {
          name,
        }).pipe(Effect.as([])),
      ),
    )
  }
}
