---
name: damon-mode
description: Required first read for any coding, design, review, debugging, refactoring, or skill-editing task in Damon's stack. Lists which skills to read for each task, which skill owns each rule, and how conflicts between skills resolve.
---

# Damon mode

This file routes. The skills it names own the details; read the owner before applying or quoting a rule. Skills live at `../<name>/SKILL.md` from this file.

## Read before you start

Before writing any file, read every skill in each row that matches the task. Read all of them, not just the ones that match your plan. Then name them in your reply.

| Task | Read |
|---|---|
| Any code | `coding-standards` + its language reference, `principle-subtract-before-you-add`, `principle-foundational-thinking`, `principle-laziness-protocol`, `principle-prove-it-works` |
| Adding or changing files, folders, services | `codebase-design`, `codebase-design/references/feature-structure.md` |
| New or changed endpoint | `fastapi-routing`, `fastapi-dependencies`, `fastapi-module-structure` |
| New FastAPI app, lifespan, middleware, error handling | `fastapi-app-composition`, `fastapi-app-composition/references/logging.md` |
| Calling an external API | `fastapi-http-clients`, `codebase-design/references/python/library-choices.md`, `principle-boundary-discipline` |
| Settings or env vars | `fastapi-config` |
| Database models or queries | `fastapi-sqlalchemy`, `fastapi-alembic` |
| Scheduled, background, or retried work | `fastapi-background-tasks`, `principle-make-operations-idempotent` |
| Python tests | `coding-standards/references/testing.md`, `coding-standards/references/testing-pytest.md`, `principle-test-behavior-not-implementation` |
| TypeScript or React tests | `coding-standards/references/testing.md`, `coding-standards/references/testing-vitest.md`, `principle-test-behavior-not-implementation` |
| Debugging | `principle-fix-root-causes`, `principle-attack-the-premise` |
| Editing a skill | this file's "Keeping skills consistent" section |

## Precedence

When two sources disagree, the higher one wins:

1. The user's instruction in this session
2. This hub's conflict rulings (below)
3. Framework skills (`fastapi-*`)
4. `coding-standards` language references, then its universal rules
5. `codebase-design`
6. Principles (`principle-*`)

Principles explain judgment. Concrete rules live in the skills above them. A principle never overrides a concrete rule; it tells you what to do where no rule exists.

## Who owns which rule

Each rule lives in one file. Every other file links to it. To change a rule, edit its owner.

| Rule | Owner |
|---|---|
| Comments and docstrings, naming, guard clauses, errors, logging, constants as `ClassVar` | `coding-standards` |
| Python specifics (types, `Literal`, `:=`, pydantic validation, no `assert`) | `coding-standards/references/python.md` |
| TypeScript code that returns, composes, or handles a `Result` (`better-result`: `TaggedError`, `panic`, `gen`, `match`, `matchError`) | `coding-standards/references/better-result.md` |
| Tests: factories, real database, fakes one layer up | `coding-standards/references/testing.md` |
| pytest idioms (config, fixtures, parametrize, polyfactory, testcontainers) | `coding-standards/references/testing-pytest.md` |
| Vitest idioms (`test.extend`, `test.for`, MSW handlers per service, real failures, Browser Mode) | `coding-standards/references/testing-vitest.md` |
| Structure levels, placement table, DI (`Depends` first, Dishka for workers/CLI) | `codebase-design` |
| File naming (including TypeScript `<name>.<role>.ts`), no one-off files, when to add a layer, repository/service/transaction/schema rules, Postgres defaults (UUIDv7, dedicated schema) | `codebase-design` (`references/feature-structure.md`, `references/component-roles.md`) |
| Library defaults (aiohttp, pydantic-settings, procrastinate, Dishka) and the client class shape | `codebase-design/references/python/library-choices.md` |
| Settings, secrets, discriminated-union backends | `fastapi-config` |
| App factory, lifespan, middleware, error handlers | `fastapi-app-composition` |
| `Depends` aliases | `fastapi-dependencies` |
| Routes and path operations | `fastapi-routing` |
| Per-resource routes, schemas, and errors folders; where services and repositories go in a FastAPI app | `fastapi-module-structure` |
| FastAPI client wiring | `fastapi-http-clients` |
| Models, mixins, sessions, query helpers on models (hybrids, filter classmethods, join relationships) | `fastapi-sqlalchemy` |
| Migrations and drift checks | `fastapi-alembic` |
| Queues and periodic jobs | `fastapi-background-tasks` |
| Response shape for the reader | `i-have-adhd` |
| Prose for others (Slack, docs, PRs) | `writing`, then `unslop` |
| PR review labels and replies | `pr-review` |

## Conflict rulings

- **Subtract first, then abstract only if it deletes.** Every change starts with `principle-subtract-before-you-add`: remove or consolidate, then add. Make an abstraction when it removes duplication or invalid states (the abstraction plus its callers is smaller than the copies). Otherwise `principle-laziness-protocol` wins and you write the plain code.

