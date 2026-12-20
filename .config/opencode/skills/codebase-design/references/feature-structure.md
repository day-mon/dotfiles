# Feature Structure (Levels 1 & 2)

## Level 1: simple package

Use for a small application with roughly five or fewer features and no independent workspace units.

```text
src/
├── main.ts
├── config.ts
├── ticket-analysis.ts
└── jobs.ts
tests/
├── ticket-analysis.test.ts
└── jobs.test.ts
```

A route, schema, and operation may remain in one file while the file is cohesive and easy to navigate.

Do not create feature folders, repositories, interfaces, or dependency containers preemptively.

## Level 2: layered package

Use when the application has several features or one feature has multiple meaningful responsibilities.

### Placement table

Every file maps to exactly one row. If a file fits no row, the design is wrong.

| Code | Goes in |
|---|---|
| HTTP route + its schemas and errors | `api/v1/<resource>/` |
| Job / cron / consumer entrypoint (thin: calls one service) | `jobs/<domain>.py` |
| Talks to an external HTTP API, including model providers and their failover | `clients/<name>` (or `integrations/<name>` when the repo already uses that name; pick one) |
| Reads or writes a database (ours or a warehouse like StarRocks) | `repositories/<thing>_repository.py`, one per table or source |
| Business operation (called by a route or a job) | `services/<thing>_service.py`, one cohesive operation per class |
| Model agent (one per file, shared setup in a base class) | `agents/<name>.py` + `agents/base.py` |
| DI wiring for HTTP | `Depends` aliases beside the routes that use them |
| DI wiring for workers / CLI (no framework DI) | `container` + `providers/` (Dishka) |
| Config, logging, error handlers, lifecycle | `core/` or `platform/` (app-only, never a package) |
| TS formatting/parse helpers | `lib/<topic>.ts` |

```text
src/
├── api/
│   └── v1/
│       └── jobs/
│           ├── routes.py
│           ├── schemas.py
│           └── errors.py
├── jobs/
│   └── jira_poll.py
├── services/
│   ├── jira_poller.py
│   ├── queue_service.py
│   └── job_control_service.py
├── repositories/
│   ├── poll_repository.py
│   └── queue_job_repository.py
├── clients/
│   ├── search.py
│   └── jira/
│       ├── client.py
│       ├── schemas.py
│       └── fixture.py
├── providers/
├── container.py
├── core/
│   ├── config.py
│   ├── errors.py
│   └── logging.py
└── main.py
tests/
└── (mirrors src/)
```

- One service, client, or repository class per file.
- Name each file for what its class does: `<thing>_service.py`, `<thing>_repository.py`. Never two files with the same name (`service.py`, `repository.py`): they are indistinguishable in editor tabs, stack traces, and search.
- Keep a module's schemas together in one `schemas` file. Don't split them per class.
- Tests go in `tests/`, mirroring `src/`. They are never colocated.

### TypeScript file names

Name each file `<name>.<role>.ts`, so the role is visible in tabs, search, and stack traces:

| Role | Suffix | Example |
|---|---|---|
| External API client | `.client.ts` | `jira.client.ts`, `loki.client.ts` |
| Persistence | `.repository.ts` | `conversation.repository.ts` |
| Business operation | `.service.ts` | `auto-respond.service.ts` |
| Transport or bot handler | `.handler.ts` | `approval.handler.ts` |
| Tagged error, one class per file in `errors/` | `.error.ts` | `state-store.error.ts` |
| Agent tool set | `.toolset.ts` | `jira.toolset.ts` |
| Agent skill definition | `.skill.ts` | `oncall-investigation.skill.ts` |

Union types of errors sit beside the classes without a role suffix (`errors/turn-failure.ts`).

### No one-off files

- A small contract that one module owns joins that module (an observer interface lives in `turn.ts` with the turn types, not in its own file).
- Two or more files about one capability become a folder (`skills/`, `tools/`, `models/`), the way `clients/jira/` groups the Jira client and its mapping.
- Types used by several layers (schemas the UI, clients, and agent all read) go in `types/`.
- A folder name is singular when the app has one of the thing (`agent/` for one agent) and plural when it has several.
- Settings that are not secrets and belong to the code (an ordered model list) live beside the code that uses them, not in env.

