import * as Bun from "bun"
import { realpath } from "node:fs/promises"
import { isAbsolute, join, relative, resolve, sep } from "node:path"
import { Effect, Option, Schema } from "effect"

interface Workspace {
  directory: string
  project: string
  globalRules: string
}

interface Instruction {
  key: string
  value: string
}

interface Rule {
  patterns: Bun.Glob[]
  instruction: Instruction
}

type Source = "global" | "project"

export class ContextRules {
  private static readonly READ = Schema.Struct({ path: Schema.NonEmptyString })
  private static readonly HEADER = Schema.Struct({
    paths: Schema.NonEmptyArray(
      Schema.NonEmptyString.check(
        Schema.isTrimmed(),
        Schema.isPattern(/^[^!/]/),
      ),
    ),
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
  ) {}

  static load(workspace: Workspace): Effect.Effect<ContextRules> {
    const local = join(workspace.project, ".opencode", "rules")
    return Effect.all([
      this.discover(workspace.globalRules, "global"),
      Effect.flatMap(this.isTrusted(workspace), (trusted) =>
        trusted ? this.discover(local, "project") : Effect.succeed([]),
      ),
    ]).pipe(
      Effect.map(
        ([global, project]) =>
          new ContextRules(workspace, [...global, ...project]),
      ),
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
    const decode = Schema.decodeUnknownEffect(this.HEADER)
    return Effect.gen(function* () {
      const file = Bun.file(path)
      const text = yield* Effect.tryPromise(() => file.text())
      const match =
        /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]*)$/.exec(text)
      const header = match?.[1]
      const value = match?.[2]?.trim()
      if (!header || !value)
        return yield* Effect.fail("missing_frontmatter_or_body")
      const metadata = yield* Effect.try(() => Bun.YAML.parse(header))
      const { paths } = yield* decode(metadata)
      const patterns = yield* Effect.try(() =>
        paths.map((pattern) => new Bun.Glob(pattern)),
      )
      return [{ patterns, instruction: { key, value } }]
    }).pipe(
      Effect.catch(() =>
        Effect.logWarning("context_triggers.invalid_rule", { key }).pipe(
          Effect.as([]),
        ),
      ),
    )
  }

  forRead(input: unknown): Effect.Effect<Instruction[]> {
    const read = Schema.decodeUnknownOption(ContextRules.READ)(input)
    if (!this.rules.length || Option.isNone(read)) return Effect.succeed([])
    const path = resolve(this.workspace.directory, read.value.path)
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
      return stat.isFile() ? matches.map(({ instruction }) => instruction) : []
    }).pipe(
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
