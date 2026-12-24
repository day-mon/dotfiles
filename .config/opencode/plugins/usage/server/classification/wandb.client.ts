import { type Plugin, Provider } from "@opencode/plugin/effect"
import { Effect, Schema } from "effect"
import { Labels, type Generation } from "./classification.schema"
import { classificationPrompt } from "./prompt"

export class Inference {
  private static readonly ENDPOINT = "https://api.inference.wandb.ai/v1"
  private static readonly RESPONSE = Schema.fromJsonString(
    Schema.Struct({
      choices: Schema.Array(
        Schema.Struct({
          finish_reason: Schema.String,
          message: Schema.Struct({ content: Schema.NullOr(Schema.String) }),
        }),
      ),
    }),
  )

  static body(input: Generation) {
    const contract = Labels.contract(input.messages.length)
    return {
      model: input.model.id,
      temperature: 0,
      response_format: contract.format,
      messages: [{ role: "user", content: classificationPrompt(input) }],
    }
  }
  static classify(provider: Plugin.Context["provider"], input: Generation) {
    const auth = {
      status: "auth",
      message: "Check the local W&B credential and endpoint.",
    } as const
    return Effect.gen(function* () {
      const { data } = yield* provider
        .get({ providerID: Provider.ID.make("wandb") })
        .pipe(Effect.mapError(() => auth))
      const key = data.settings?.apiKey
      if (
        data.activation === "disabled" ||
        data.settings?.baseURL !== Inference.ENDPOINT ||
        typeof key !== "string" ||
        !key
      )
        return auth
      return yield* Inference.send(input, key)
    }).pipe(Effect.catch((error) => Effect.succeed(error)))
  }
  private static send(input: Generation, key: string) {
    return Effect.gen(function* () {
      const response = yield* Effect.tryPromise({
        try: (signal) =>
          fetch(`${Inference.ENDPOINT}/chat/completions`, {
            signal,
            redirect: "error",
            method: "POST",
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(Inference.body(input)),
          }),
        catch: () =>
          ({ status: "error", message: "Could not reach W&B." }) as const,
      })
      if (!response.ok)
        return {
          status:
            response.status === 401 || response.status === 403
              ? "auth"
              : "error",
          message: `W&B returned HTTP ${response.status}.`,
        } as const
      const text = yield* Effect.tryPromise(() => response.text()).pipe(
        Effect.mapError(
          () =>
            ({
              status: "error",
              message: "Could not read W&B response.",
            }) as const,
        ),
      )
      return yield* Inference.decode(text, input.messages.length)
    })
  }
  private static decode(text: string, count: number) {
    return Effect.gen(function* () {
      const result = yield* Schema.decodeUnknownEffect(Inference.RESPONSE)(text)
      const choice = result.choices[0]
      if (choice?.finish_reason !== "stop")
        return {
          status: "error",
          message: `W&B stopped without a complete answer (${choice?.finish_reason ?? "empty"}).`,
        } as const
      const contract = Labels.contract(count)
      const { labels } = yield* contract.decode(choice.message.content)
      return { status: "ok", labels } as const
    }).pipe(
      Effect.mapError(
        () =>
          ({
            status: "error",
            message: "W&B returned invalid structured labels.",
          }) as const,
      ),
    )
  }
}
