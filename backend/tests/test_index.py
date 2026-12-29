from datetime import datetime, UTC, timedelta
import os
import pytest
from app.index import visible, publish, read

now = datetime.now(UTC)


def snapshot(age=0):
    return dict(
        fetchedAt=(now - timedelta(minutes=age)).isoformat(),
        partial=False,
        coverageLimited=True,
        items=[
            dict(
                url=f"https://github.com/o/r/issues/{i + 1}",
                repository="o/r",
                title=str(i),
                comments=0,
                stars=3,
                labels=["good first issue"],
                createdAt=(now - timedelta(days=i)).isoformat(),
            )
            for i in range(33)
        ],
    )


def test_expiry():
    assert visible(snapshot(1440), now) is None
    assert visible(snapshot(16), now)["stale"]
    assert not visible(snapshot(1), now)["stale"]
    assert len(visible(snapshot(), now)["items"]) == 31


@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL"
)
def test_db(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    from app.database import database_url, snapshots
    from app.index import engine

    with engine(database_url()).begin() as conn:
        conn.execute(snapshots.delete().where(snapshots.c.language == "test-fixture"))
    data = snapshot(16)
    publish("test-fixture", data)
    publish("TEST-FIXTURE", data)
    assert len(read("test-fixture")["items"]) == 31
    publish("test-fixture", dict(snapshot(), partial=True, items=[]))
    assert read("Test-fixture")["stale"]
    publish("test-fixture", dict(snapshot(), items=[]))
    publish("test-fixture", data)
    assert read("Test-fixture")["items"] == []


async def test_indexed_parity_and_quota(monkeypatch):
    import httpx
    from app import index
    from app.main import create_app

    monkeypatch.setenv("INDEX_ENABLED", "1")
    monkeypatch.setenv("REQUESTS_PER_MINUTE", "2")
    saved = {}
    monkeypatch.setattr(index, "lookup", lambda lang: saved.get(lang.lower()))
    monkeypatch.setattr(
        index, "store", lambda lang, data: saved.update({lang.lower(): data})
    )
    calls = []

    def respond(req):
        calls.append(req)
        return httpx.Response(200, json={"items": []})

    app = create_app(httpx.MockTransport(respond))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        a = await client.get("/candidates?language=Go")
        b = await client.get("/candidates?language=go")
        assert a.json() == b.json() == saved["go"] and len(calls) == 1
        blocked = await client.get("/candidates?language=Go")
        assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) > 0
        assert (await client.get("/health")).status_code == 200


def test_stale_refresh_and_failed_queue(monkeypatch):
    from app import worker, index

    called = []
    monkeypatch.setattr(index, "read", lambda lang: visible(snapshot(16), now))
    monkeypatch.setattr(worker, "enqueue", lambda lang: called.append(lang))
    assert index.lookup("go")["stale"] and called == ["go"]

    def fail(lang):
        raise ConnectionError()

    monkeypatch.setattr(worker, "enqueue", fail)
    assert index.lookup("go")["items"]


def test_dedup(monkeypatch):
    from app import worker

    seen = set()

    class Queue:
        def set(self, key, value, nx, ex):
            assert nx and ex > 0
            if key in seen:
                return False
            seen.add(key)
            return True

    monkeypatch.setattr(worker, "redis", Queue())
    calls = []
    monkeypatch.setattr(
        worker.refresh, "apply_async", lambda **kwargs: calls.append(kwargs)
    )
    assert worker.enqueue("Python")
    assert not worker.enqueue("PYTHON")
    assert len(calls) == 1
