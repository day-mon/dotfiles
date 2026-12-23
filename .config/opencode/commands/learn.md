---
description: Capture a reusable learning into ~/.config/opencode/learnings
---

Save the reusable lesson from $ARGUMENTS or, if empty, the recent conversation.

1. Read `~/.config/opencode/learnings/INDEX.md` first. Check for an existing note on the same concept.
2. Generalize the lesson before writing. The repository is public. Exclude company and people's names, internal URLs, app and repository names, ticket IDs, secrets, and proprietary code.
3. Update the matching note or create `~/.config/opencode/learnings/<kebab-slug>.md`. Keep one concept per file, with no subfolders.
4. Add or update a one-line link under the closest topic in `INDEX.md`. Match the existing format and include a short trigger or rule. Create a topic only when at least three notes fit it.
5. Reply with the file path and the saved note.

Keep the note to 5–12 lines. Omit **See also** if no related note exists.

```md
# Concept

- **Rule**: One-sentence takeaway.
- **When you hit it**: Concrete symptom or trigger.
- **Fix**: Repeatable action or check.
- **See also**: [Related concept](related-concept.md)
```
