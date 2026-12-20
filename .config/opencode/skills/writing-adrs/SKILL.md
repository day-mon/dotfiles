---
name: writing-adrs
description: Writes and reviews architecture decision records (ADRs). Decides whether a change needs one, drafts it from a template (context, decision, alternatives, consequences), and manages the status lifecycle (proposed, accepted, rejected, superseded). Use when a change makes a significant architecture or product trade-off, when the user asks "do we need an ADR for this?", or when a new decision reverses an earlier one.
---

# Writing architecture decision records (ADRs)

An ADR captures one significant decision: its context, the choice, the alternatives that lost, and the consequences. It records **why**, not how. The decision log is skimmed later by maintainers who were not in the room.

## Is an ADR needed?

Apply the two-question test. Answer both yes → write one.

1. Will someone ask "why this way?" six months from now?
2. Were there real alternatives that the team rejected?

Write an ADR when the decision touches any of:

- System structure or boundaries (who owns what data, who calls whom)
- Published interfaces or integration contracts
- Security, privacy, or trust boundaries
- Dependencies, libraries, models, or non-functional requirements
- Anything expensive to reverse

Do **not** write an ADR for code structure, naming, style, typo fixes, routine dependency patches, or an implementation that follows an existing accepted ADR unchanged. If the decision only matters to the author, it belongs in the PR description.

## Workflow

Copy this checklist and track progress:

```
ADR checklist:
- [ ] 1. Run the two-question test (above)
- [ ] 2. Check the repo for ADR conventions, the next free number, and in-flight branches claiming numbers
- [ ] 3. Draft from [template.md](template.md)
- [ ] 4. Ship the ADR in the same change as the implementation
- [ ] 5. Confirm the record states decision status and implementation/deployment state separately
- [ ] 6. After the decision owner approves, flip the status from proposed to accepted
```

**Step 4 matters:** the ADR and the code it describes enter review together, so reviewers see the reason and the work at once.

Follow the repository's own ADR rules if it has them (directory location, numbering, required fields, header metadata). Local conventions override this skill.

## Sections

Draft from [template.md](template.md). Each section has one job and one common failure:

| Section | It must answer | Common failure |
| --- | --- | --- |
| Title | Which decision, in one line? | The title contains "and" (two decisions — split it) |
| Status and date | Where is this in its lifecycle? | Confusing "accepted" (the choice is agreed) with "deployed" (it runs somewhere) |
| Context | What forces make the decision necessary now? | Restating the solution instead of the problem |
| Decision | What will we do, in active voice, in one stance? | Vagueness ("use the best available tool") |
| Alternatives | What else was on the table, and why did each lose? | Skipping it, or naming alternatives without a rejection reason |
| Consequences | What improves, what gets worse, and what must be configured or deployed first? | Listing only the upside |
| Evidence | Where are the code, tests, and docs, each at a durable address? | Claims with no path, or a link that drifts (a branch link, an unpinned path) |

The **Alternatives** section is the most skipped and the most valuable: it is what stops a future architect from silently reopening a settled question. Name each rejected alternative and give the concrete reason it loses.

## Durable links

The record outlives its branch. Link code with a permalink pinned to the commit that changed it (a `blob`/`tree` URL with the full SHA). A bare path says where something lives, not where it changed. Link published documents at their published address, not at a draft location. When no published address exists, keep the source path pinned to a commit rather than inventing one.

## Rules

1. **One decision per ADR.** If the title needs "and", write two records.
2. **Write why, not how.** Implementation detail lives in the design doc or README. The ADR explains the reason a choice was made, so a maintainer can follow it or overturn it knowingly.
3. **Accepted records are immutable.** To reverse a decision, write a new ADR, set `Supersedes`, and change only the old record's status to superseded with a link. Never rewrite the history an accepted record contains. For a factual error, append a dated correction instead of editing the original reasoning.
4. **Status is not implementation.** A record can be accepted while the code is unbuilt, or built while still unapproved. Record a real decision date; if the date of an old event is unknown, say so rather than inventing one.
5. **Keep it readable in one sitting.** Short enough that a reviewer reads all of it before commenting (target one to two pages). A longer exploration belongs in a separate design document that the ADR links.

## Review and acceptance

For the review process, statuses and their flow, and how superseding works, read [references/process.md](references/process.md).

## Sources

Based on AWS Prescriptive Guidance, "Architectural decision record process" and the AWS Architecture Blog post "Master architecture decision records (ADRs): Best practices for effective decision-making" (both linked in [references/process.md](references/process.md)), and on working ADR policies in real repositories.
