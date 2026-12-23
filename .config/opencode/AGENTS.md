# Global Agent Instructions

## Subagent delegation

Default to DeepSeek Flash for public material unless project policy prohibits it.
Keep private work in the primary session unless the project explicitly permits DeepSeek.

- Use `explore` for read-only searches and research.
- Use `general` for scoped changes, tests, failure investigation, and independent reviews.
- Keep planning, architecture, debugging that needs full context, integration, and final review in the primary session. Handle small tasks directly.
- Run independent tasks in parallel. Start with at most five subagents.
  Give each a clear scope and acceptance criteria. Never assign concurrent edits to the same file.
- Require file references, test results, or screenshots. Check each diff against the criteria. Send corrections to the same subagent.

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
