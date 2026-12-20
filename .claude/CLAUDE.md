# Global Agent Instructions

## Personal Learnings

Store reusable concepts, patterns, and principles the user learns in `~/.pi/agent/learnings/` (symlinked to `dotfiles/.pi/agent/learnings/`).

### When to write
- Whenever the user asks to log, save, or remember a learning (e.g. `/learn`, "log that", "add to learnings", "save what we just learned").
- Do not silently write notes for routine bug fixes or one-off typos unless asked.

### How to organize
- **Flat files**: one atomic concept per file at `~/.pi/agent/learnings/<kebab-slug>.md`. Never create nested subfolders.
- **Dedupe first**: read `~/.pi/agent/learnings/INDEX.md` before creating a new file. If a matching note already exists, merge or sharpen it instead of duplicating.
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
- When the user asks what they learned about a topic (or runs `/recall`), read `~/.pi/agent/learnings/INDEX.md` first, then open only the matching note files.
