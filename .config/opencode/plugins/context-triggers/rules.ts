import { realpath } from "node:fs/promises"
import { isAbsolute, join, relative, resolve, sep } from "node:path"
import * as Bun from "bun"
import { Effect, Option, Schema } from "effect"
import { type Condition, FileConditions } from "./conditions"
import { type Instruction, SkillReferences } from "./references"

interface Workspace {
  directory: string
  project: string
  globalRules: string
}

interface Rule {
  patterns: Bun.Glob[]
  include: readonly string[]
  instruction?: Instruction
  when?: Condition
}

type Source = "global" | "project"
export type FileChange = typeof ContextRules.FILE_CHANGE.Type

export class ContextRules {
  private static readonly READ = Schema.Struct({ path: Schema.NonEmptyString })
  static readonly FILE_CHANGE = Schema.Struct({
    file: Schema.NonEmptyString,
    status: Schema.Literals(["added", "modified", "deleted"]),
    patch: Schema.optionalKey(Schema.String),
    more: Schema.optionalKey(Schema.Boolean),
  })
  private static readonly PATCH = Schema.Struct({
    files: Schema.Array(this.FILE_CHANGE),
  })
  private static readonly HEADER = Schema.Struct({
    paths: Schema.NonEmptyArray(
      Schema.NonEmptyString.check(
        Schema.isTrimmed(),
        Schema.isPattern(/^[^!/]/),
      ),
    ),
    include: Schema.optionalKey(Schema.NonEmptyArray(SkillReferences.PATH)),
    when: Schema.optionalKey(FileConditions.WHEN),
  })
  private static readonly TRUST = Schema.fromJsonString(
    Schema.Array(Schema.NonEmptyString),
  )
  private static readonly MISSING = Schema.is(
    Schema.Struct({ code: Schema.Literal("ENOENT") }),
  )

  private constructor(
    private readonly workspace: Workspace,
    private readonly rules: Rule[],
    private readonly references: ReadonlyMap<string, Instruction>,
  ) {}

  static load(workspace: Workspace): Effect.Effect<ContextRules> {
    const local = join(workspace.project, ".opencode", "rules")
    return Effect.all([
      this.discover(workspace.globalRules, "global"),
      Effect.flatMap(this.isTrusted(workspace), (trusted) =>
        trusted ? this.discover(local, "project") : Effect.succeed([]),
      ),
    ]).pipe(
      Effect.flatMap(([global, project]) => {
        const rules = [...global, ...project]
        const names = new Set(rules.flatMap((rule) => rule.include))
        return SkillReferences.load(workspace.globalRules, names).pipe(
          Effect.map(
            (references) => new ContextRules(workspace, rules, references),
          ),
        )
      }),
    )
  }

  private static isTrusted({
    globalRules,
    project,
  }: Workspace): Effect.Effect<boolean> {
    const file = Bun.file(join(globalRules, "private", "trusted-projects.json"))
    return Effect.tryPromise(() => file.text()).pipe(
      Effect.catchIf(
        (error) => this.MISSING(error.cause),
        () => Effect.succeed("[]"),
      ),
      Effect.flatMap(Schema.decodeUnknownEffect(this.TRUST)),
      Effect.map((projects) => projects.includes(project)),
      Effect.catch(() =>
        Effect.logWarning("context_triggers.invalid_trust_list").pipe(
          Effect.as(false),
        ),
      ),
    )
  }

  private static discover(
    directory: string,
    source: Source,
  ): Effect.Effect<Rule[]> {
    const load = (root: string, name: string) =>
      this.readRule(
        join(root, name),
        `context-triggers.${source}.${Bun.hash(name).toString(16)}`,
      )
    return Effect.gen(function* () {
      const root = yield* Effect.tryPromise(() => realpath(directory))
      if (source === "project" && root !== directory) return []
      const names = yield* Effect.tryPromise(() =>
        Array.fromAsync(
          new Bun.Glob("**/*.md").scan({ cwd: root, followSymlinks: false }),
        ),
      )
      const rules = yield* Effect.forEach(names.toSorted(), (name) =>
        load(root, name),
      )
      return rules.flat()
    }).pipe(
      Effect.catch((error) =>
        this.MISSING(error.cause)
          ? Effect.succeed([])
          : Effect.logWarning("context_triggers.scan_failed", { source }).pipe(
              Effect.as([]),
            ),
      ),
    )
  }

