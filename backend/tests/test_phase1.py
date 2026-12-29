import asyncio
import httpx
import pytest
from app.main import create_app


def api(handler):
    app = create_app(httpx.MockTransport(handler))
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )


def repos(n):
    return {
        "items": [
            {"full_name": f"o/r{i}", "stargazers_count": 200 - i} for i in range(n)
        ]
    }


def item(repo, i):
    return {
        "title": "Task",
        "html_url": f"https://github.com/o/{repo}/issues/{i}",
        "created_at": "2026-12-21T00:00:00Z",
        "comments": 0,
        "labels": [{"name": "docs"}],
    }


route = "/candidates?language=Go"
check = "/availability?owner=o&repo=r0&number=1"


async def test_full_scan_and_cache():
    calls = []

    def respond(req):
        calls.append(req)
        data = [
            dict(repos(26), total_count=200),
            {"items": [item("r0", i) for i in range(1, 12)]},
            {"items": [item("r25", 3)] * 2},
        ][len(calls) - 1]
        return httpx.Response(200, json=data)

    async with api(respond) as c:
        a, b = await asyncio.gather(c.get(route), c.get(route.lower()))
        assert a.json() == b.json() and len(a.json()["items"]) == 12
        assert a.json()["coverageLimited"] and not a.json()["partial"]
        assert a.json()["items"][-1]["labels"] == ["docs"]
        assert (await c.get(route)).json() == a.json() and len(calls) == 3
        assert (await c.get(route + "&language=Go")).status_code == 400


@pytest.mark.parametrize(
    "responses, status",
    [
        ([repos(0)], 200),
        ([repos(1), 503], 502),
        ([429], 429),
        ([repos(1), 429], 429),
        ([repos(51), {"items": [item("r0", 1)]}, 429], 200),
        ([repos(26), 500, {"items": []}], 200),
    ],
)
async def test_limits(responses, status):
    queue = list(responses)

    def respond(req):
        result = queue.pop(0)
        if isinstance(result, int):
            return httpx.Response(
                result, headers={"Retry-After": "15"} if result == 429 else {}
            )
        return httpx.Response(200, json=result)

    async with api(respond) as c:
        r = await c.get(route)
        assert r.status_code == status and not queue
        if status == 429:
            assert r.headers["retry-after"] == "15"
        if status == 200:
            assert r.json()["partial"] == (len(responses) > 1)
            if 429 in responses:
                assert r.json()["retryAfterSeconds"] == 15
            if len(responses) > 1:
                queue.append(repos(0))
                assert not (await c.get(route)).json()["partial"]


@pytest.mark.parametrize("private", [True, False])
async def test_invisible(private, monkeypatch):
    monkeypatch.setenv("GITHUB_TOKEN", "test")

    def respond(req):
        assert "authorization" not in req.headers
        return (
            httpx.Response(200, json={"private": True})
            if private
            else httpx.Response(404)
        )

    async with api(respond) as c:
        assert (await c.get(check)).status_code == 404
        assert (await c.get(check.replace("r0", ".."))).status_code == 400


@pytest.mark.parametrize(
    "event,status",
    [([], "none"), (503, "unknown"), ("open", "open"), ("private", "unknown")],
)
async def test_evidence(event, status):
    calls = []

    def respond(req):
        calls.append(req.url.path)
        if req.url.path.endswith("/timeline"):
            if event == 503:
                return httpx.Response(503)
            payload = (
                []
                if not event
                else [
                    {
                        "event": "cross-referenced",
                        "source": {
                            "issue": {
                                "state": "open",
                                "pull_request": {},
                                "html_url": "https://github.com/o/r2/pull/8",
                            }
                        },
                    }
                ]
            )
        elif req.url.path.endswith("/issues/1"):
            payload = {"state": "closed", "assignees": [{"login": "dev"}]}
        elif req.url.path.endswith("/r2"):
            payload = {"private": event == "private"}
        elif req.url.path.endswith("/r0"):
            payload = {"private": False}
        else:
            return httpx.Response(404)
        return httpx.Response(200, json=payload)

    async with api(respond) as c:
        a, b = await asyncio.gather(c.get(check), c.get(check))
        data = a.json()
        assert data == b.json() and calls.count("/repos/o/r0") == 1
        assert data["assigned"] and data["state"] == "closed"
        assert data["guideUrl"] == "https://github.com/o/r0"
        assert data["linkedPrStatus"] == status
        assert ("r2" in data["evidenceUrl"]) == (event == "open")


async def test_null_repository_guide_and_untrusted_links():
    def respond(req):
        if req.url.path.endswith("/timeline"):
            return httpx.Response(
                200,
                json=[
                    {
                        "event": "cross-referenced",
                        "source": {
                            "issue": {
                                "state": "open",
                                "repository": None,
                                "pull_request": {},
                                "html_url": "https://github.com/o/r0/pull/33",
                            }
                        },
                    }
                ],
            )
        if req.url.path.endswith("/community/profile"):
            return httpx.Response(
                200,
                json={
                    "files": {
                        "contributing": {
                            "html_url": "https://github.com/o/r0/blob/main/CONTRIBUTING.md"
                        }
                    }
                },
            )
        return httpx.Response(200, json={"private": False, "state": "open"})

    async with api(respond) as c:
        data = (await c.get(check)).json()
        assert data["linkedPrStatus"] == "open" and data["guideUrl"].endswith(
            "CONTRIBUTING.md"
        )


@pytest.mark.parametrize(
    "code, expected", [(404, 404), (410, 404), (429, 429), (503, 502)]
)
async def test_deleted_or_error(code, expected):
    def respond(req):
        if req.url.path.endswith("/r0"):
            return httpx.Response(200, json={"private": False})
        return httpx.Response(code)

    async with api(respond) as c:
        assert (await c.get(check)).status_code == expected
