# ORM patterns

Reference for `fastapi-sqlalchemy`. SQLAlchemy 2.x.

## Contents
- Query vocabulary on the model
- Hybrid properties (and `correlate_except`)
- Composites for value objects
- Ordered children and association proxies
- Tables the app doesn't own
- Postgres specifics
- Async query performance
- Type-checker gotchas

## Query vocabulary on the model

Repositories compose queries; models own the words they are composed from. Before writing a
join, filter, or derived column in a repository, check the model for one, and add it there
when a second query needs it or when it names a domain rule.

| Repeated in a repository | On the model |
| --- | --- |
| A derived value read in queries and on loaded rows | `@hybrid_property` with an `.inplace.expression` |
| A filter that names a rule (`observations > 0`, "supports this gap") | `@classmethod` returning `ColumnElement[bool]`, taking parameters when the rule has them |
| A hand-written `.join(Other, Other.fk == Model.id)` | A relationship, `viewonly=True` and `lazy="raise"` when it exists only for joining |
| A correlated lookup re-joined in several queries | A hybrid on the model that owns it; select `Model.hybrid` instead of re-joining |
| A child-collection test (`topics.any(...)`) | `@classmethod def has_topic(cls, key)` |

```python
class DocumentationGroup(Base):
    stats: Mapped["GroupStats"] = relationship(
        primaryjoin="GroupStats.group_id == DocumentationGroup.id",
        foreign_keys="GroupStats.group_id",
        viewonly=True,
        lazy="raise",  # for .join(DocumentationGroup.stats) only; never loaded
    )

    @classmethod
    def has_topic(cls, key: str, /) -> ColumnElement[bool]:
        return cls.topics.any(GroupTopic.key == key)

class GroupMember(Base):
    @classmethod
    def supporting_in(cls, group_ids: list[str], /) -> ColumnElement[bool]:
        return and_(cls.group_id.in_(group_ids), cls.supporting)

# The repository then reads as the rule it applies:
select(DocumentationGroup).join(DocumentationGroup.stats).where(
    GroupStats.has_evidence(), DocumentationGroup.has_topic(topic)
)
```

- A filter with no Python-side use is a classmethod, not a hybrid: a hybrid's class-level
  type (`_HybridClassLevelAccessor`) doesn't fit `list[ColumnElement[bool]]` for type checkers.
- Shared columns and their query helpers across models go in a mixin (see the main skill);
  rule-specific helpers stay on the one model they describe.
- A hybrid that reads another table uses a `correlate_except` scalar subquery (below), so it
  works whether or not the outer query already joins that table.

## Hybrid properties

A derived field works on a loaded object and inside a query. Use the `inplace` form.

```python
from sqlalchemy import ColumnElement, case, select
from sqlalchemy.ext.hybrid import hybrid_property

class Run(Base):
    @hybrid_property
    def status(self) -> str:
        if self.outcome is not None:
            return "completed"
        return JOB_STATUS.get(self.job.status, "unavailable") if self.job else "unavailable"

    @status.inplace.expression
    @classmethod
    def _status_expression(cls) -> ColumnElement[str]:
        job_status = (
            select(Job.status)
            .where(Job.id == cls.job_id)
            .correlate_except(Job)
            .scalar_subquery()
        )
        return case(
            (cls.outcome.is_not(None), "completed"),
            *((job_status == key, value) for key, value in JOB_STATUS.items()),
            else_="unavailable",
        )
```

- **Every scalar subquery in a hybrid needs `.correlate_except(Inner)`.** Without it, a query
  that doesn't otherwise select `cls` (a `GROUP BY` facet, a count) puts `cls` in the
  subquery's own `FROM`, and Postgres fails with "more than one row returned by a subquery".
- Test each hybrid by selecting it in SQL and reading it off a loaded row for the same record;
  the values must match.

## Composites for value objects

Several columns that only make sense together become one attribute.

