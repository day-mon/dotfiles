---
name: fastapi-module-structure
description: The layered module layout for FastAPI services. Per-resource api/v<n>/<resource>/ folders hold only routes.py, schemas.py, and errors.py; services live in a flat services/<thing>_service.py and repositories in repositories/<thing>_repository.py. Thin route controllers delegate to services, with two-level router aggregation. Use when scaffolding a new FastAPI API resource or organizing endpoints, services, repositories, schemas, and internal types.
---

# FastAPI module structure

Organize the API in layers. A resource folder holds only transport: routes, schemas, and
errors. Business logic lives in flat `services/` and `repositories/` folders that routes import
when they need them. Routes stay thin and delegate to a service class.

A small project does not need these folders yet. Start flat and add each layer when something
forces it (`codebase-design`: "When to add a layer").

## Layout

```
api/
├── __init__.py            # empty; aggregation happens at the version level
├── v1/
│   ├── __init__.py        # versioned router: prefix="/v1", includes resource routers
│   └── <resource>/
│       ├── __init__.py    # exports `router`
│       ├── routes.py      # APIRouter + path operations (HTTP layer)
│       ├── schemas.py     # public Pydantic request/response models
│       ├── errors.py      # AppError subclasses for this resource
│       └── types.py       # optional: internal dataclasses (never serialized)
├── services/
│   └── <thing>_service.py     # one cohesive operation per class
└── repositories/
    └── <thing>_repository.py  # queries for one table or source
```

Not every resource needs every file. A trivial `health` resource may be just `routes.py` +
`schemas.py` + `__init__.py`.

## What each file holds

- **routes.py**: `APIRouter`, the service dependency, and thin path operations. See
  `fastapi-routing`.
- **schemas.py**: `pydantic.BaseModel` HTTP contracts (the serialized shape). Public-facing
  fields only. Schemas are leaf modules: services may import them; repositories may not.
- **errors.py**: `AppError` subclasses (`PredictionNotFoundError`, status 404). The service
  raises them; the global handler maps them. Routes never catch.
- **types.py**: internal working types (`@dataclass`) shared by a resource's route and service.
  A repository's own filter and row types live in the repository module, not here.
- **services/<thing>_service.py**: a class holding injected dependencies (repositories, clients,
  settings) with `async` methods that do the work. Name the file for the operation, not the
  resource (`queue_service.py`, `job_control_service.py`); one class per file; never a second
  `service.py`. The service opens the transaction (`sessions.begin()`), applies the rules, and
  raises `AppError` subclasses. It never imports FastAPI.
- **repositories/<thing>_repository.py**: one class per table or source. Queries only: it takes
  the caller's session (per call, or bound at construction), never commits, and returns rows or
  dataclasses it owns. It never imports
  `schemas.py` (an import-linter contract enforces this; see `codebase-design`).

Constants are `ClassVar`s on the class that owns them (see `coding-standards`). A resource-level
`constants.py` exists only when several classes in the resource share the same values.

### schemas.py vs internal types

`schemas.py` is the API boundary; everything below it is internal. Upstream payloads are parsed
by the client's pydantic models (see `fastapi-http-clients`), never by indexing dicts. A
repository returns rows; the service maps them into the response schema with an `of()` or
`from_row()` classmethod on the schema. Each conversion is a method on the type that owns the
data.

```python
# types.py — internal
import dataclasses

from myapp.api.v1.games import schemas
from myapp.clients.scores import schemas as upstream


@dataclasses.dataclass(frozen=True, slots=True)
class Game:
    home: str
    away: str

    @classmethod
    def of(cls, raw: upstream.ScoreboardGame) -> "Game":
        return cls(home=raw.home_team, away=raw.away_team)

    def to_out(self) -> schemas.GameOut:
        return schemas.GameOut(home_team=self.home, away_team=self.away)
```

```python
# schemas.py — public contract
import pydantic


class GameOut(pydantic.BaseModel):
    home_team: str
    away_team: str
```

## Thin controllers delegating to a service

The route extracts parameters and calls the service. The service holds the logic and the
transaction; repositories are injected through its constructor.

```python
# services/prediction_service.py
class PredictionService:
    def __init__(self, repository: PredictionRepository) -> None:
        self.repository = repository

    async def get(self, prediction_id: int) -> types.Prediction: ...
```

```python
# routes.py
import typing
import fastapi
from myapp.api.repositories.prediction_repository import PredictionRepository
from myapp.api.services.prediction_service import PredictionService
from myapp.core.dependencies.database import Session

router = fastapi.APIRouter(prefix="/predictions", tags=["predictions"])

def get_service(session: Session) -> PredictionService:
    return PredictionService(PredictionRepository(session))

ServiceDep = typing.Annotated[PredictionService, fastapi.Depends(get_service)]

@router.get("/{prediction_id}")
async def get_prediction(
    prediction_id: typing.Annotated[int, fastapi.Path(ge=1)],
    svc: ServiceDep,
) -> schemas.PredictionOut:
    return await svc.get(prediction_id)
```

Services that need long-lived dependencies (HTTP clients, ML models) can instead be constructed
once in the lifespan and stored on `app.state`, then read by `get_service`. See
`fastapi-app-composition`.

## Router aggregation (two levels)

Each resource `__init__.py` exports its router:

```python
# api/v1/predictions/__init__.py
from myapp.api.v1.predictions.routes import router
__all__ = ["router"]
```

The version `__init__.py` aggregates them under the version prefix:

```python
# api/v1/__init__.py
from fastapi import APIRouter
from myapp.api.v1 import health, predictions

router = APIRouter(prefix="/v1")
router.include_router(health.router)
router.include_router(predictions.router)
__all__ = ["router"]
```

The app includes the version router (see `fastapi-app-composition`).

## Rules

- One folder per resource under `api/v<n>/` for transport only (routes, schemas, errors);
  services in `api/services/`, repositories in `api/repositories/`. A repository moves to a shared
  package once a second runtime touches its table (`codebase-design`).
- Name files for what the class does: `<thing>_service.py`, `<thing>_repository.py`. Never a
  second `service.py` or `repository.py`.
- Constants are `ClassVar`s on their owner; `constants.py` only for values several classes share.
- `schemas.py` = Pydantic HTTP contracts; `types.py` = internal dataclasses. Never return a
  `types.py` object straight to the client unless it matches a declared schema.
- Routes are thin: extract params, call the service, return.
- Services are classes that receive dependencies through the constructor, including stateless
  repositories; never module-level globals, and never collaborators built inside a method.
- Services open the transaction. Repositories never commit and never import `schemas.py`.
- Resource `__init__.py` exports `router`; aggregate with the version prefix at `v<n>/__init__.py`.
- Do NOT use relative imports in `api/**/__init__.py`.
