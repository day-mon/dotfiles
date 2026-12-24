---
description: Use when writing prose for the user — messages, Slack, emails, docs, posts, comments, announcements. Picks a casual or professional style and drafts it for review. Not for code or commit messages.
argument-hint: [casual|professional]
---

# Writing

Apply a consistent writing style to prose, then hand the draft back for review.

## Global rule (every style, always)
- **Never use em dashes (—).** Use a comma, colon, parentheses, or rewrite the sentence.
- **Never write slogans.** No antithesis ("half an answer counts as no answer"), "not X, it's Y",
  rhythmic triples ("two pages, two nights, one gap"), dramatic fragments, or teaser setups
  ("The result?"). Every sentence names the real thing, who acts, and what happens. Read
  `no-slogans.md` in this skill directory before drafting.

## Pick the style
- If the user named one (`/writing casual` or `/writing professional`), use it.
- Otherwise infer from context: chat/Slack/DM/notes → **casual**; docs/PRs/emails/anything
  work- or external-facing → **professional**. When genuinely unclear, ask before writing.

## Then
1. Read the matching style file in this skill directory: `casual.md` or `professional.md`.
2. Write the draft to match it.
3. Hand it back for review — it's a draft, not final.
