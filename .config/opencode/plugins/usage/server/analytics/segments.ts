import type {
  Assignment,
  Prompt,
  Decisions,
  Segment,
} from "../../contracts/usage"

interface TaskChoice {
  tasks: Prompt[]
  decision: string | undefined
  previous: Segment | undefined
  suggested: number | undefined
}
interface Transition {
  previous: Segment | undefined
  task: number
  known: boolean
}
export class Segments {
  private static task({
    tasks,
    decision,
    previous,
    suggested,
  }: TaskChoice): number {
    if (decision === "new") return tasks.length
    if (decision === "continue" && previous) return previous.task
    const existing = tasks.findIndex((task) => task.id === decision)
    if (existing >= 0) return existing
    return suggested ?? tasks.length
  }
  private static transition({
    previous,
    task,
    known,
  }: Transition): Segment["transition"] {
    if (!previous) return "Start"
    if (previous.task === task) return "Activity change"
    return known ? "Return" : "Switch"
  }
  static analyze(
    prompts: Prompt[],
    input: { decisions: Decisions; assignments: readonly Assignment[] },
  ) {
    const { decisions, assignments } = input
    const mapped = new Map<string, number>()
    const tasks: Prompt[] = []
    const segments: Segment[] = []
    for (const [index, prompt] of prompts.entries()) {
      const row = assignments[index]
      if (row?.id !== prompt.id)
        throw new Error("Missing prompt classification")
      const { activity } = row
      const previous = segments.at(-1)
      const decision = decisions[prompt.id]
      const task = this.task({
        tasks,
        decision,
        previous,
        suggested: mapped.get(row.task),
      })
      mapped.set(row.task, task)
      const known = task < tasks.length
      if (!known) tasks.push(prompt)
      if (previous?.task === task && previous.activity === activity) {
        previous.prompts.push(prompt)
        continue
      }
      const transition = this.transition({ previous, task, known })
      segments.push({ task, activity, transition, prompts: [prompt] })
    }
    return { tasks, segments, ...this.counts(segments) }
  }
  private static counts(segments: Segment[]) {
    const counts = {
      "Start": 0,
      "Switch": 0,
      "Return": 0,
      "Activity change": 0,
    }
    for (const segment of segments) counts[segment.transition]++
    return {
      switches: counts.Return + counts.Switch,
      returns: counts.Return,
      activityChanges: counts["Activity change"],
    }
  }
}
