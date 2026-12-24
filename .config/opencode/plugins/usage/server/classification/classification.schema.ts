import { Schema } from "effect"
export class Labels {
  static readonly PRIMARY = "deepseek-ai/DeepSeek-V4.1-Flash-1214"
  static readonly SECONDARY = "zai-org/GLM-5.3-Flash"
  static readonly LIMIT = 600
  static readonly BATCH = 8
  static readonly ACTIVITIES = [
    "Research",
    "Design",
    "Implementation",
    "Refactoring",
    "Debugging",
    "Testing",
    "Review",
    "Documentation",
    "Operations",
    "Coordination",
    "Other",
  ] as const
  private static readonly INTEGER = Schema.Int.check(
    Schema.isGreaterThanOrEqualTo(1),
  )
  static readonly INPUT = Schema.Struct({
    model: Schema.Struct({
      id: Schema.Literals([this.PRIMARY, this.SECONDARY]),
    }),
    history: Schema.Array(
      Schema.Struct({
        task: this.INTEGER,
        activity: Schema.String,
        text: Schema.String.check(Schema.isMaxLength(160)),
      }),
    ),
    messages: Schema.Array(
      Schema.Struct({
        n: this.INTEGER,
        text: Schema.String.check(Schema.isMaxLength(this.LIMIT)),
      }),
    ).check(Schema.isMinLength(1), Schema.isMaxLength(this.BATCH)),
  })
  static readonly LABEL = Schema.Struct({
    message: this.INTEGER,
    task: this.INTEGER,
    activity: Schema.Literals(this.ACTIVITIES),
  })
  static contract(count: number) {
    const output = Schema.Struct({
      labels: Schema.Array(this.LABEL).check(
        Schema.isMinLength(count),
        Schema.isMaxLength(count),
      ),
    })
    const options = { onExcessProperty: "error" } as const
    const document = Schema.toJsonSchemaDocument(output, options)
    return {
      format: {
        type: "json_schema",
        json_schema: {
          name: "task_labels",
          strict: true,
          schema: document.schema,
        },
      },
      decode: Schema.decodeUnknownEffect(
        Schema.fromJsonString(output),
        options,
      ),
    }
  }
}
export type Generation = typeof Labels.INPUT.Type
export type Label = typeof Labels.LABEL.Type
