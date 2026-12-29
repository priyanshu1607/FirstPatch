import base64
import pytest
from app.main import create_app
import httpx
from app.profile import scan


async def test_nested():
    calls = []

    def reply(req):
        path = req.url.path
        calls.append(path)
        if path.startswith("/users/"):
            data = [
                dict(name="demo", size=1, owner={"login": "dev"}, default_branch="main")
            ]
        elif path.endswith("/languages"):
            data = {}
        elif "/trees/" in path:
            data = {
                "tree": [
                    {"type": "blob", "path": p + "/package.json"}
                    for p in (
                        "vendor",
                        "dist",
                        "app/build",
                        "node_modules",
                        "x/y/z",
                        "app/web",
                        "site",
                        "extra",
                    )
                ]
            }
        else:
            data = dict(
                content=base64.b64encode(b'{"dependencies":{"react":"19"}}').decode(),
                size=30,
                encoding="base64",
            )
        return httpx.Response(200, json=data)

    async with httpx.AsyncClient(
        base_url="https://api.github.com", transport=httpx.MockTransport(reply)
    ) as c:
        result = await scan(c, "dev")
    assert result["sampledRepos"] == ["demo"]
    assert result["partial"]
    assert result["frameworks"] == [{"name": "React", "repos": ["demo"]}]
    assert len(calls) == 5 and calls[-2].endswith("app/web/package.json")


@pytest.mark.parametrize("limit_at", [1, 2, 3, 4])
async def test_profile_honors_secondary_quota(limit_at):
    calls = []

    def reply(req):
        calls.append(req.url.path)
        if len(calls) >= limit_at:
            return httpx.Response(
                429, headers={"Retry-After": "60", "X-RateLimit-Remaining": "50"}
            )
        repo = dict(
            name="sample",
            language="Python",
            size=2,
            owner={"login": "dev"},
            default_branch="main",
        )
        return httpx.Response(
            200,
            json=[[repo, dict(repo, name="other")], {"Python": 1}, {"tree": []}][
                len(calls) - 1
            ],
        )

    app = create_app(httpx.MockTransport(reply))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/profile", json={"username": "dev"})
    assert len(calls) == limit_at
    if limit_at == 1:
        assert response.status_code == 429 and response.headers["retry-after"] == "60"
    else:
        assert (
            response.json()["partial"]
            and response.json()["languages"][0]["name"] == "Python"
        )
