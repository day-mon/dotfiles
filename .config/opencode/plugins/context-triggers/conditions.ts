import { realpath } from "node:fs/promises"
import { dirname, join } from "node:path"
import * as Bun from "bun"
import { Effect, Schema } from "effect"
import { type ScanFile, type Signal, SyntaxMatcher } from "./syntax"

interface PackageInfo {
  directory: string
  dependencies: Record<string, string>
}

export type Condition = typeof FileConditions.WHEN.Type

export class FileConditions {
  static readonly WHEN = Schema.Union([
    Schema.Struct({ imports: Schema.NonEmptyString }),
    Schema.Struct({ dependency: Schema.NonEmptyString }),
    Schema.Struct({ syntax: Schema.NonEmptyArray(SyntaxMatcher.SIGNAL) }),
    Schema.Literals(["shadcn", "next-cache-components"]),
  ])
  private static readonly DEPENDENCIES = Schema.optionalKey(
    Schema.Record(Schema.String, Schema.String),
  )
  private static readonly MANIFEST = Schema.Struct({
    dependencies: this.DEPENDENCIES,
    devDependencies: this.DEPENDENCIES,
    optionalDependencies: this.DEPENDENCIES,
    peerDependencies: this.DEPENDENCIES,
  })
  private static readonly VERSION = Schema.Struct({
    version: Schema.NonEmptyString,
  })
  private static readonly CACHE_COMPONENTS_RANGE = ">=16.3.0"

  private constructor(
    private readonly imports: Effect.Effect<Set<string>>,
    private readonly manifest: Effect.Effect<PackageInfo | null>,
    private readonly syntax: Effect.Effect<ReadonlySet<Signal>>,
  ) {}

  static create(file: ScanFile): Effect.Effect<FileConditions> {
    const { project, target } = file
    return Effect.all([
      Effect.cached(this.scanImports(target)),
      Effect.cached(this.nearestPackage(project, target)),
      Effect.cached(new SyntaxMatcher(file).scan()),
    ]).pipe(
      Effect.map(
        ([imports, manifest, syntax]) =>
          new FileConditions(imports, manifest, syntax),
      ),
    )
  }

  matches(when: Condition | undefined): Effect.Effect<boolean> {
    if (!when) return Effect.succeed(true)
    if (when === "shadcn") {
      return Effect.flatMap(this.manifest, (pkg) =>
        pkg
          ? Effect.tryPromise(() =>
              FileConditions.isLocalFile(
                join(pkg.directory, "components.json"),
              ),
            )
          : Effect.succeed(false),
      ).pipe(Effect.orElseSucceed(() => false))
    }
    if (when === "next-cache-components") {
      return Effect.flatMap(this.manifest, (pkg) =>
        pkg ? FileConditions.hasNextCache(pkg) : Effect.succeed(false),
      )
    }
    if ("syntax" in when)
      return Effect.map(this.syntax, (found) =>
        when.syntax.some((rule) => found.has(rule)),
      )
    if ("imports" in when)
      return Effect.map(this.imports, (paths) => paths.has(when.imports))
    return Effect.map(
      this.manifest,
      (pkg) => pkg !== null && Object.hasOwn(pkg.dependencies, when.dependency),
    )
  }

  private static scanImports(target: string): Effect.Effect<Set<string>> {
    return Effect.tryPromise(async () => {
      const language = SyntaxMatcher.languageOf(target)
      if (language !== "typescript" && language !== "javascript")
        return new Set<string>()
      const code = await Bun.file(target).text()
      const typescript = target.endsWith(".tsx") ? "tsx" : "ts"
      const loader = language === "javascript" ? "jsx" : typescript
      const scanner = new Bun.Transpiler({ loader })
      return new Set(scanner.scanImports(code).map(({ path }) => path))
    }).pipe(Effect.orElseSucceed(() => new Set<string>()))
  }

  private static async isLocalFile(path: string): Promise<boolean> {
    const file = Bun.file(path)
    return (
      (await file.exists()) &&
      (await realpath(path)) === path &&
      (await file.stat()).isFile()
    )
  }

  private static nearestPackage(
    project: string,
    target: string,
  ): Effect.Effect<PackageInfo | null> {
    return Effect.tryPromise(async () => {
      let directory = dirname(target)
      while (directory !== project && dirname(directory) !== directory) {
        if (await Bun.file(join(directory, "package.json")).exists()) break
        directory = dirname(directory)
      }
      const path = join(directory, "package.json")
      if (!(await this.isLocalFile(path)))
        return { directory, dependencies: {} }
      const manifest = Schema.decodeUnknownSync(this.MANIFEST)(
        await Bun.file(path).json(),
      )
      const dependencies = {
        ...manifest.peerDependencies,
        ...manifest.optionalDependencies,
        ...manifest.devDependencies,
        ...manifest.dependencies,
      }
      return { directory, dependencies }
    }).pipe(Effect.orElseSucceed(() => null))
  }

  private static hasNextCache({
    directory,
    dependencies,
  }: PackageInfo): Effect.Effect<boolean> {
    const declared = dependencies.next
    if (!declared) return Effect.succeed(false)
    return Effect.tryPromise(async () => {
      const installed = join(directory, "node_modules/next/package.json")
      const version = (await this.isLocalFile(installed))
        ? Schema.decodeUnknownSync(this.VERSION)(
            await Bun.file(installed).json(),
          ).version
        : declared.replace(/^(?:\^|~|>=)\s*/, "")
      if (!Bun.semver.satisfies(version, this.CACHE_COMPONENTS_RANGE))
        return false
      for (const file of [
        "next.config.js",
        "next.config.mjs",
        "next.config.ts",
      ]) {
        const path = join(directory, file)
        if (!(await this.isLocalFile(path))) continue
        const source = await Bun.file(path).text()
        const code = source.replace(
          /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
          " ",
        )
        return /[{,]\s*cacheComponents\s*:\s*true\s*[,}]/.test(code)
      }
      return false
    }).pipe(Effect.orElseSucceed(() => false))
  }
}