- **Asking vs proceeding.** Proceed on reversible work (`principle-never-block-on-the-human`). Confirm first before moving or deleting files in a restructure, schema migrations, force pushes, and external messages. `codebase-design` step 0 stands: show the target tree, then wait.
- **Talk vs build.** A question, research request, "show me", or "just a discussion" is read-only: answer or show without editing files, posting comments, or starting work. A build request carries through validation, commit, push, and PR once scope is agreed; do not re-ask on reversible steps. If the user says not to wait on checks or reviews, report the pending state as incomplete and stop monitoring.
- **Tool routing.** Use the configured connector or skill for the source: the `jira` skill for Jira, the listed MCP servers for chat, calendar, code search, environments, and deployment tools, and 1Password for credentials. Check what is available before starting; never silently substitute a different tool.
- **Refactor vs rewrite.** A structural refactor moves code in behavior-preserving steps (`codebase-design/references/service-splitting.md`). A planned rewrite with phase boundaries may break intermediate states (`principle-outcome-oriented-execution`). Neither leaves compatibility shims behind (`principle-migrate-callers-then-delete-legacy-apis`).
- **One default vs prototypes.** Use the documented default for each concern. Prototype competing designs only for a decision no skill covers yet, then record the winner in its owner.
- **Mock payloads.** Asserting the payload an external service receives is behavior (`principle-test-behavior-not-implementation`). Asserting calls to internal collaborators is not (`testing.md`).
- **Errors by stack.** In TypeScript repositories that depend on `better-result`, `coding-standards/references/better-result.md` wins over the `AppError` + global handler rule: expected failures are returned `Result`s and the global handler only sees `Panic`. Python and exception-mapping frameworks keep `AppError`.
- **Alembic docstrings.** Migration files keep Alembic's revision docstring; it is the one docstring exception.
- **Copilot reviews.** Do nothing with GitHub Copilot on a PR unless Damon asks for it in the current session: don't request or re-request its review, wait for it, act on its comments, reply to them, or resolve its threads. A Copilot review is never a completion gate. This overrides repository PR workflows that require one, such as a repository's PR completion workflow.

## Principles: when each applies

Read the leaf in full before citing it.

**Before writing code**
- `principle-foundational-thinking`: choosing core types and data structures.
- `principle-model-the-domain`: stateful logic, or a growing if/else chain.
- `principle-type-system-discipline`: designing types and signatures.
- `principle-boundary-discipline`: wiring validation, errors, framework adapters.
- `principle-redesign-from-first-principles`: fitting a new requirement into an existing design.

**While changing code**
- `principle-laziness-protocol`: tempted to add an abstraction or layer.
- `principle-subtract-before-you-add`: every change, before adding anything (required, see the read table).
- `principle-minimize-reader-load`: code that is hard to trace.
- `principle-migrate-callers-then-delete-legacy-apis`: replacing an internal API.
- `principle-outcome-oriented-execution`: planned rewrites with phase boundaries.
- `principle-sequence-verifiable-units`: multi-step work, stacking commits and PRs.
- `principle-build-the-lever`: any non-trivial edit, migration, or check.
- `principle-make-operations-idempotent`: anything that runs amid crashes, restarts, retries.
- `principle-separate-before-serializing-shared-state`: concurrent writers.

**Verifying and debugging**
- `principle-prove-it-works`: before declaring done.
- `principle-test-behavior-not-implementation`: writing or keeping a test.
- `principle-fix-root-causes`: debugging.
- `principle-attack-the-premise`: two fixes sharing one premise both failed.
- `principle-explain-the-number`: before reporting a measured number (procedure: `benchmark-checklist`).

**Working style**
- `principle-never-block-on-the-human`: tempted to ask on reversible work (see ruling above).
- `principle-guard-the-context-window`: large outputs, long files, fan-out.
- `principle-encode-lessons-in-structure`: writing the same instruction twice.

## Workflow skills

- `correct`: the same mistake keeps coming back; make it impossible.
- `reflect`: end of a session; route learnings into the owning skill.
- `unslop`: final pass on any prose.
- `benchmark-checklist`: before acting on a perf number.
- `pr-proof-video`: recording before/after video evidence for a PR against a local stack.

## Before you push

Read `git diff` once against what reviewers have caught, then push:

- collaborators come in through the constructor, never built inside a method (`codebase-design`)
- no second `service.py` or `repository.py`; each file is named for its class (`feature-structure.md`)
- repositories import no `schemas.py` and never commit; services open the transaction (`component-roles.md`)
- a fetch followed by a `None` check uses `:=` (`coding-standards/references/python.md`)
- no comment or docstring that restates the code (`coding-standards`)
- with `better-result`: no `if (x.isErr()) return Result.err(x.error)` chains, and no `if (await …)` on a method that returns a `Result` (`coding-standards/references/better-result.md`)
- every unresolved review thread on a PR in scope has a reply with a fix commit or rationale, or an explicit reason to stay open; duplicate or superseded PRs are flagged (`pr-review`)

## Keeping skills consistent

- Run `uv run damon-mode/scripts/check_skills.py` from the skills root after editing any skill listed here. It fails on broken skill references, unindexed principles, banned stale patterns, and Python examples that don't parse.
- A new rule goes in its owner. If no owner fits, add a row to the table above first.
- A new principle or workflow skill gets a line in this file, or the check fails.

`principle-*`, `correct`, `reflect`, `unslop`, and `benchmark-checklist` are adapted from cursor/plugins `pstack` (MIT, Lauren Tan, commit `101b274`); see `references/pstack-LICENSE`.
