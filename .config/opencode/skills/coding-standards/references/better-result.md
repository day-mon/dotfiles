# better-result

Apply to TypeScript code in a repository that depends on `better-result`. Check the installed version first: 3.x drops the trailing `()` in `TaggedError("Name")<Props>()` and adds `tryRecover`, `tapBoth`, and `Result.allAsync`, which 2.x does not have. Prefer the installed types over remembered APIs.

## Decide the kind of failure

| Failure | Model it as |
| --- | --- |
| The caller can report, retry, or compensate (upstream down, bad input, a normal refusal such as "already handled") | `Result.err(new SomeError({ …, cause }))` |
| A state that cannot happen (an insert returned no row, an impossible branch) | `panic("what was expected, what happened, where")` |
| Missing configuration at boot | throw at startup |
| A value that may be absent | `null` / `undefined`, not an error |

- One `TaggedError` class per file in `errors/`, named `<name>.error.ts`. Props carry identifiers, a `reason` or `operation` union, upstream `status`, and `cause`; never secrets or personal data.
- When one flow can fail several ways, add a union type beside them (`turn-failure.ts`: `type TurnFailure = AgentTurnError | StoreError`).
- Branch on `_tag` or a field, never on `error.message`.

## Pick the primitive

| You need to | Use |
| --- | --- |
| Call something that throws or rejects (a client, an ORM, a key-value store) | `Result.tryPromise({ try, catch })`, once per I/O boundary; `catch` builds the tagged error with `cause` |
| Run synchronous code that can throw (`JSON.parse`) | `Result.try(() => …)` |
| Run two or more fallible steps, keeping intermediate values | `Result.gen(async function* (this: X) { … }, this)` with `yield* Result.await(promise)`; a sync `Result` is yielded directly with `yield* result` |
| Run one more fallible step | `.andThen(…)`; on a promise `.then(Result.andThenAsync(async (value: T) => …))` |
| Change the success value | `.map(…)` |
| Translate an error into another error type | `.mapError(…)` |
| Turn a Result into one plain value | `.match({ ok, err })` |
| Do different async work on each branch (a handler) | `await result.match({ ok: async …, err: async … })` |
| Decide per error type, exhaustively | `matchError<Union, R>(error, { TagA: …, TagB: … })`, or `matchErrorPartial(error, { … }, fallback)` |
| Observe a failure (log, metric) without changing the Result | `.tapError(…)`; `.then(Result.tapErrorAsync(…))` for async side effects such as recording a failed run or releasing a lock |
| Use a default once the failure is fully handled | `.unwrapOr(fallback)`, right after `tapError` reported it |
| Assert a Result cannot be an error | `.unwrap()`, in tests and boot code only |

## Rules

1. **Wrap at the edge, compose in the middle, decide at the boundary.** Clients and repositories use `tryPromise`. Services compose with `gen` and `andThen`. Handlers, tools, and routes decide with `match` / `matchError`, in one place per flow, so a new error type fails the type check until it has an outcome.
2. **Never write `if (x.isErr()) return Result.err(x.error)` and carry on.** That is `yield*`.
3. **In handlers, prefer `match` with async branches over `isErr()` plus an early return.** `tapError` only observes; it still needs an `isErr()` check to stop. Keep `isErr()` where narrowing must outlive the branch (top-level boot code) or inside a loop that `break`s.
4. **A `Result` is always truthy.** Changing a method to return a Result turns `if (await check())` into a silent bug that the compiler does not flag. Search the callers.
5. **`match` takes its type from the `ok` branch.** When branches return different shapes, pass the union: `result.match<Reply>({ … })`.
6. **Wrap a key-value or SDK store once.** A small class (`StateStore`) turns each call into a `Result` with one store error and parses reads with a zod schema; repositories compose it instead of catching.
7. **Do not `unwrapOr` an error away silently.** Report it with `tapError` first, and say why the default is safe.
8. **Callbacks must not throw.** A rejection inside `map`, `andThen`, or a `tap` becomes a `Panic`. Wrap a throwing call inside a callback (`response.text()`) in its own `tryPromise`.
9. **Third-party contracts win at the seam.** An AI SDK model rejects its promise; a model tool returns `{ ok, error }`. Keep the seam in one place.
10. **Library hooks do not make errors typed.** A ky hook can change what is thrown, but a rejection is still untyped. Map transport failures in the client with `tryPromise`, and map HTTP status inside the client (`throwHttpErrors: false`).

## Shapes

```ts
// Edge: one boundary
private async attempt<T>(operation: StoreOperation, run: () => Promise<T>) {
  return Result.tryPromise({
    try: run,
    catch: (cause) => new StoreError({ operation, message: "…", cause }),
  })
}

// Middle: several steps
return Result.gen(async function* (this: JiraClient) {
  const sprint = yield* Result.await(this.resolveSprint(draft))
  const key = yield* Result.await(this.create(draft))
  return Result.ok({ key, sprint })
}, this)

// Middle: clean up only on failure, keep the error
return this.start(request).then(
  Result.tapErrorAsync(async () => {
    await this.approvals.releaseThread(threadId)
  }),
)

// Boundary: decide once
await result.match({
  ok: async (turn) => this.finish(thread, turn),
  err: async (error) =>
    thread.post(
      matchError<TurnFailure, string>(error, {
        AgentTurnError: () => AGENT_FAILURE_TEXT,
        StoreError: () => STORE_FAILURE_TEXT,
      }),
    ),
})
```

## Tests

- Assert errors by tag and fields: `toMatchObject({ _tag: "StoreError", operation: "save" })`.
- Cause real failures instead of mocking: break a test-database table for one test, or wrap the store so this app's keys fail.
- For each new error, check what the person sees and what state is left behind.