```python
from dataclasses import dataclass
from sqlalchemy.orm import Mapped, composite, mapped_column

@dataclass(frozen=True, slots=True)
class PageTarget:
    kind: str
    page_id: str | None

class Finding(Base):
    target: Mapped[PageTarget] = composite(
        mapped_column("target_kind", String(16)),
        mapped_column("target_page_id", String(32)),
    )

select(Finding).where(Finding.target == PageTarget("existing_page", "131"))
```

Give the dataclass `of(contract)` / `to_contract()` methods when it mirrors an API model.

## Ordered children and association proxies

```python
from sqlalchemy.ext.associationproxy import AssociationProxy, association_proxy
from sqlalchemy.ext.orderinglist import ordering_list

class Finding(Base):
    topics: Mapped[list[FindingTopic]] = relationship(
        order_by=FindingTopic.position,
        collection_class=ordering_list("position"),
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    topic_keys: AssociationProxy[list[str]] = association_proxy(
        "topics", "key", creator=lambda key: FindingTopic(key=key)
    )
```

`ordering_list` fills `position` on assignment; replace the whole list
(`finding.topics = [...]`) rather than mutating it item by item.

## Tables the app doesn't own

Map only the columns you read, read-only, and keep them out of migrations.

```python
EXTERNAL = {"schema": "public", "info": {"external": True}}

class QueueJob(Base):
    __tablename__ = "jobs"
    __table_args__ = EXTERNAL
    status: Mapped[str] = mapped_column(ENUM(..., name="job_status", schema="public", create_type=False))
```

- `ENUM(..., create_type=False, schema=...)` reuses the existing database type.
- Relationships to them use `viewonly=True`.
- Alembic skips them with `include_object` (see `fastapi-alembic`).
- Declaring them lets the app's foreign keys resolve and lets queries join on them.

## Postgres specifics

- Latest row per key: `select(M).ext(postgresql.distinct_on(M.key)).order_by(M.key, M.at.desc())`
  (`.distinct(col)` is deprecated). Wrap it with `aliased(M, subquery)` to filter the result.
- Claims: `.with_for_update(skip_locked=True)` so concurrent workers take disjoint rows.
- Upserts: `postgresql.insert(M).on_conflict_do_nothing()` /
  `.on_conflict_do_update(index_elements=[...], set_={...})`.
- Filtered aggregates: `func.count(distinct(M.col)).filter(M.role == "support")`.
- Prefix search: `col.istartswith(value, autoescape=True)` so `%` and `_` are literal.

## Async query performance

- **Suppress unused `selectin` loads with `raiseload()`**, not `noload()` (deprecated in
  SQLAlchemy 2.1). `raiseload()` skips the extra query and fails loudly if a caller unexpectedly
  accesses the relationship:

```python
from sqlalchemy import select
from sqlalchemy.orm import raiseload

stmt = select(DocumentationGroup).options(raiseload(DocumentationGroup.members))
```

- **Parallelize independent read-only queries with separate sessions.** An `AsyncSession` is not
  safe for concurrent coroutines, so each branch of `asyncio.gather` opens its own session from
  `async_sessionmaker` (which `BaseRepository.count_by` does for you):

```python
import asyncio

async def facets(self) -> tuple[dict[object, int], dict[object, int]]:
    return await asyncio.gather(
        self.count_by(DocumentationGroup.status),
        self.count_by(DocumentationGroup.proposed_change),
    )
```

- **Batch writes and skip empty `IN` queries.** Guard empty ID lists before querying (`if not ids:
  return {}`), replace per-row `INSERT`/`UPDATE` loops with bulk `values([...])` or `unnest(...)`,
  and use `select(1)` for PK existence checks (`BaseRepository.exists`).

## Type-checker gotchas

- Columns inherited from a mixin aren't visible as `update(M).values(col=...)` keywords to
  pyright/pyrefly. Use `values({M.col: value})`.
- Annotate select builders with the row type (`Select[str, int]`) instead of `Select[Any]`.
