---
name: coding-standards
description: Coding standards. Use whenever you are writing source code or reviewing code.
---

# Coding standards

## Process

1. Classify every source file being written or reviewed. This step is complete when each file maps to every applicable branch below.
2. Read each applicable reference before changing or judging the code. Resolve these paths from this skill's directory. This step is complete when all matching references have been read:
   - Python source: `references/python.md`
   - Rust source: `references/rust.md`
   - TypeScript source: `references/typescript.md`, plus `references/better-result.md` when the repository depends on `better-result`
   - React components or hooks: `references/react.md`, plus the TypeScript reference for `.ts` and `.tsx` files
   - Next.js 16.3+ with `cacheComponents: true`: `references/nextjs-cache-components.md`, plus the TypeScript and React references when applicable
   - Tests in any language: `references/testing.md`, plus `references/testing-pytest.md` (Python) or `references/testing-vitest.md` (TypeScript, React)
3. Apply the universal rules below and every relevant rule from the loaded references. Framework rules override language rules, and language rules override universal rules. This step is complete when every relevant rule has been accounted for in the implementation or review.
4. Run the repository's checks for changed code, including any validation required by the loaded references. This step is complete when checks pass or each blocked check is reported with its exact reason.

## Keep the core pure

Prefer functions whose outputs depend only on their inputs. Return new values instead of mutating arguments or shared state.

Put required side effects such as network, disk, database, and logging work at the edges. Keep decision-making logic pure and testable.

## Mutable closure state (error)

Treat mutable closure state as a blocking error when writing or reviewing code in any language. Flag a callback that changes a captured variable or object to remember what happened on earlier calls. Reading immutable configuration is fine.

Derive the decision from the current input first. Otherwise, use the lifecycle event, iterator, or retry policy that already owns the transition. Verify that the API actually supplies it. If the application must own the state, model the transitions explicitly on the responsible component. Replacing a flag with a counter, a set, or a field that tracks the same history does not fix it.

Before adding a flag or counter, ask who already owns the information. Check the SDK's retry policy, the promise that represents completion, the operation that failed, or the caller's cancellation signal.

### Retry attempts

**Bad: share a retry counter across requests.**

```ts
let attempts = 0
const load = async (): Promise<User> => {
  attempts++
  return client.getUser(id).catch((cause: unknown) => {
    if (attempts < 3 && isTransient(cause)) return load()
    throw cause
  })
}
```

**Good: give each call its own retry policy.** Use this `better-result` pattern for a safe-to-repeat request that rejects on failure. Don't stack it on SDK retries.

```ts
const load = () => Result.tryPromise(
  () => client.getUser(id),
  {
    retry: {
      times: 2,
      delayMs: 250,
      backoff: "exponential",
      shouldRetry: ({ cause }) => isTransient(cause),
    },
  },
)
```

### Async completion

**Bad: count callbacks and push results in completion order.** An empty input never calls `processUsers`.

```ts
let completed = 0
const users: User[] = []
ids.forEach(async id => {
  users.push(await getUser(id))
  completed++
  if (completed === ids.length) processUsers(users)
})
```

**Good: await the group.** `Promise.all` preserves input order and propagates rejection. Use a concurrency limiter for large batches.

```ts
const users = await Promise.all(ids.map(id => getUser(id)))
processUsers(users)
```

### Failure location

**Bad: infer which operation failed from a flag.**

```ts
let reading = false
return Result.tryPromise({
  try: async () => {
    const stream = await openStream()
    reading = true
    return consumeStream(stream)
  },
  catch: cause => new StreamError({ phase: reading ? "read" : "open", cause }),
})
```

**Good: label the failure at the operation that produced it.**

```ts
const opened = await Result.tryPromise({
  try: () => openStream(),
  catch: cause => new StreamError({ phase: "open", cause }),
})

return opened.andThenAsync(stream =>
  Result.tryPromise({
    try: () => consumeStream(stream),
    catch: cause => new StreamError({ phase: "read", cause }),
  }),
)
```

### Cancellation

**Bad: copy cancellation into a flag.** The listener misses an earlier abort and cannot stop an in-flight request.

```ts
let cancelled = false
signal.addEventListener("abort", () => {
  cancelled = true
})
const execute = async () => {
  if (cancelled) return
  return request()
}
```

**Good: use the original signal.** Pass it to an API that honors cancellation. Check it before starting work that doesn't accept a signal.

```ts
const execute = async () => {
  signal.throwIfAborted()
  const payload = buildPayload()
  return request({ payload, signal })
}
```

### Iteration and one-time events

**Bad: count calls to detect the first item.**

```ts
let first = true
const lines = items.map(item => {
  const line = first ? heading(item) : row(item)
  first = false
  return line
})
```

**Good: use the index the iterator supplies.**

```ts
const lines = items.map((item, index) => index === 0 ? heading(item) : row(item))
```

