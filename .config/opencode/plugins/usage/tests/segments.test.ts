import { Factory } from "fishery"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { Segments } from "../server/analytics/segments"
import type { Prompt, Assignment } from "../contracts/usage"
import {
  AuthenticationError,
  Classifier,
} from "../server/classification/classification.service"

const prompt = Factory.define<Prompt>(({ sequence }) => ({
  id: `prompt-${sequence}`,
  time: { created: sequence },
  text: "Continue",
}))

import type { Label } from "../server/classification/classification.schema"
function analyze(prompts: Prompt[], rows: [number, Label["activity"]][]) {
  const assignments = Classifier.decode({
    prompts,
    prior: [],
    labels: rows.map(([task, activity], i) => ({
      message: i + 1,
      task,
      activity,
    })),
    model: Classifier.PRIMARY,
  })
  return Segments.analyze(prompts, { assignments, decisions: {} })
}

test("debugging after a long break changes activity, not task", () => {
  const result = analyze(
    [prompt.build(), prompt.build({ time: { created: 86400000 } })],
    [
      [1, "Implementation"],
      [1, "Debugging"],
    ],
  )
  expect(result).toMatchObject({ switches: 0, returns: 0, activityChanges: 1 })
})

test("a return is also a switch and reuses the original task", () => {
  const result = analyze(prompt.buildList(3), [
    [1, "Design"],
    [2, "Research"],
    [1, "Design"],
  ])
  expect(result.segments.map((segment) => segment.task)).toStrictEqual([
    0, 1, 0,
  ])
  expect(result).toMatchObject({ switches: 2, returns: 1, activityChanges: 0 })
})

test("model assignment wins over switch keywords", () => {
  const result = analyze(
    [prompt.build(), prompt.build({ text: "New task" })],
    [
      [1, "Review"],
      [1, "Review"],
    ],
  )
  expect(result.switches).toBe(0)
})

test("saved boundaries override suggestions and follow-up prompts inherit the correction", () => {
  const first = prompt.build()
  const second = prompt.build({ text: "Something else" })
  const third = prompt.build()
  const fourth = prompt.build()
  const prompts = [first, second, third, fourth, prompt.build()]
  const result = Segments.analyze(prompts, {
    assignments: prompts.map(({ id }, index) => ({
      id,
      task: index === 0 ? first.id : second.id,
      model: Classifier.PRIMARY,
      activity: "Research",
    })),
    decisions: {
      [second.id]: "continue",
      [third.id]: "new",
      [fourth.id]: first.id,
    },
  })
  expect(
    result.segments.map((segment) => segment.prompts.length),
  ).toStrictEqual([2, 1, 2])
  expect(result.returns).toBe(1)
})

test("empty sessions have no tasks", () => {
  const result = Segments.analyze([], { assignments: [], decisions: {} })
  expect(result.tasks).toStrictEqual([])
})

test("rejects a skipped task even when the label is structurally valid", () => {
  expect(() => analyze(prompt.buildList(1), [[2, "Design"]])).toThrow(
    "skipped a task",
  )
})

test("disabling automatic analysis stops after the in-flight batch", async () => {
  let saved: Assignment[] = []
  let calls = 0
  await Effect.runPromise(
    Classifier.run({
      prompts: prompt.buildList(9),
      prior: [],
      cancelled: () => saved.length > 0,
      generate: () =>
        Effect.sync(() => {
          calls++
          return Array.from({ length: 8 }, (_, i) => ({
            message: i + 1,
            task: 1,
            activity: "Design",
          }))
        }),
      save: (rows) =>
        Effect.sync(() => {
          saved = rows
        }),
    }),
  )
  expect(saved).toHaveLength(8)
  expect(calls).toBe(1)
})

test("DeepSeek success never calls GLM", async () => {
  const models: string[] = []
  await Effect.runPromise(
    Classifier.run({
      prompts: prompt.buildList(1),
      prior: [],
      generate: (request) =>
        Effect.sync(() => {
          models.push(request.model?.id ?? "")
          return [{ message: 1, task: 1, activity: "Testing" }]
        }),
      save: (rows) =>
        Effect.sync(() => expect(rows[0]?.activity).toBe("Testing")),
    }),
  )
  expect(models).toStrictEqual(["deepseek-ai/DeepSeek-V4.1-Flash-1214"])
})

test("invalid primary output falls back once and preserves prior task identity", async () => {
  const first = prompt.build()
  const prior = [
    {
      id: first.id,
      task: first.id,
      activity: "Design",
      model: Classifier.PRIMARY,
    },
  ]
  let saved: Assignment[] = []
  await Effect.runPromise(
    Classifier.run({
      prompts: [first, prompt.build()],
      prior,
      generate: (request) =>
        Effect.succeed(
          request.model?.id === "zai-org/GLM-5.3-Flash"
            ? [{ message: 1, task: 1, activity: "Testing" }]
            : [{ message: 2, task: 1, activity: "Testing" }],
        ),
      save: (rows) =>
        Effect.sync(() => {
          saved = rows
        }),
    }),
  )
  expect(saved[1]).toMatchObject({
    task: first.id,
    model: Classifier.SECONDARY,
    activity: "Testing",
  })
})

test("shared authentication failure does not retry", async () => {
  let calls = 0
  await expect(
    Effect.runPromise(
      Classifier.run({
        prompts: prompt.buildList(1),
        prior: [],
        generate: () => {
          calls++
          return Effect.fail(new AuthenticationError())
        },
        save: () => {
          throw new Error("Unexpected save")
        },
      }),
    ),
  ).rejects.toBeInstanceOf(AuthenticationError)
  expect(calls).toBe(1)
})
