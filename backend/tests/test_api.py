import asyncio
import base64
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from app.main import create_app
from app.profile import detect


@pytest.fixture
async def api():
    calls, answers = [], []
    async def respond(request):
        calls.append(request)
        await asyncio.sleep(0)
        value = answers.pop(0)
        if isinstance(value, int):
            return httpx.Response(value, json={"message": "private details"})
        return httpx.Response(200, json=value)

    app = create_app(transport=httpx.MockTransport(respond))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        yield client, calls, answers


async def test_health(api):
    client, calls, _ = api
    assert (await client.get("/health")).json() == {"status": "ok"}
    assert not calls


@pytest.mark.parametrize("suffix", ["", "?language=", "?language=JS+is:closed",
                                    "?language=Go&language=Java", "?language="+"A"*33])
async def test_validation(api, suffix):
    client, calls, _ = api
    r = await client.get("/issues"+suffix)
    assert r.status_code == 400 and r.json() == {"error":"Enter one language"}
    assert not calls


@pytest.mark.parametrize("lang", ["C++", "C#", "Objective-C", "Python", "TypeScript"])
async def test_languages(api, lang):
    client, calls, answers = api
    answers.append({"items":[]})
    assert (await client.get("/issues", params={"language":lang})).json() == []
    assert calls[0].url.params["q"] == f"language:{lang} is:public archived:false fork:false good-first-issues:>0"
    assert len(calls) == 1


def issue(i, day):
    return dict(title=str(i), html_url=f"https://github.com/org/r{i}/issues/1",
                created_at=f"2026-01-{day:02}T00:00:00Z", comments=day, body="omit")


async def test_ranking(api):
    client, calls, answers = api
    repos = [dict(full_name=f"org/r{i}", stargazers_count=100 if i==0 else 80)
             for i in range(26)]
    answers.extend([{"items":repos}, {"items":[issue(i,i+1) for i in range(12)]},
                    {"items":[issue(25,20)]}])
    result = (await client.get("/issues?language=Rust")).json()
    assert len(result) == 10
    assert result[0] == dict(title="0", url=issue(0,1)["html_url"], createdAt=issue(0,1)["created_at"],
                             stars=100, comments=1)
    assert result[1]["title"] == "25"
    assert calls[0].url.params["sort"] == "stars"
    since = (datetime.now(UTC)-timedelta(days=30)).date()
    assert calls[1].url.params["q"].startswith(
        f'is:issue is:open is:public archived:false no:assignee label:"good first issue" created:>={since} repo:org/r0 ')
    assert calls[2].url.params["q"].endswith(" repo:org/r25")


async def test_cache(api, monkeypatch):
    client, calls, answers = api
    clock = [0]
    monkeypatch.setattr("app.main.monotonic", lambda: clock[0])
    answers.extend([503] + [{"items":[]}]*132)
    async def get(lang):
        return await client.get("/issues", params={"language":lang})
    failed = await get("go")
    assert failed.status_code == 502 and "private" not in failed.text
    assert all(r.status_code == 200 for r in await asyncio.gather(get("GO"),get("go"),get("Go")))
    clock[0] = 29
    await get("go")
    assert len(calls) == 2
    clock[0] = 30
    await get("go")
    assert len(calls) == 3
    for i in range(128):
        await get("Lang"+str(i))
    await get("go")
    assert len(calls) == 132


async def test_profile(api):
    client, calls, answers = api
    repo = dict(owner={"login":"dev"}, name="project", language="TypeScript", size=1,
                fork=False, private=False, archived=False)
    answers.extend([[repo,dict(repo,fork=True),dict(repo,private=True),dict(repo,archived=True),
                     dict(repo,size=0),dict(repo,owner={"login":"other"})],
                    {"TypeScript":85,"CSS":10,"HTML":5},
                    dict(encoding="base64", size=30, content=base64.b64encode(b'{"dependencies":{"react":"19"}}').decode())])
    r = await client.post("/profile",json={"username":" dev "})
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == {"sampledRepos":["project"],"login":"dev","count":1,"partial":False,
        "languages":[{"name":n,"repos":["project"]} for n in ("TypeScript","CSS")],
        "frameworks":[{"name":"React","repos":["project"]}]}
    assert all("authorization" not in req.headers for req in calls)


@pytest.mark.parametrize("payload,status", [({},400),({"action":"start"},400),
    ({"username":"a/b"},400),({"username":"dev"},404),({"username":"dev"},502)])
async def test_errors(api,payload,status):
    client,_,answers=api
    answers.append(status)
    r=await client.post("/profile",json=payload)
    assert r.status_code == status and "error" in r.json() and "private" not in r.text
    assert r.headers["cache-control"] == "no-store"


def test_frameworks():
    assert detect("requirements.txt","django>=4\n# flask")==["Django"]
    assert detect("go.mod","require github.com/gin-gonic/gin v1")==["Gin"]
