# Component Roles

## Route or controller

Owns transport concerns:

- validates transport input;
- translates headers, parameters, and bodies;
- calls one application operation;
- maps results and errors to transport responses.

Keep business decisions out of routes and controllers.

## Service

Represents a cohesive business operation or capability.

A service may:

- coordinate repositories and clients;
- apply business rules;
- open the transaction for an operation that must commit together, and pass its session to the repositories;
- return application-level results.

A service is not a miscellaneous collection of related methods. Name it for the operation (`job_control_service.py`), not the resource.

Returning the API's response schema is acceptable while the API is the service's only caller. When a second entry point (worker, CLI) needs the operation, return domain types and map at the edge.

## Repository

Owns persistence for application-controlled records.

A repository may:

- query and persist aggregates;
- own persistence-specific filtering (a row lock, a page query);
- return rows, or dataclasses it owns (filter types, row bundles);
- take the caller's session so the service owns the transaction.

A repository never commits and never imports API request or response schemas. The service maps rows to the response. An import-linter contract enforces the schema rule.

In TypeScript with `better-result`, repository methods return `Result<T, StoreError>`: each database or store call is wrapped once, and an impossible state (an insert that returned no row) is a `panic`. A key-value store (Chat SDK state, Redis) gets one small wrapper class that returns Results and parses reads with a schema; the repositories that use it compose it.

Jira, Slack, payment providers, model providers, and other remote APIs are clients, not repositories. A database or warehouse reader (StarRocks, a shared Postgres) is a repository, even when another team owns the database.

Do not create a repository when no application-owned persistence exists. An SDK client over a library-owned schema in our own database (DBOS's `DBOSClient`) is already the data-access layer: the service uses it directly, and a wrapper class that makes one call with fixed arguments adds a file and removes nothing. Add a repository when a second consumer reuses the query.

Modern ORM access may remain directly in a service while queries are simple. Introduce a repository when:

- multiple services reuse a query;
- persistence mapping becomes substantial;
- transaction ownership needs clarification;
- tests need meaningful persistence substitution.

## Client

Talks to an external HTTP API, and nothing else.

- Use the official SDK when one exists (Stripe, Slack WebClient, jira.js). Wrap or configure it; don't reimplement it.
- Use library hooks for auth, retry, timeouts, and logging (ky hooks, aiohttp trace configs, reqwest retry) instead of hand-written wrappers. Hooks do not make errors typed: with `better-result`, the client maps transport failures once with `Result.tryPromise` and maps HTTP status itself (ky `throwHttpErrors: false`).
- Model providers are clients. The ordered list of models, the code that builds them from configured keys, and a fallback model that tries the next one live together in the clients folder; which models to use is a code setting, and only the keys come from env.
- Missing token or config: throw at construction. Never hold `None` or `null` as a client.

A client owns:

- authentication and protocol details;
- request construction;
- timeouts and retries;
- external response validation;
- mapping external failures.

Pure helpers and constants that belong to the client's responsibility (request-expression builders, header sets, user agents) travel on the class as `@staticmethod`, `@classmethod`, or `ClassVar` rather than as module-level functions or constants, so the class stays the single unit to read and test. Only helpers shared across more than one class go module-level.

Clients always live in `clients/`, with a fake or fixture beside the real one when tests need it.

## Model

Behavior that reads only a model's data lives on the model:

- `Job.to_job_out()` instead of a `job_to_out(job)` function;
- `proposal.record_decision(status, by=actor)` and `JobAction.record(kind, job_id, by=actor)` instead of copying four actor fields in every service. The `Actor` value type lives in the package that stores those columns, so the model imports it directly and no Protocol mirrors it;
- `DocumentResult.empty()` instead of passing a pile of empty args;
- `Evidence.build(...)` instead of `build_evidence(...)`;
- `@property` for derived values.

## Errors

Python and exception-mapping frameworks: one root `AppError(status, message)` per app, with a subclass per case (`JobNotFoundError` with status 404). Services raise. One global handler maps every `AppError` to a shared response format. Routes never catch. Nothing catches an error just to rethrow or wrap it.

TypeScript with `better-result`: errors are `TaggedError` classes in `errors/`, one per file, returned in a `Result`. Services return them; the route, handler, or tool maps each one with `matchError`. See `coding-standards/references/better-result.md`.

## Schema

Provides runtime validation for input, output, configuration, or external responses.

With Zod, infer TypeScript types from schemas:

```ts
export const TicketSchema = z.object({
  key: z.string(),
});

export type Ticket = z.infer<typeof TicketSchema>;
```

Create `types.ts` only for substantial internal types that are not derived from runtime schemas.

## Persistence model

Colocate persistence models with the owning feature by default.

Use a central `db/` or schema directory when the ORM requires centralized discovery, schema generation, or migrations.

Defaults for Postgres tables the app owns:

- **IDs:** UUIDv7, generated by the app with a monotonic generator, as the primary key; order by `id`. Not `bigserial` plus a separate id. Read a generated id back with `returning` instead of passing it in.
- **Schema:** the app's tables, and its migrations log, live in a dedicated Postgres schema, never `public`, so migration tools never see other libraries' tables.
- **Shape:** one row per record you query (one row per message), with columns for what you filter, join, or search, and a JSON column only for the exact variable payload. Group rows with a foreign key on the child (`messages.turn_id`), not an id array on the parent.
- **Search:** full-text search uses a stored generated `tsvector` column with a GIN index.
- **Migrations:** generated as reviewable SQL, committed, and applied at startup under a Postgres advisory lock so replicas do not race.
- **Retention and limits:** add a purge job, a cap, or a clipped column only when someone asks for it.

## Platform

Use `platform/` for process-specific plumbing:

- lifecycle management;
- logging setup;
- middleware;
- transport error mapping;
- environment loading.

Do not put business behavior in `platform/`.