**Bad: hide a one-time action behind a captured object.**

```ts
const state = { initialized: false }
target.addEventListener("ready", () => {
  if (state.initialized) return
  state.initialized = true
  initialize()
})
```

**Good: let the event source remove the listener after one call.**

```ts
target.addEventListener("ready", () => initialize(), { once: true })
```

## Behavior lives on its owner

Constants become read-only class vars. Helpers become private or static methods. Factories become `create()`. Only code shared by several classes stays at module level. This applies in Python, TypeScript, and Rust (`impl`).

## Validate in the schema

Push validation into pydantic, zod, or t3-env. No hand-written `if not x: raise ValueError` or `typeof` chains. Use literal types for fixed sets.

Structured model output validates shape only. Invariants that depend on run state (cited sources came from this run, referenced IDs exist in the snapshot) belong in a validation method on the contract type.

## Before using regex

Before adding, expanding, or approving a regular expression, ask these questions in order:

1. Does this check belong here? If an API already validates the value, handle its error instead of guessing its rules.
2. Does the fact already exist? Use typed fields, stable IDs, metadata, or structured errors. In tests, check fields directly.
3. Can we request structured input or change the producer? Pass options to a builder instead of editing rendered text.
4. Does a schema, SDK, or standard library handle this format? For words, check language-aware segmentation before writing a tokenizer.
5. Is the requirement a literal or a fixed set? Use equality or set membership.

Use regex only when the text pattern itself is the requirement. Don't replace it with an equally fragile string check. Never infer identity, authorization, intent, or business state from incidental wording.

For a nontrivial pattern, explain in the review or change summary why the simpler alternative fails. Test a match and a plausible near miss. If the pattern fails, reconsider the input before expanding it.

## Privacy and identity boundaries

- Sensitivity gates every read, write, list, grouping, and export path, not only retrieval or delivery.
- Personal or private tool content stays out of traces, logs, and persisted transcripts unless explicitly allowed; check recording flags at every boundary, not only the delivery channel.
- OAuth and signed links bind the identity that completes the flow, not just signed state. Token refresh and disconnect are one conditional write; a stale refresh must not resurrect a disconnected row.
- Deny and allowlist checks run on every entry point, including direct IDs and cached results, not only values populated by a search. Match entities on token boundaries, not raw substrings.

## Fail fast, no defensive code

- Missing config or client: throw at startup. Don't return `null`, and don't set state to `None` for features that are off.
- No redundant timeouts, retries, or `Promise.resolve` wrappers when the library already handles them.
- No sanitizers or redaction for data the system is allowed to send.
- Delete dead code, scratch files, and handoff docs in the same change.
- Checks that must hold at runtime are real code, not assertions. Assertions can be stripped or disabled; they belong in tests.
- A failed or malformed upstream response is an error, not an empty list or null fallback. Keep cause chains intact, and consume error classifications such as retryable or auth-refreshable instead of leaving dead flags.
- Use the library's extension points (hooks, middleware, interceptors) for cross-cutting behavior instead of wrapping every call site.

## Errors

- **Python and frameworks that map exceptions (FastAPI, Nest):** raise typed errors from a root `AppError`. One global handler maps them.
- **TypeScript with `better-result`:** expected failures are `TaggedError` values in a `Result`, impossible states are `panic`, and one boundary per flow maps each error to its outcome with `matchError`. The global handler only sees defects (`Panic`). Read `references/better-result.md`.

Either way, never catch an error just to rethrow, wrap, or log it again.

## Make related writes atomic

A change and everything that must stay consistent with it (an audit record, a status row, a queued follow-up) commit together or not at all. Never split them across connections or transactions. Keep slow external calls outside the transaction, then recheck ownership under a lock when saving the result.

## Logs are data

Log a stable event name with fields, never values formatted into a message. Use the project's structured logger everywhere so every line carries the same context.

```text
log.info("tickets_dispatched", count=count, queue=queue)
```

## Guard early

Validate inputs first. Return or raise on invalid states before the main path. Keep the successful path shallow.

Never nest `if`s. Negate the condition and return. Never nest ternaries. Split any function that needs scrolling into private methods.

## Name intent

Use names that state what a value or operation is for. Prefer `pendingInvites`, `retryCount`, and `isExpired` over names based on storage or type.

Name literals that carry domain meaning.

```text
if (status === STATUS.ARCHIVED) { ... }
sleep(ONE_DAY_SECONDS)
```

## Keep functions focused

A function should have one job. Split it when its responsibility needs a paragraph or multiple unrelated verbs to explain.

## Comments

Default: no comments and no docstrings or JSDoc. Names and types carry the meaning.

A comment survives only when it records a non-obvious external fact, in one line. Longer context goes in `docs/`. Never restate the signature. When a repository requires doc comments, match its existing style.
