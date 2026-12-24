import { type Plugin, Rpc } from "@opencode/plugin/effect"
import { Effect } from "effect"
import { methods } from "../contracts/usage"
import { AnalyticsService } from "./analytics/analytics.service"
import { ActivityRepository } from "./database/activity.repository"
import { IndexingService } from "./sessions/indexing.service"
import type { SessionService } from "./sessions/session.service"

const api = Rpc.define({ id: "opencode-usage", methods, events: {} })
export class UsageRpc {
  static register(ctx: Plugin.Context) {
    return Effect.gen(function* () {
      const db = yield* ActivityRepository
      const jobs = yield* IndexingService.make
      const services = yield* Effect.context<
        ActivityRepository | SessionService
      >()
      const run = <A>(
        effect: Effect.Effect<A, unknown, SessionService | ActivityRepository>,
      ) => effect.pipe(Effect.provide(services), Effect.orDie)
      yield* ctx.rpc.register(api, {
        status: () => run(db.status),
        overview: (input) => run(AnalyticsService.overview(input)),
        activity: (input) => run(AnalyticsService.activity(input)),
        index: (input) => run(jobs.index(input)),
        progress: () => Effect.succeed(jobs.history()),
        session: (input) => run(jobs.session(input)),
        timeline: ({ id }) => {
          const job = jobs.progress(id)
          if (job.running) return Effect.succeed({ job, data: null })
          return run(AnalyticsService.timeline(id)).pipe(
            Effect.map((data) => ({ job, data })),
          )
        },
        correct: (input) => run(AnalyticsService.correct(input)),
      })
    })
  }
}
