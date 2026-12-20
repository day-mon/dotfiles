---
description: Capture a reusable learning into ~/.config/opencode/learnings
---

Capture the learning from $ARGUMENTS (if empty, use our recent conversation) into `~/.config/opencode/learnings/`.

1. Read `~/.config/opencode/learnings/INDEX.md` first to check for an existing note on the same concept.
2. Create `~/.config/opencode/learnings/<kebab-slug>.md` (or merge into the existing note if one already covers it) using the short format in `~/.config/opencode/AGENTS.md`: `# Title`, **Rule**, **When you hit it**, **Fix**, optional **See also** (5-12 lines total).
3. Sanitize before writing: `day-mon/dotfiles` is public, so remove company names, internal URLs, app/repo names, ticket IDs, people's names, secrets, and proprietary code. Generalize the example.
4. Update `~/.config/opencode/learnings/INDEX.md` with a one-line link under the best broad topic heading.
5. Reply with the file path and the saved note.