  private static readRule(path: string, key: string): Effect.Effect<Rule[]> {
    const decode = Schema.decodeUnknownEffect(this.HEADER, {
      onExcessProperty: "error",
    })
    return Effect.gen(function* () {
      const file = Bun.file(path)
      const text = yield* Effect.tryPromise(() => file.text())
      const match =
        /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(
          text,
        )
      const header = match?.[1]
      const value = match?.[2]?.trim()
      if (!header) return yield* Effect.fail("missing_frontmatter")
      const metadata = yield* Effect.try(() => Bun.YAML.parse(header))
      const { paths, include = [], when } = yield* decode(metadata)
      if (!value && !include.length) return yield* Effect.fail("empty_rule")
      const patterns = yield* Effect.try(() =>
        paths.map((pattern) => new Bun.Glob(pattern)),
      )
      return [
        {
          patterns,
          include,
          when,
          instruction: value ? { key, value } : undefined,
        },
      ]
    }).pipe(
      Effect.catch(() =>
        Effect.logWarning("context_triggers.invalid_rule", { key }).pipe(
          Effect.as([]),
        ),
      ),
    )
  }

  pending(active: ReadonlyMap<string, Schema.Json>): ContextRules {
    if (!active.size) return this
    const needed = (entry: Instruction | undefined) =>
      entry && active.get(entry.key) !== entry.value
    const rules = this.rules.filter(
      (rule) =>
        needed(rule.instruction) ||
        rule.include.some((name) => needed(this.references.get(name))),
    )
    return new ContextRules(this.workspace, rules, this.references)
  }

  private compose(rules: Rule[]): Instruction[] {
    const instructions = new Set<Instruction>()
    for (const rule of rules) {
      for (const name of rule.include) {
        const reference = this.references.get(name)
        if (reference) instructions.add(reference)
      }
      if (rule.instruction) instructions.add(rule.instruction)
    }
    return [...instructions]
  }

  forPatch(metadata: unknown): Effect.Effect<Instruction[]> {
    const patch = Schema.decodeUnknownOption(ContextRules.PATCH)(metadata)
    if (!this.rules.length || Option.isNone(patch)) return Effect.succeed([])
    const files = new Map(
      patch.value.files
        .filter(({ status }) => status !== "deleted")
        .map((change) => [change.file, change]),
    )
    return Effect.forEach(files.values(), (change) =>
      this.forFile(change.file, change),
    ).pipe(Effect.map((groups) => [...new Set(groups.flat())]))
  }

  forRead(input: unknown): Effect.Effect<Instruction[]> {
    const read = Schema.decodeUnknownOption(ContextRules.READ)(input)
    if (!this.rules.length || Option.isNone(read)) return Effect.succeed([])
    return this.forFile(read.value.path, null)
  }

  private forFile(
    file: string,
    change: FileChange | null,
  ): Effect.Effect<Instruction[]> {
    const path = resolve(this.workspace.directory, file)
    return Effect.gen({ self: this }, function* () {
      const target = yield* Effect.tryPromise(() => realpath(path))
      const name = relative(this.workspace.project, target)
      if (name === ".." || name.startsWith(`..${sep}`) || isAbsolute(name))
        return []
      const matches = this.rules.filter(({ patterns }) =>
        patterns.some((pattern) => pattern.match(name)),
      )
      if (!matches.length) return []
      const stat = yield* Effect.tryPromise(() => Bun.file(target).stat())
      if (!stat.isFile()) return []
      const conditions = yield* FileConditions.create({
        project: this.workspace.project,
        target,
        size: stat.size,
        change,
        signals: matches.flatMap(({ when }) =>
          when && typeof when === "object" && "syntax" in when
            ? when.syntax
            : [],
        ),
      })
      return yield* Effect.filter(matches, (rule) =>
        conditions.matches(rule.when),
      )
    }).pipe(
      Effect.map((rules) => this.compose(rules)),
      Effect.catch((error) =>
        ContextRules.MISSING(error.cause)
          ? Effect.succeed([])
          : Effect.logWarning("context_triggers.target_unavailable").pipe(
              Effect.as([]),
            ),
      ),
    )
  }
}
