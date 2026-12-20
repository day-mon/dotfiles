---
description: Search and surface past notes from ~/.pi/agent/learnings
argument-hint: "[topic or symptom]"
---
Search `~/.pi/agent/learnings/` for notes relevant to: ${@:-everything (list recent or top topics)}.

1. Read `~/.pi/agent/learnings/INDEX.md` first.
2. If a query was given, open only the matching note files and summarize the rules directly with links to their paths.
3. If no query was given, show the grouped index cleanly so the user can pick one to review.
