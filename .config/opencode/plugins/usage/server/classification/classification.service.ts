import type { Prompt, Assignment } from "../../contracts/usage"
import { Labels, type Label, type Generation } from "./classification.schema"
import { Context, Effect, Layer } from "effect"
import type { Plugin } from "@opencode/plugin/effect"
import { Inference } from "./wandb.client"

export class ClassificationError extends Error {}
export class AuthenticationError extends ClassificationError {}

interface Batch {
  prompts: Prompt[]
  prior: Assignment[]
}
interface Run extends Batch {
  generate: (
    request: Generation,
  ) => Effect.Effect<readonly Label[], ClassificationError>
  save: (rows: Assignment[]) => Effect.Effect<void, unknown>
  cancelled?: () => boolean
}
interface Decode extends Batch {
  labels: readonly Label[]
  model: string
}

export class Classifier {
  static readonly PRIMARY = Labels.PRIMARY
  static readonly SECONDARY = Labels.SECONDARY
  private static request(
    { prompts, prior }: Batch,
    model: Generation["model"]["id"],
  ): Generation {
    const goals = [...new Set(prior.map((row) => row.task))]
    const history = prior.flatMap((row, index) => {
      if (!goals.includes(row.id) && index < prior.length - 3) return []
      return [
        {
          task: goals.indexOf(row.task) + 1,
          activity: row.activity,
          text: prompts[index]?.text.slice(0, 160) ?? "",
        },
      ]
    })
    const batch = prompts.slice(prior.length, prior.length + Labels.BATCH)
    return {
      model: { id: model },
      history,
      messages: batch.map(({ text }, i) => ({
        n: i + 1,
        text: text.slice(0, Labels.LIMIT),
      })),
    }
  }

  static decode({ prompts, prior, labels, model }: Decode): Assignment[] {
    const batch = prompts.slice(prior.length, prior.length + Labels.BATCH)
    if (labels.length !== batch.length)
      throw new ClassificationError(
        "W&B returned an incomplete set of prompt labels.",
      )
    const goals = [...new Set(prior.map((row) => row.task))]
    return batch.map(({ id }, i) => {
      const label = labels[i]
      if (label?.message !== i + 1)
        throw new ClassificationError("W&B returned labels out of order.")
      if (label.task === goals.length + 1) goals.push(id)
      const task = goals[label.task - 1]
      if (!task) throw new ClassificationError("W&B skipped a task number.")
      return { id, task, activity: label.activity, model }
    })
  }

  static run({ generate, prompts, save, cancelled, prior }: Run) {
    return Effect.gen(function* () {
      let completed = prior
      while (completed.length < prompts.length && !cancelled?.()) {
        const batch = { prompts, prior: completed }
        const attempt = (model: Generation["model"]["id"]) =>
          generate(Classifier.request(batch, model)).pipe(
            Effect.flatMap((labels) =>
              Effect.try({
                try: () => Classifier.decode({ ...batch, labels, model }),
                catch: (error) => error,
              }),
            ),
          )
        const rows = yield* attempt(Labels.PRIMARY).pipe(
          Effect.catch((error) => {
            if (error instanceof AuthenticationError || cancelled?.())
              return Effect.fail(error)
            return attempt(Labels.SECONDARY)
          }),
        )
        completed = [...completed, ...rows]
        yield* save(completed)
      }
    })
  }
}

export class ClassificationService extends Context.Service<
  ClassificationService,
  Run["generate"]
>()("usage/Classification") {
  static layer(provider: Plugin.Context["provider"]) {
    return Layer.succeed(this, (request) =>
      Inference.classify(provider, request).pipe(
        Effect.flatMap((result) => {
          if (result.status === "ok") return Effect.succeed(result.labels)
          if (result.status === "auth")
            return Effect.fail(new AuthenticationError(result.message))
          return Effect.fail(new ClassificationError(result.message))
        }),
      ),
    )
  }
}
