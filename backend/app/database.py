import os

from sqlalchemy import Column, DateTime, MetaData, Table, Text, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url

metadata = MetaData()
issues = Table(
    "issues",
    metadata,
    Column("url", Text, primary_key=True),
    Column("title", Text, nullable=False),
    Column("language", Text, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)


def database_url():
    url = make_url(
        os.getenv(
            "DATABASE_URL", "postgresql://firstpatch:local@127.0.0.1:15432/firstpatch"
        )
    )
    return url.set(drivername="postgresql+psycopg")


def issues_by_language(language: str):
    return (
        select(issues.c.title, issues.c.url)
        .where(issues.c.language == language)
        .order_by(issues.c.updated_at.desc(), issues.c.url)
        .limit(10)
    )


snapshots = Table(
    "candidate_snapshots",
    metadata,
    Column("language", Text, primary_key=True),
    Column("fetched_at", DateTime(timezone=True), nullable=False),
    Column("payload", JSONB, nullable=False),
)
