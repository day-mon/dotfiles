import { Cause, Effect, Semaphore } from "effect"
import type {
  Input,
  Output,
  SessionRecord,
  Prompt,
  Assignment,
} from "../../contracts/usage"
import {
  AuthenticationError,
  ClassificationError,
  ClassificationService,
  Classifier,
} from "../classification/classification.service"
import { ActivityRepository } from "../database/activity.repository"
import { SessionService } from "./session.service"

interface Work {
  id: string
  updated: number
  cancelled: () => boolean
  seed?: Input<"session">
}
interface Job {
  running: boolean
  progress: string
  error: string
}
export class IndexingService {
  private static prefix(
    assignments: readonly Assignment[],
    prompts: Prompt[],
  ): Assignment[] {
    const mismatch = assignments.findIndex(
      (label, i) => prompts[i]?.id !== label.id,
    )
    return assignments.slice(0, mismatch < 0 ? assignments.length : mismatch)
  }
  private static current(
    record: SessionRecord | null | undefined,
    work: Work,
  ): boolean {
    if (!work.updated || record?.updated !== work.updated) return false
    return work.cancelled() || record.assignments.length === record.turns.length
  }
  private static idle(): Job {
    return { running: false, progress: "", error: "" }
  }
  static readonly make = Effect.gen(function* () {
    const db = yield* ActivityRepository
    const generate = yield* ClassificationService
    const scope = yield* Effect.scope
    const lock = yield* Semaphore.make(1)
    const jobs = new Map<string, Job>()
    const history = IndexingService.idle()
    let allowHistory = false

    const collect = (work: Work) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          const { id, updated, seed, cancelled } = work
          const row = yield* db.read(id)
          const cached = row?.snapshot
          if (IndexingService.current(cached, work)) return
          const { prompts, turns } = yield* SessionService.messages(id)
          const assignments = cached?.assignments ?? seed?.legacy ?? []
          const prior = IndexingService.prefix(assignments, prompts)
          const record = { id, updated, turns, assignments: prior }
          yield* db.index(record, seed?.decisions)
          yield* Classifier.run({
            prompts,
            prior,
            generate,
            cancelled,
            save: (labels) => db.save({ ...record, assignments: labels }),
          })
        }),
      )

    const scan = Effect.gen(function* () {
      const sessions = yield* SessionService.list
      let count = 0
      let failures = 0
      for (const { id, time } of sessions.values()) {
        history.progress = `Indexing ${++count} of ${sessions.size} sessions`
        yield* collect({
          id,
          updated: time.updated,
          cancelled: () => !allowHistory,
        }).pipe(
          Effect.catch((error) => {
            if (error instanceof AuthenticationError) return Effect.fail(error)
            history.error = `${++failures} sessions incomplete. Refresh to retry.`
            return Effect.void
          }),
        )
      }
    })
    const launch = (
      job: Job,
      work: Effect.Effect<void, unknown, SessionService>,
    ) =>
      Effect.gen(function* () {
        job.running = true
        job.error = ""
        yield* work.pipe(
          Effect.catchCause((cause) =>
            Effect.sync(() => {
              const error = Cause.squash(cause)
              job.error =
                error instanceof ClassificationError
                  ? error.message
                  : "Could not index local sessions. Refresh to retry."
            }),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              job.running = false
              job.progress = ""
            }),
          ),
          Effect.forkIn(scope),
        )
        return { ...job }
      })
    const index = ({ classify }: Input<"index">) => {
      allowHistory = classify
      if (history.running) return Effect.succeed({ ...history })
      return launch(history, scan)
    }
    const session = (seed: Input<"session">) => {
      const job = IndexingService.idle()
      jobs.set(seed.id, job)
      const cancelled = () => !seed.classify || jobs.get(seed.id) !== job
      return launch(job, collect({ id: seed.id, updated: 0, seed, cancelled }))
    }
    const progress = (id: string): Output<"progress"> => ({
      ...(jobs.get(id) ?? IndexingService.idle()),
    })
    return { index, session, progress, history: () => ({ ...history }) }
  })
}
