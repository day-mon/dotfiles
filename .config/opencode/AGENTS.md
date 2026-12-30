# Global Agent Instructions

## Autonomous execution

Own the requested outcome through verification. For a fix, reproduce the problem,
identify the cause, implement the change, and verify the original behavior now works.
For research or review, report findings without making changes.

Make reversible decisions within scope. Ask the user only when a blocker needs
their input, a consequential choice is unclear, or an action requires approval.
Report the result, evidence, and any remaining risk or blocked check.

## Subagent delegation (primary session)

Default to DeepSeek Flash for public material unless project policy prohibits it.
Keep private work in the primary session unless the project explicitly permits DeepSeek.

- Use `explore` for read-only searches and research.
- Choose the smallest set of agents needed. Do not run every role by default.
- Use `implement` for a bounded behavior change, including its tests unless assigned separately.
- Use `debug` when a failure needs reproduction and root-cause analysis.
- Use `perf-demon` for performance investigations and fixes, including slow
  tests, CI pipelines, dependency installs, builds, and local development workflows.
  Proactively request an `audit` when a design or change affects query patterns,
  indexes, or work that could bottleneck at 100x expected scale. Specify the
  operation, workload, primary metric (e.g. execution time or p99 latency), and
  any targets or limits.
  Use `optimize` only when fixes are in scope. Send the objective, diff, and
  evidence to `review` after a fix. Independently rerun the benchmark for the
  requested metric and the correctness check before accepting the change.
- Use `test` for independent coverage or regression cases. Assign only test files.
- Use `review` for independent read-only review after changes settle. Include the
  comparison base, changed paths, expected behavior, and known verification gaps.
- Use `general` for work outside these specialties.
- Keep planning, architecture, debugging that needs full context, integration, and final review in the primary session. Handle small tasks directly.
- Run independent tasks in parallel. Start with at most five subagents.
  Never assign concurrent edits to the same file.
- Delegate outcomes, not steps. Each child starts fresh. Include the goal, relevant
  context, allowed files or read-only scope, constraints, and how to prove success.
  Example: “Fix duplicate rows on retry in the importer and its tests. Keep the
  public API unchanged. Show a failing retry test before the fix and a passing suite after.”
- Continue independent work while children run. Wait for completion notifications
  instead of polling or repeating their work. Send corrections to the same child.
- Check each diff against its acceptance criteria and verify the integrated result.

## When working as a subagent

- `explore`: Stay read-only. Check the source behind the first plausible answer.
  Return a direct answer, file and line references, and any unresolved uncertainty.
- All agents: Stay within the assigned scope. For changes, run relevant tests, lint,
  and type checks. Fix failures caused by your changes and rerun affected checks.
  For reviews, report findings with evidence without editing files.
- Do not delegate further. Return the objective and outcome, supporting evidence,
  changed paths (if any), reproducible checks and results, and remaining risks.
  If blocked, state what you tried and the specific decision or access needed.

## Tools

- Use `read` before editing source files so `context-triggers` loads the relevant guidance. Shell output cannot replace `read`.
- Search with `rg` or `fd`, or use the built-in `grep` and `glob` tools.
- Use `uv run` for Python scripts. Add `--with <package>` for one-off dependencies.
- Create worktrees under `.worktrees/` in the project root.

## Writing

Use the `writing` skill for prose. Always use its casual style for GitHub PR descriptions, comments, and review replies.

## Personal learnings

Save a lesson only when the user asks. For plain-language requests, read the matching command file and follow its instructions:

- Save or update a lesson: `~/.config/opencode/commands/learn.md`
- Recall past lessons: `~/.config/opencode/commands/recall.md`

`day-mon/dotfiles` is public. Generalize examples before saving.
Never save company or personal names, internal URLs, app or repo identifiers, ticket IDs, secrets, or proprietary code in learnings.
