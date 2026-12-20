---
name: pr-review
description: >
  Use whenever reviewing a pull request or replying on one: posting review
  comments, answering reviewer comments, triaging review feedback, or deciding
  what a PR review requires before merge. Follow Conventional Comments for
  labels and decorations. Separate the kind of feedback from its blocking
  status. Use for "review this PR", "review my PR", "review #123", "reply to
  the comments", "address the feedback", "answer the review", or whenever
  PR review comments appear on screen. When the request is only to find issues
  in a diff, run deep-review for the analysis and use this skill to format
  findings and replies.
---

# PR review

Follow [Conventional Comments](https://conventionalcomments.org/).
The standard defines the format and labels. The merge policy and reply
workflow below are local rules, not requirements of the standard.

## Format

```text
<label> [decorations]: <subject>

[discussion]
```

Use one label. Optional decorations go in parentheses after a space,
separated by commas. The subject states the concern or request. Use the
optional discussion for evidence, consequences, and a concrete next step.

```text
issue (blocking, security): This query needs a tenant filter.

Fetching by record ID alone lets callers read another tenant's record.
Bind the authenticated tenant ID in the predicate and add a cross-tenant test.
```

- Labels describe the kind of feedback, not its severity.
- `blocking`, `non-blocking`, and `if-minor` are decorations, not labels.
- An area such as `security`, `performance`, `db`, or `test` is an optional
  decoration, not a required Conventional Commits scope.
- Do not write `blocking(db):`, `perf(worker):`, or `nit(docker):`.
  Write `issue (blocking, db):`, `issue (blocking, performance):`, or `nitpick:`.
- Keep decorations few and useful. Never combine `blocking` and `non-blocking`.

## Labels

| Label | Intent | Response |
|---|---|---|
| `praise` | Sincere positive feedback. Look for something worth praising, but never invent praise to meet a quota. | A brief acknowledgement is enough. |
| `nitpick` | Trivial, preference-based request. Non-blocking by nature. | Batch with other nits, or defer with a reason. Avoid per-nit debate. |
| `suggestion` | A specific improvement with an explanation of why it helps. | Weigh the merits. Apply if appropriate, or explain why not. Honor any blocking decoration. |
| `issue` | A concrete problem. Include a suggested resolution. If uncertain whether a problem exists, use `question`. | Fix it or provide evidence that resolves the concern. Honor its blocking status. |
| `todo` | A small, trivial, necessary change. | Make the change, or explain why it is not needed. |
| `question` | A request for clarification or investigation. | Answer directly. Investigate when needed. Do not assume a code change is requested, but fix a confirmed defect. |
| `thought` | An idea for discussion or future work. Non-blocking by nature. | Discuss briefly if useful. No implied implementation commitment. |
| `chore` | A required process task before acceptance. Link the process when possible. | Complete the task or provide evidence it is already satisfied or inapplicable. |
| `note` | Information for the author. Always non-blocking. | No action required unless it reveals a separate issue. |

The standard also offers `typo`, `polish`, and `quibble`. Accept these when
received. Use them when they communicate intent better than the labels above.
`typo` is like `todo`, `polish` is like `suggestion`, and `quibble` is like
`nitpick`.

## Decorations and local merge policy

- `blocking`: Must be resolved before merge. Fix the concern or answer with
  cited evidence from code, documentation, measurements, or traces. Do not
  silently ignore it or defer it to a follow-up.
- `non-blocking`: Does not prevent merge. Do not turn it into required work
  because its topic is performance or because its label is `issue`.
- `if-minor`: Address only if the change is minor or trivial. Otherwise
  explain the deferral. This is not a merge gate by itself.

For comments we write, explicitly mark `issue`, `suggestion`, and `question`
with `blocking` or `non-blocking` when acceptance depends on the distinction.
Keep `praise`, `nitpick`, `thought`, and `note` non-blocking. Use a blocking
`issue` rather than disguising a required fix as a nitpick.

For received comments without an explicit status, infer intent from the
wording. Treat `todo` and `chore` as required unless explicitly non-blocking.
Ask once if ambiguity changes the merge decision. Do not assume every
`issue`, `suggestion`, or `question` blocks merge.

Performance is a topic, not a label or an automatic severity. The local
default is to treat a concrete, non-trivial performance regression as blocking
unless measurements or cited facts show the impact is trivial. Respect an
explicit `non-blocking` decoration. An unproven concern is a `question`, not
a claimed regression. State the affected path and evidence; never invent
measurements.

## Writing review comments

- Prefix each new review finding with the Conventional Comments format.
  Conversational replies and overall review summaries need not invent a label.
- Write one concern per comment. Explain what is wrong, why it matters, and
  what would resolve it. Pair an `issue` with a suggested fix in the same
  comment, not a second label.
- Put inline comments on the exact affected line via `gh api`. Use a
  top-level summary for the overall verdict.
- Order the chat report by blocking status first, then required tasks,
  non-blocking improvements or questions, and informational feedback.

## Replying to review comments

1. Fetch discussion with `gh pr view <N> --comments`. Fetch reviews with
   `gh api repos/{owner}/{repo}/pulls/<N>/reviews` and inline comments with
   `gh api repos/{owner}/{repo}/pulls/<N>/comments`.
2. Classify each thread by label, decorations, and requested action. Accept
   unlabeled human comments. Interpret legacy `blocking(scope)`, `perf(scope)`,
   and `nit(scope)` comments without requiring the reviewer to reformat them.
3. On my own PRs, show the per-thread interpretation, recommendation, and
   open questions in chat. Wait for agreement before changing code.
4. After acting, reply in each thread with
   `gh api repos/{owner}/{repo}/pulls/<N>/comments/<comment_id>/replies -f body="..."`.
   State the fix and commit, answer the question, or provide evidence for
   disagreement. Do not replace thread replies with one off-thread summary.
5. Commit fixes using the repository's Conventional Commits style, such as
   `fix(concierge): address routing review feedback`. Report the resulting
   thread status in chat, with blocking threads first and each thread linked
   or quoted.

### Reply examples

Review: `issue (blocking, db): This query has no tenant filter.`

Reply: `Fixed in <sha>: added the tenant_id predicate and a cross-tenant regression test.`

Review: `question (blocking, performance): Does this await block the worker loop?`

Reply with actual evidence, not an assumed result:
`No. <source link> shows this runs on the multiplexed client. <measurement link> records the before/after queue latency under the same load.`

Review: `question (non-blocking): Should an empty search fall back to Jira?`

Reply: `No. An empty search is a valid result. The Jira tool handles explicit ticket lookups.`

Review: `nitpick: Use consistent image tag formatting.`

Reply: `Fixed in <sha> with the other formatting nits.`

## Review-debt sweep

Before asking to merge a PR or ending a PR session, sweep open PRs authored by the user across the repo and its paired repo when both apply (for example a frontend repo and its backend service):

- list unresolved and unreplied review threads; reply with the fix commit or a concrete rationale, and resolve verified fixes;
- treat unresolved blocking or high findings as stop-ship even when the PR is old or already merged;
- flag duplicate or superseded PRs;
- when the user says not to wait on checks or reviews, report the pending state as incomplete and stop monitoring;
- do nothing with GitHub Copilot reviews unless the user asks for it in the current session.

## Scope and completion

- Do not refactor unrelated code while answering review feedback.
- If a concern is pre-existing and untouched, say so and keep unrelated work
  out of the fix commit. This alone does not dismiss a genuine release blocker.
- Push back on false premises with cited evidence. A blocking decoration
  requires resolution, not blind compliance. If the reviewer still disputes
  the evidence, keep the thread open and the merge blocked.
- Do not approve or merge with unresolved blocking concerns or required tasks.
  Posting findings or replies is allowed while concerns remain open.
- Follow the session's approval rules before posting externally. Never claim
  a fix, measurement, test result, or resolved thread without evidence.
