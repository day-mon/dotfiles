---
name: fastapi-sqlalchemy
description: Async SQLAlchemy 2.0 patterns for FastAPI services — a DeclarativeBase, Mapped/mapped_column typing, reusable PK/timestamp/domain column mixins, BaseRepository[M] for non-committing session helpers, relationships with lazy="selectin" and raiseload, an async engine/session-factory wired through app.state, and the get_session yield dependency. Use when defining models, mixins, repositories, relationships, hybrid properties, column expressions, or query helpers on models, or when writing or reviewing repository queries in an async SQLAlchemy service.
---

# FastAPI + async SQLAlchemy

Models are typed with `Mapped`/`mapped_column`, compose reusable mixins, and are queried through
an async session injected as a dependency.

## Declarative base and models

```python
import datetime
import typing
import sqlalchemy
import sqlalchemy.orm
from myapp.models import mixins

class Base(sqlalchemy.orm.DeclarativeBase):
    pass

class GameResult(mixins.IDMixin, mixins.TimestampMixin, Base):
    __tablename__ = "game_results"
    __table_args__ = (
        sqlalchemy.UniqueConstraint("game_id", "model_id", name="uq_game_model"),
    )

    game_id: sqlalchemy.orm.Mapped[str] = sqlalchemy.orm.mapped_column(index=True)
    date: sqlalchemy.orm.Mapped[datetime.date] = sqlalchemy.orm.mapped_column(index=True)
    home_score: sqlalchemy.orm.Mapped[int] = sqlalchemy.orm.mapped_column()
    confidence: sqlalchemy.orm.Mapped[float | None] = sqlalchemy.orm.mapped_column(nullable=True)
    kind: sqlalchemy.orm.Mapped[typing.Literal["win-loss", "over-under"]] = (
        sqlalchemy.orm.mapped_column()
    )
    model_id: sqlalchemy.orm.Mapped[int] = sqlalchemy.orm.mapped_column(
        sqlalchemy.ForeignKey("ml_models.id"), index=True
    )
```

- Always type columns as `Mapped[...]`; nullability comes from `T | None` plus `nullable=True`.
- Use `typing.Literal[...]` for closed-set string columns.
- Indexes/constraints go in `__table_args__`.

## Mixins

Compose a model from column mixins plus `Base` (put mixins before `Base`). Models stay pure schema
and query vocabulary — no session calls or commits.

```python
import datetime
import uuid
import sqlalchemy
from sqlalchemy.orm import Mapped, mapped_column

class IDMixin:
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

class BigIntIDMixin:
    id: Mapped[int] = mapped_column(sqlalchemy.BigInteger, sqlalchemy.Identity(), primary_key=True)

class UUIDPKMixin:
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid7)

class CreatedAtMixin:
    created_at: Mapped[datetime.datetime] = mapped_column(
        sqlalchemy.DateTime(timezone=True),
        server_default=sqlalchemy.func.now(),
    )

class TimestampMixin(CreatedAtMixin):
    updated_at: Mapped[datetime.datetime] = mapped_column(
        sqlalchemy.DateTime(timezone=True),
        server_default=sqlalchemy.func.now(),
        onupdate=sqlalchemy.func.now(),
    )
```

Extract repeated domain column groups (e.g., `ActorColumnsMixin` for audit columns) into the same
`models/mixins.py` module.

## BaseRepository

Put shared single-row session helpers on a generic `BaseRepository[M]` instead of a committing
model mixin. Services open `sessions.begin()` for multi-table atomic writes; repository helpers
never commit.

```python
from sqlalchemy import ColumnElement, func, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

class BaseRepository[M: Base]:
    model: type[M]

    def __init__(self, sessions: async_sessionmaker[AsyncSession], /) -> None:
        self.sessions = sessions

    async def get(self, pk: object, /) -> M | None:
        async with self.sessions() as session:
            return await session.get(self.model, pk)

    async def get_for_update(self, session: AsyncSession, pk: object, /) -> M | None:
        return await session.get(self.model, pk, with_for_update=True)

    async def exists(self, pk: object, /) -> bool:
        pk_columns = inspect(self.model).primary_key
        values = pk if isinstance(pk, tuple) else (pk,)
        conditions = [
            column == value for column, value in zip(pk_columns, values, strict=True)
        ]
        async with self.sessions() as session:
            return (
                await session.scalar(
                    select(1).select_from(self.model).where(*conditions)
                )
                is not None
            )

    async def count(self, *where: ColumnElement[bool]) -> int:
        async with self.sessions() as session:
            return (
                await session.scalar(
                    select(func.count()).select_from(self.model).where(*where)
                )
                or 0
            )

    async def count_by(
        self, column: ColumnElement[object], *where: ColumnElement[bool]
    ) -> dict[object, int]:
        async with self.sessions() as session:
            rows = await session.execute(
                select(column, func.count())
                .select_from(self.model)
                .where(*where)
                .group_by(column)
            )
            return {value: total for value, total in rows if value is not None}
```

