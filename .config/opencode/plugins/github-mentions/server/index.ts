import * as NodeServices from "@effect/platform-node/NodeServices"
import { Plugin, Rpc } from "@opencode/plugin/effect"
import { Context, Effect, Layer } from "effect"
import { Failure, Request, Snapshot } from "../contracts/github"
import { GitHub } from "./github.client"
import { Mentions } from "./mentions.service"

const id = "opencode-github-mentions"
const messages = {
  authentication: "Sign in with gh auth login.",
  command: "Check the repository remote, network and gh auth status.",
  process: "Check that gh is installed and available to OpenCode.",
  timeout: "GitHub took longer than 15 seconds. Try again.",
  response: "GitHub returned an unexpected response. Check repository access.",
} satisfies Record<Failure, string>

const api = Rpc.define({
  id,
  methods: {
    list: {
      input: Request,
      output: Snapshot,
      errors: { "github.lookup": Failure },
    },
  },
  events: {},
})

export default Plugin.define({
  id,
  effect: (ctx) =>
    Effect.gen(function* () {
      const services = yield* Layer.build(
        Mentions.layer(ctx.storage).pipe(
          Layer.provide(GitHub.layer(ctx.location.directory)),
          Layer.provide(NodeServices.layer),
        ),
      )
      const mentions = Context.get(services, Mentions)
      yield* ctx.rpc
        .register(api, {
          list: (request, { error }) =>
            mentions
              .list(request)
              .pipe(
                Effect.mapError(({ reason }) =>
                  error("github.lookup", messages[reason], reason),
                ),
              ),
        })
        .pipe(Effect.orDie)
    }),
})