### Feature contents

A feature may contain:

- `routes.ts` for HTTP delivery;
- `command.ts` for CLI delivery;
- `consumer.ts` or `worker.ts` for queued delivery;
- `service.ts` for business orchestration;
- `schemas.ts` for runtime validation;
- `repository.ts` for persistence;
- feature-specific mappers.

These are options, not mandatory slots. Create only the files the feature needs.

## Framework deference

Defer to strong framework conventions in Next.js, NestJS, tRPC, FastAPI, Rails, or Django.

If most of the repository already follows a consistent structure, recommend targeted changes instead of a full reorganization.

## Cross-feature dependencies

Features should not import another feature's internal files.

Prefer, in order:

1. Compose both features at the application root.
2. Depend on an explicit public feature API when the direction is stable.
3. Extract stable shared product behavior into a shared package.
4. Use an event when asynchronous decoupling has real value.

Do not introduce an event bus merely to avoid a direct function call.

## Grouping directories

No grab-bag `utils/`, `helpers/`, or `common/`. In TypeScript, `lib/` is fine when every file in it is named by topic (`lib/fmt.ts`, `lib/dates.ts`). Name shared code after the capability it provides.

Layers point one way, enforced by import-linter:
`container → providers → jobs → services → repositories → clients`.

Repositories never import API request or response schemas. They return rows, or dataclasses they own (filters, row bundles), and the service maps those to the response (`JobOut.from_row`). Name folders in the contract, not individual files, so a new file is covered the day it is added; after writing a contract, break it once to prove it fires.

## When to add a layer

Start flat. Add structure when one of these happens, not before.

| Trigger | Add |
|---|---|
| a second service reuses a query, or a transaction needs one owner | `repositories/<thing>_repository.py` |
| a route does more than parse, call, and return, or a job needs the same operation | `services/<thing>_service.py` |
| a folder passes about 10 to 15 files | domain subfolders inside that layer (`services/jobs/`) |
| a second runtime (worker, CLI) needs the same code | a package under `packages/` (see `workspace-packages.md`) |
| a boundary appears | an import-linter contract, the same day |

A repository starts in the runtime that uses it. When the other runtime touches the same table, move it into a shared package; a shared package never imports an app, so it returns rows and never an app's schemas.

## Splitting into separate apps

Split by data ownership, not role: whatever reads or writes the same database deploys
together. Stateless compute (LLM agents, rendering) can move to its own service called
over HTTP. The caller keeps orchestration (source checks, retries, persistence); the
service only computes (workflow/activity separation).

When separately built apps share contract models, one app owns the package and the other
vendors a copy. A sync script copies it, and a drift test in *both* apps fails when they
differ.

## Dependency design

Depend on concrete classes by default.

Introduce an interface when:

- real and fake implementations exist;
- multiple production implementations exist;
- a package boundary needs a stable contract;
- the dependency is volatile or externally owned;
- tests require meaningful substitution.

Do not create one interface for every class.

A small value type that two layers need (an actor, a page target) is one concrete type in the lower layer. Do not mirror it with a Protocol in the upper layer: a Protocol duplicates the shape and drifts. It earns its place only with a fake, or across a boundary that forbids the import (API and worker).

When a fake exists, run the same contract tests against both implementations. A fake without contract tests will drift.

## Composition

Select implementations and build the object graph in the app's DI container, never inside packages.

```python
class JiraProvider(Provider):
    @provide(scope=Scope.APP)
    async def jira(self, settings: Settings) -> AsyncIterator[JiraClient]:
        async with JiraClient.create(settings.jira) as client:
            yield client
```

Prefer constructor injection. Inject repositories into services through the constructor even when they hold no state, and never build a collaborator inside a method. Use the framework's DI whenever it exists (NestJS modules, FastAPI `Depends`); never add Dishka to an HTTP app. Use Dishka only where the framework's DI can't reach: job workers, CLI commands, cron entrypoints. Build objects with a `create()` classmethod or static method on the class. Do not write `build_x()`, `open_resources()`, or `createX()` free functions; the small functions `Depends` requires are the one exception.

Swap real and fake implementations by injecting them. A job never branches on "offline" mode: there is one job, and the injected dependency is either the fake or the real one.