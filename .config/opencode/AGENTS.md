# Global Agent Instructions

## Subagent delegation

Use DeepSeek Flash subagents by default where the project permits it. If approval is unclear, keep the work in the primary session.

- Use `explore` for read-only searches and research. Use `general` for scoped implementation, tests, failure investigation, and independent reviews.
- Keep planning, architecture decisions, debugging that requires full context, integration, and final review in the primary session. Handle small tasks directly.
- Run independent tasks in parallel. Start with up to five subagents. Assign each a clear scope and acceptance criteria. Do not let concurrent subagents edit the same files.
- Require evidence such as file references, test results, or screenshots. Check each diff against the acceptance criteria. Send corrections to the same subagent.
- If you are a subagent, do not delegate further.

## Python scripts

Use `uv` for ad hoc Python scripts and dependency-backed one-offs. Prefer
`uv run --with <package> python ...` (or a PEP 723 script run with `uv run`) instead of
invoking `python3` or `pip` directly.

## Search and file discovery

Read source files with the `read` tool before editing them so `context-triggers` loads the relevant guidance. Use shell commands for searches, not as a substitute for `read`.

Never use bare `grep`, `egrep`, `fgrep`, or `find` in shell commands; an OpenCode hook blocks them.

- Search contents with `rg` (ripgrep) or the built-in `grep` tool. `rg` is recursive by default and respects `.gitignore`: `rg -n "pattern" path`, `rg -g '*.ts' "pattern"`. Never pass `-r` or `-L` to `rg` (they mean `--replace` and `--follow`). Use `rg --hidden` or `rg -uu` for hidden/ignored files.
- Find files with `fd` or the built-in `glob` tool: `fd -t f`, `fd -e ts`, `fd -g '*.json' path`. Add `-H -I` to include hidden and ignored files.
- `git grep` is fine. If GNU behavior is truly required, call `/usr/bin/grep` or `/usr/bin/find` directly.

## Writing prose

When writing prose (messages, docs, emails, posts), use the **`writing` skill** — it picks a
casual or professional style and enforces the house rules (e.g. no em dashes). Invoke
`/writing` or let it auto-trigger on writing tasks.

GitHub prose (PR descriptions, PR/issue comments, review replies) always uses the **casual
writing style**.

## Worktree rules

All new worktrees should be created in the projects working dir and be put in .worktrees

## Validation

For React / Next.js work, run React Doctor before calling the work done:

```bash
cd web && bunx --bun react-doctor@latest
```

Treat warnings as actionable. If React Doctor reports an issue, fix it or explicitly explain why it is not applicable.

## Plan Mode

When a plan explains how existing code works, include a **call stack diagram**
showing the execution flow with `file:line` references at each level.

If the plan changes the flow, show two stacks: **before** and **after**, and
mark the edit points (e.g. `← EDIT HERE`).

## Personal Learnings

Store reusable concepts, patterns, and principles the user learns in `~/.config/opencode/learnings/` (symlinked to `dotfiles/.config/opencode/learnings/`).

### When to write
- Whenever the user asks to log, save, or remember a learning (e.g. `/learn`, "log that", "add to learnings", "save what we just learned").
- Do not silently write notes for routine bug fixes or one-off typos unless asked.

### How to organize
- **Flat files**: one atomic concept per file at `~/.config/opencode/learnings/<kebab-slug>.md`. Never create nested subfolders.
- **Dedupe first**: read `~/.config/opencode/learnings/INDEX.md` before creating a new file. If a matching note already exists, merge or sharpen it instead of duplicating.
- **Keep notes short (5–12 lines)**:
  - `# <Concept Name>`
  - `- **Rule**:` one-sentence takeaway.
  - `- **When you hit it**:` concrete symptom or trigger.
  - `- **Fix**:` repeatable pattern or check.
  - `- **See also**:` optional links to related `<slug>.md` notes.
- **Update `INDEX.md`**: add or update a one-line bullet (`- [<Concept Name>](<slug>.md) — <short trigger/rule>`) under an existing broad topic (`UI & Design`, `Frontend & React`, `Backend & APIs`, `Testing & Tooling`, `Architecture`, `Workflow`). Add a new topic heading only when 3+ notes fit it.

### Privacy guard (public repo)
- `day-mon/dotfiles` is a **public** repository.
- Never write company names, internal URLs, repo/app names, ticket IDs, people's names, secrets, or proprietary code into learnings. Generalize every example before saving.

### When to recall
- When the user asks what they learned about a topic (or runs `/recall`), read `~/.config/opencode/learnings/INDEX.md` first, then open only the matching note files.
