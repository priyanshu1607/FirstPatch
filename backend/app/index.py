"""One atomic public snapshot per normalized language. No profile data."""

import logging
from datetime import UTC, datetime, timedelta
from functools import lru_cache

from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from .database import database_url, snapshots

log = logging.getLogger(__name__)


@lru_cache(maxsize=2)
def engine(url):
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})


def visible(data, now):
    age = now - datetime.fromisoformat(data["fetchedAt"])
    if age >= timedelta(hours=24):
        return None
    cutoff = (now - timedelta(days=30)).date().isoformat()
    return dict(
        data,
        stale=age >= timedelta(minutes=15),
        indexed=True,
        items=[i for i in data["items"] if i["createdAt"][:10] >= cutoff],
    )


def read(language):
    with engine(database_url()).connect() as conn:
        data = conn.scalar(
            select(snapshots.c.payload).where(snapshots.c.language == language.lower())
        )
    return visible(data, datetime.now(UTC)) if data else None


def publish(language, data):
    if data["partial"]:
        return False
    stmt = insert(snapshots).values(
        language=language.lower(),
        fetched_at=datetime.fromisoformat(data["fetchedAt"]),
        payload=data,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=[snapshots.c.language],
        set_={"fetched_at": stmt.excluded.fetched_at, "payload": stmt.excluded.payload},
        where=snapshots.c.fetched_at < stmt.excluded.fetched_at,
    )
    with engine(database_url()).begin() as conn:
        conn.execute(stmt)
    return True


def lookup(language):
    try:
        data = read(language)
    except SQLAlchemyError:
        log.warning("Index read failed. Using direct discovery.")
        return None
    if data and data["stale"]:
        from .worker import enqueue

        try:
            enqueue(language)
        except Exception:
            log.warning("Refresh queue unavailable. Retaining stale snapshot.")
    return data


def store(language, data):
    try:
        publish(language, data)
    except SQLAlchemyError:
        log.warning("Index write failed. Returning direct results.")
