import { Effect, Schema } from "effect"
import { expect, test } from "vitest"
import { Inference } from "../server/classification/wandb.client"
import { Labels } from "../server/classification/classification.schema"

test.for([Labels.PRIMARY, Labels.SECONDARY] as const)(
  "%s requests a strict schema for the actual batch size",
  (model) => {
    const request = Inference.body({
      model: { id: model },
      history: [],
      messages: [{ n: 1, text: "Design a chart" }],
    })
    expect(request.response_format).toMatchObject({
      type: "json_schema",
      json_schema: {
        strict: true,
        schema: {
          additionalProperties: false,
          properties: {
            labels: {
              minItems: 1,
              maxItems: 1,
              items: {
                additionalProperties: false,
                required: ["message", "task", "activity"],
              },
            },
          },
        },
      },
    })
  },
)

test.for([
  {
    name: "unknown activity",
    label: { message: 1, task: 1, activity: "Invented" },
  },
  { name: "invalid task", label: { message: 1, task: 0, activity: "Design" } },
  {
    name: "extra field",
    label: { message: 1, task: 1, activity: "Design", extra: true },
  },
])("rejects $name", async ({ label }) => {
  const contract = Labels.contract(1)
  await expect(
    Effect.runPromise(contract.decode(JSON.stringify({ labels: [label] }))),
  ).rejects.toBeInstanceOf(Schema.SchemaError)
})

test("accepts Refactoring as a distinct activity", async () => {
  const contract = Labels.contract(1)
  const result = { labels: [{ message: 1, task: 1, activity: "Refactoring" }] }
  await expect(
    Effect.runPromise(contract.decode(JSON.stringify(result))),
  ).resolves.toStrictEqual(result)
})

test("valid labels must cover the entire batch", async () => {
  const label = { message: 1, task: 1, activity: "Design" }
  const payload = JSON.stringify({ labels: [label] })
  const single = Labels.contract(1)
  const pair = Labels.contract(2)
  await expect(
    Effect.runPromise(single.decode(payload)),
  ).resolves.toStrictEqual({ labels: [label] })
  await expect(Effect.runPromise(pair.decode(payload))).rejects.toBeInstanceOf(
    Schema.SchemaError,
  )
})
