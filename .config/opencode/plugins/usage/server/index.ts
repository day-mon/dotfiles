import { Plugin } from "@opencode/plugin/effect"
import { Effect, Layer } from "effect"
import { database } from "./database/database"
import { ClassificationService } from "./classification/classification.service"
import { SessionService } from "./sessions/session.service"
import { UsageRpc } from "./rpc"

export default Plugin.define({
  id: "opencode-usage",
  effect: (ctx) =>
    Effect.gen(function* () {
      const services = Layer.mergeAll(
        database,
        ClassificationService.layer(ctx.provider),
        SessionService.layer,
      )
      const context = yield* Layer.build(services)
      yield* UsageRpc.register(ctx).pipe(Effect.provide(context))
    }).pipe(Effect.orDie),
})
