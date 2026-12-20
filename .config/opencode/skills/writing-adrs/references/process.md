# ADR review, statuses, and adoption

Guidance for the human process around an ADR. Claude needs this when asked to review a record, flip a status, or set up supersession.

## Statuses

| Status | Meaning |
| --- | --- |
| proposed | Drafted; the decision owner has not accepted it yet |
| accepted | The decision owner accepted the choice (says nothing about deployment) |
| rejected | The team chose against it; record the reason so the question is not reopened blind |
| superseded | A later record replaced it; link the replacing record |

Status describes the **choice**, never the implementation. Record implementation and deployment progress in the record's own implementation field, separately.

## The review process

Based on AWS's guidance (sources below), from teams running 200+ ADRs:

1. **One owner.** The author owns the record, schedules its review, and resolves every comment — by changing the text or by reaching agreement with the commenter.
2. **Readout style.** Begin each review with 10–15 minutes of silent reading. Reviewers comment in writing on specific sections. Discuss the comments after the reading. Read the full record: it must be short enough for one sitting.
3. **One to three readouts.** If more are needed, the record is probably hiding several decisions, or the participant list has grown past about ten people. Split the record or shrink the room.
4. **Decide.** Most decisions are two-way doors: better to decide and try than to keep discussing. Accept (flip the status, add the date) or reject (record why).
5. **Use the log.** Reviewers cite records during code review. A change that violates an accepted record is reverted or the record is superseded first.

## Superseding

To reverse an accepted decision:

1. Write a new record with the next number.
2. In the new record, set `Supersedes: <old number>`.
3. In the old record, change only the status to `superseded` and set `Superseded by: <new number>`.
4. Keep the old record's original reasoning. Rewriting the history of an accepted record destroys the only account of what the team once knew.

For a factual error in an accepted record, append a dated correction with evidence to the Corrections section instead of editing the original text.

## Sources

- AWS Prescriptive Guidance: *Architectural decision record process* — https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html
- AWS Architecture Blog: *Master architecture decision records (ADRs): Best practices for effective decision-making* — https://aws.amazon.com/blogs/architecture/master-architecture-decision-records-adrs-best-practices-for-effective-decision-making/
