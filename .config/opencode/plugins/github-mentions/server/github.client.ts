import { Context, Effect, Layer, Schema, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Failure, Items, type Kind } from "../contracts/github"

// oxlint-disable-next-line day-mon-result/no-error-subclass -- Effect's TaggedError is the native tagged failure for this runtime.
export class GitHubError extends Schema.TaggedError<GitHubError>()(
  "GitHubError",
  {
    reason: Failure,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

const Identity = Schema.Struct({
  data: Schema.Struct({
    viewer: Schema.Struct({ id: Schema.String }),
    scope: Schema.Struct({ id: Schema.String, url: Schema.String }),
  }),
})

export interface Query {
  readonly url: string
  readonly kind: Kind
  readonly term: string
}

export class GitHub extends Context.Service<
  GitHub,
  {
    readonly identity: (
      kind: Kind,
    ) => Effect.Effect<(typeof Identity.Type)["data"], GitHubError>
    readonly list: (query: Query) => Effect.Effect<Items, GitHubError>
  }
>()("github-mentions/GitHub") {
  private static readonly FIELDS = "number,title,url,author,state"
  private static readonly SEARCH_LIMIT = "10"
  private static readonly LIST_LIMIT = "100"

  static layer(directory: string) {
    const fields = this.FIELDS
    const searchLimit = this.SEARCH_LIMIT
    const listLimit = this.LIST_LIMIT
    const decodeError = Effect.mapError(this.decodeError)
    return Layer.effect(
      this,
      Effect.gen({ self: this }, function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
        const run = Effect.fn("GitHub.run")(
          function* (args: string[]) {
            const child = yield* spawner.spawn(
              ChildProcess.make("gh", args, {
                cwd: directory,
                env: { GH_PROMPT_DISABLED: "1", GH_REPO: "" },
                extendEnv: true,
                stdin: "ignore",
                stderr: "ignore",
                forceKillAfter: "1 second",
              }),
            )
            const output = yield* child.stdout.pipe(
              Stream.decodeText(),
              Stream.mkString,
            )
            const code = yield* child.exitCode
            if (code !== 0)
              return yield* new GitHubError({
                reason: code === 4 ? "authentication" : "command",
              })
            return output
          },
          Effect.scoped,
          Effect.timeout("15 seconds"),
          Effect.catchTags({
            PlatformError: (cause) =>
              Effect.fail(new GitHubError({ reason: "process", cause })),
            TimeoutError: (cause) =>
              Effect.fail(new GitHubError({ reason: "timeout", cause })),
          }),
        )

        const identity = (kind: Kind) =>
          run(
            kind === "issue"
              ? [
                  "api",
                  "graphql",
                  "-F",
                  "owner={owner}",
                  "-F",
                  "name={repo}",
                  "-f",
                  "query=query($owner:String!,$name:String!){viewer{id} scope:repository(owner:$owner,name:$name){id url}}",
                ]
              : [
                  "api",
                  "graphql",
                  "-f",
                  "query=query{viewer{id} scope:viewer{id url}}",
                ],
          ).pipe(
            Effect.flatMap(
              Schema.decodeUnknownEffect(Schema.fromJsonString(Identity)),
            ),
            Effect.map(({ data }) => data),
            decodeError,
          )

        const list = Effect.fn("GitHub.list")(function* ({
          kind,
          term,
          url,
        }: Query) {
          const literal = `"${term.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`
          const limit = term ? searchLimit : listLimit
          const raw = yield* run(
            kind === "issue"
              ? [
                  "issue",
                  "list",
                  "--repo",
                  url,
                  "--state",
                  "open",
                  "--json",
                  fields,
                  "--limit",
                  limit,
                  ...(term ? ["--search", `${literal} in:title`] : []),
                ]
              : [
                  "search",
                  "prs",
                  "--sort",
                  "updated",
                  "--limit",
                  limit,
                  ...(kind === "pr"
                    ? ["--author", "@me"]
                    : ["--review-requested", "@me", "--state", "open"]),
                  "--json",
                  `${fields},isDraft,repository`,
                  "--jq",
                  "map(.state |= ascii_upcase)",
                  ...(term ? ["--match", "title", "--", literal] : []),
                ],
          )
          return yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(Items),
          )(raw)
        }, decodeError)
        return this.of({ identity, list })
      }),
    )
  }

  private static decodeError(
    this: void,
    cause: Schema.SchemaError | GitHubError,
  ): GitHubError {
    return cause instanceof GitHubError
      ? cause
      : new GitHubError({ reason: "response", cause })
  }
}