- `exists()` runs a PK-only `select(1)` so it never triggers `lazy="selectin"` relationship queries.
- `get_for_update(session, pk)` takes the caller's transactional session so row locks participate
  in the surrounding `sessions.begin()` unit of work.
- Only single-model repositories inherit `BaseRepository[M]`. Multi-table or raw-SQL repositories
  stay plain classes.
- For small single-table services with no repository layer or multi-table transactions, the
  active-record `CRUDMixin` catalogue is in [references/crud-mixin.md](references/crud-mixin.md).

## Relationships

Type relationships with `Mapped[...]` and prefer `lazy="selectin"` for async loading (lazy
attribute access can't issue I/O under async).

```python
class GameResult(Base, ...):
    model: Mapped["MLModel"] = relationship(back_populates="game_results", lazy="selectin")

class MLModel(Base, ...):
    game_results: Mapped[list["GameResult"]] = relationship(
        back_populates="model", cascade="all, delete-orphan", lazy="selectin",
    )
```

For a value that is both a Python property and a SQL expression, use `@hybrid_property` with
`.inplace.expression`:

```python
@hybrid_property
def total_score(self) -> int:
    return self.home_score + self.away_score

@total_score.inplace.expression
@classmethod
def _total_score_expr(cls) -> sqlalchemy.ColumnElement[int]:
    return cls.home_score + cls.away_score
```

## Engine, session factory, and the session dependency

Wrap the engine and `async_sessionmaker` in a small dataclass, create it in the lifespan, and
store it on `app.state`. The `get_session` dependency opens one session per request.

```python
import dataclasses
import typing
import fastapi
import sqlalchemy.ext.asyncio as sa_async
from myapp.config.database import settings

@dataclasses.dataclass(slots=True)
class Database:
    engine: sa_async.AsyncEngine
    session_factory: sa_async.async_sessionmaker[sa_async.AsyncSession]

    async def dispose(self) -> None:
        await self.engine.dispose()

def create() -> Database:
    engine = sa_async.create_async_engine(settings.db.connection_url, echo=settings.echo)
    factory = sa_async.async_sessionmaker(engine, expire_on_commit=False)
    return Database(engine=engine, session_factory=factory)

async def get_session(
    request: fastapi.Request,
) -> typing.AsyncGenerator[sa_async.AsyncSession, None]:
    async with request.app.state.db.session_factory() as session:
        yield session

Session = typing.Annotated[sa_async.AsyncSession, fastapi.Depends(get_session)]
```

`create()` is called in the lifespan (`app.state.db = database.create()`) — see
`fastapi-app-composition`. `Session` is injected into services per `fastapi-module-structure`.
The `connection_url` comes from the discriminated-union DB settings in `fastapi-config`.

## Rules

- Type every column as `Mapped[...]` with `mapped_column(...)`; `Literal` for enums.
- Compose models from column mixins + `Base`; don't redefine `id`, timestamps, or repeated audit
  columns per model.
- Put shared single-row session helpers (`get`, `get_for_update`, `exists`, `count`, `count_by`) on
  `BaseRepository[M]`, never on committing model mixins when writes span multiple tables.
- Every non-nullable column has a value on INSERT: a `server_default`, a `default`, or a
  required constructor argument. Timestamps are `DateTime(timezone=True)` set by the database.
- Use async sessions only; relationships use `lazy="selectin"`. Suppress unused `selectin`
  relationships on read queries with `.options(raiseload(Model.rel))` (never deprecated `noload()`).
- Fan out independent read-only queries with `asyncio.gather(...)` using one `async with
  self.sessions()` per branch; never share one `AsyncSession` across concurrent coroutines.
- One engine + one `async_sessionmaker` for the app, stored on `app.state.db`.
- One session per request via the `get_session` yield dependency; never share sessions.
- Migrations are managed with Alembic — see `fastapi-alembic`.
- `expire_on_commit=False`: async sessions can't lazy-load, so expired objects break every
  read after a commit. Writes use `sessions.begin()`; reads use `sessions()`.
- Derived fields are hybrid properties, value objects are composites, ordered children use
  `ordering_list`, and tables the app doesn't own are mapped read-only — see
  [references/orm-patterns.md](references/orm-patterns.md).
- Joins, rule-naming filters, and derived columns that queries repeat live on the model
  (relationships, classmethods returning `ColumnElement[bool]`, hybrids); repositories compose
  them instead of re-deriving them — see "Query vocabulary on the model" in
  [references/orm-patterns.md](references/orm-patterns.md).
