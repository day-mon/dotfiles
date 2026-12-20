---
description: Capture a reusable learning into ~/.pi/agent/learnings
argument-hint: "[topic or takeaway]"
---
Capture the learning from ${@:-our recent conversation} into `~/.pi/agent/learnings/`.

1. Read `~/.pi/agent/learnings/INDEX.md` first to check for an existing note on the same concept.
2. Create `~/.pi/agent/learnings/<kebab-slug>.md` (or merge into the existing note if one already covers it) using the short format in `~/.pi/agent/AGENTS.md`: `# Title`, **Rule**, **When you hit it**, **Fix**, optional **See also** (5–12 lines total).
3. Sanitize before writing: `day-mon/dotfiles` is public, so remove company names, internal URLs, app/repo names, ticket IDs, people's names, secrets, and proprietary code. Generalize the example.
4. Update `~/.pi/agent/learnings/INDEX.md` with a one-line link under the best broad topic heading.
5. Reply with the file path and the saved note.
