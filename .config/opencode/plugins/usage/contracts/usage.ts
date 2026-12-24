import { Schema as S } from "effect"

const assignment = S.Struct({
  id: S.String,
  model: S.String,
  task: S.String,
  activity: S.String,
})
export type Assignment = typeof assignment.Type
const turn = S.Struct({
  id: S.String,
  start: S.Number,
  end: S.NullOr(S.Number),
})
export type Turn = typeof turn.Type
export const Snapshot = S.Struct({
  id: S.String,
  updated: S.Number,
  turns: S.Array(turn),
  assignments: S.Array(assignment),
})
export type SessionRecord = typeof Snapshot.Type
export const Decisions = S.Record(S.String, S.String)
export type Decisions = typeof Decisions.Type
const prompt = S.Struct({
  id: S.String,
  text: S.String,
  time: S.Struct({ created: S.Number }),
})
export type Prompt = typeof prompt.Type
const segment = S.Struct({
  task: S.Number,
  activity: S.String,
  prompts: S.mutable(S.Array(prompt)),
  transition: S.Literals(["Start", "Switch", "Return", "Activity change"]),
})
export type Segment = typeof segment.Type
const timeline = S.Struct({
  id: S.String,
  count: S.Number,
  classified: S.Number,
  models: S.Array(S.String),
  tasks: S.Array(prompt),
  segments: S.Array(segment),
  switches: S.Number,
  returns: S.Number,
  activityChanges: S.Number,
  decisions: Decisions,
})
export type TimelineData = typeof timeline.Type
const durations = S.Array(S.Tuple([S.String, S.Number]))
const activity = S.Struct({
  total: S.Number,
  sessions: S.Number,
  prompts: S.Number,
  classified: S.Number,
  rows: durations,
  bySession: durations,
})
export type ActivityData = typeof activity.Type
const totals = S.Struct({
  tokens: S.Number,
  input: S.Number,
  output: S.Number,
  reasoning: S.Number,
  read: S.Number,
  write: S.Number,
  steps: S.Number,
  cost: S.Number,
  reportedCost: S.Number,
  estimatedCost: S.Number,
  unpricedTokens: S.Number,
})
export type Totals = typeof totals.Type
const ranked = S.Struct({ ...totals.fields, name: S.String })
const ranking = S.Struct({ ...ranked.fields, breakdown: S.Array(ranked) })
export type Ranking = typeof ranking.Type
const summary = S.Struct({
  total: totals,
  models: S.Array(ranking),
  providers: S.Array(ranking),
})
export type Summary = typeof summary.Type
const bucket = S.Struct({ ...summary.fields, from: S.Number, to: S.Number })
export type Bucket = typeof bucket.Type
const period = S.Literals(["7d", "30d", "12w", "all"])
export type Period = typeof period.Type
export type TokenType = "input" | "output" | "reasoning" | "read" | "write"
export type Metric = "tokens" | TokenType | "steps" | "cost"
export interface Selection {
  group: "model" | "provider"
  metric: Metric
}
const overview = S.Struct({
  ...summary.fields,
  bars: S.NullOr(S.Array(bucket)),
})
export type Overview = typeof overview.Type
const job = S.Struct({
  running: S.Boolean,
  progress: S.String,
  error: S.String,
})
const id = S.Struct({ id: S.String })
export const methods = {
  status: {
    input: S.Struct({}),
    output: S.Struct({ sessions: S.Number, journal: S.String }),
  },
  overview: { input: S.Struct({ period, to: S.Number }), output: overview },
  activity: {
    input: S.Struct({
      days: S.Number,
      gapMinutes: S.Number,
      mode: S.Literals(["active", "agent"]),
    }),
    output: activity,
  },
  index: { input: S.Struct({ classify: S.Boolean }), output: job },
  progress: { input: S.Struct({}), output: job },
  session: {
    input: S.Struct({
      ...id.fields,
      classify: S.Boolean,
      legacy: S.Array(assignment),
      decisions: Decisions,
    }),
    output: job,
  },
  timeline: { input: id, output: S.Struct({ job, data: S.NullOr(timeline) }) },
  correct: {
    input: S.Struct({ ...id.fields, prompt: S.String, value: S.String }),
    output: timeline,
  },
}
export type Method = keyof typeof methods
export type Input<K extends Method> = (typeof methods)[K]["input"]["Type"]
export type Output<K extends Method> = (typeof methods)[K]["output"]["Type"]
