import { Effect } from "effect"
import type { SessionStatsModelUsage } from "@opencode/client"
import type { Input, Summary, TimelineData } from "../../contracts/usage"
import { ActivityRepository } from "../database/activity.repository"
import { SessionService } from "../sessions/session.service"
import { Activity } from "./activity"
import { History } from "./history"
import { Segments } from "./segments"
import { Usage } from "./usage"

export class AnalyticsService {
  private static summary(models: SessionStatsModelUsage[]): Summary {
    const rank = (group: "model" | "provider") =>
      Usage.rank(models, { group, metric: "tokens" }).map(
        ({ sources, ...row }) => {
          const other = group === "model" ? "provider" : "model"
          const breakdown = Usage.rank(sources, {
            group: other,
            metric: "tokens",
          }).map(({ name, sources: parts }) => ({
            name,
            ...Usage.totals(parts),
          }))
          return { ...row, breakdown }
        },
      )
    return {
      total: Usage.totals(models),
      models: rank("model"),
      providers: rank("provider"),
    }
  }
  static overview({ period, to }: Input<"overview">) {
    return Effect.gen(function* () {
      const client = yield* SessionService.pipe(Effect.flatten)
      const snapshot = yield* Effect.tryPromise((signal) => {
        const history = new History((query) =>
          client.experimental.session.stats(
            { ...query, tools: "none" },
            { signal },
          ),
        )
        return history.snapshot(period, to)
      })
      if (snapshot.status !== "ready")
        return yield* Effect.fail(new Error("No session stats"))
      const bars =
        snapshot.chart.status === "ready"
          ? snapshot.chart.bars.map(({ from, to, models }) => ({
              from,
              to,
              ...AnalyticsService.summary(models),
            }))
          : null
      return { ...AnalyticsService.summary(snapshot.models), bars }
    })
  }
  static activity({ days, gapMinutes, mode }: Input<"activity">) {
    return Effect.gen(function* () {
      const db = yield* ActivityRepository
      const sessions = yield* SessionService.list
      const records = yield* db.load
      const to = Date.now()
      const summary = Activity.summarize(
        records.flatMap((row) =>
          row.snapshot && sessions.has(row.id) ? [row.snapshot] : [],
        ),
        { to, from: days ? to - days * 86400000 : 0, gapMinutes, mode },
      )
      return {
        ...summary,
        bySession: summary.bySession.map(([id, value]): [string, number] => {
          const session = sessions.get(id)
          return [session?.title ?? id, value]
        }),
      }
    })
  }
  static timeline(id: string) {
    return Effect.gen(function* () {
      const db = yield* ActivityRepository
      const row = yield* db.read(id)
      const { prompts } = yield* SessionService.messages(id)
      const cached = row?.snapshot?.assignments ?? []
      const mismatch = cached.findIndex((item, i) => item.id !== prompts[i]?.id)
      const assignments = mismatch < 0 ? cached : cached.slice(0, mismatch)
      const decisions = row?.overrides ?? {}
      const details = Segments.analyze(prompts.slice(0, assignments.length), {
        assignments,
        decisions,
      })
      return {
        id,
        count: prompts.length,
        classified: assignments.length,
        models: [...new Set(assignments.map((item) => item.model))],
        decisions,
        ...details,
      } satisfies TimelineData
    })
  }
  static correct({ id, prompt, value }: Input<"correct">) {
    return Effect.gen(function* () {
      const db = yield* ActivityRepository
      yield* db.transaction(
        Effect.gen(function* () {
          const row = yield* db.find(id)
          const decisions = { ...row.overrides }
          if (value === "auto") delete decisions[prompt]
          else decisions[prompt] = value
          yield* db.correct(id, decisions)
        }),
      )
      return yield* AnalyticsService.timeline(id)
    })
  }
}
