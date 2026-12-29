import asyncio
import os
from time import monotonic
from typing import Annotated

import httpx
from fastapi import FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

from . import index
from .availability import availability, Missing
from .discovery import search, limited, retry_seconds
from .profile import scan


class ProfileInput(BaseModel):
    username: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}$"
        ),
    ]


def error(message, status=400):
    return JSONResponse(
        {"error": message}, status, headers={"Cache-Control": "no-store"}
    )


def create_app(transport=None):
    api = FastAPI(title="FirstPatch")
    cache = {}
    checks = {}
    indexed = os.getenv("INDEX_ENABLED") == "1"
    budget = int(os.getenv("REQUESTS_PER_MINUTE", "0"))
    if budget > 0:
        from collections import OrderedDict

        clients = OrderedDict()

        @api.middleware("http")
        async def throttle(request, call_next):
            if request.url.path != "/health":
                key = request.client.host if request.client else "unknown"
                minute = int(monotonic() // 60)
                start, count = clients.get(key, (minute, 0))
                if start != minute:
                    count = 0
                if count >= budget:
                    response = error("Request limit reached", 429)
                    response.headers["X-FirstPatch-Limit"] = "local"
                    response.headers["Retry-After"] = str(60 - int(monotonic() % 60))
                    return response
                clients[key] = (minute, count + 1)
                clients.move_to_end(key)
                if len(clients) > 4096:
                    clients.popitem(last=False)
            return await call_next(request)

    def github(timeout):
        return httpx.AsyncClient(
            base_url="https://api.github.com",
            timeout=timeout,
            transport=transport,
            headers={"User-Agent": "FirstPatch"},
        )

    async def lookup(language, full):
        if indexed and full:
            stored = await asyncio.to_thread(index.lookup, language)
            if stored is not None:
                return JSONResponse(stored).body
        key = (language.lower(), full)
        if key in cache:
            task, expires = cache[key]
            if expires > monotonic():
                return await asyncio.shield(task)
            del cache[key]

        async def fetch():
            try:
                async with github(10) as client:
                    if token := os.getenv("GITHUB_TOKEN"):
                        client.headers["Authorization"] = f"Bearer {token}"
                    data = await search(client, language, full)
                    if indexed and full and not data["partial"]:
                        await asyncio.to_thread(index.store, language, data)
                    results = JSONResponse(data).body
                if cache.get(key, (None,))[0] is task:
                    if full and data["partial"]:
                        del cache[key]
                    else:
                        cache[key] = (task, monotonic() + 30)
                return results
            except (Exception, asyncio.CancelledError):
                if cache.get(key, (None,))[0] is task:
                    del cache[key]
                raise

        if len(cache) >= 128:
            del cache[next(iter(cache))]
        task = asyncio.create_task(fetch())
        cache[key] = (task, float("inf"))
        return await asyncio.shield(task)

    @api.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc):
        if request.url.path == "/profile":
            return error("Enter a valid GitHub username.")
        if request.url.path == "/availability":
            return error("Invalid issue coordinates")
        return error("Enter one language")

    @api.exception_handler(httpx.HTTPStatusError)
    async def upstream(request: Request, exc):
        if limited(exc.response):
            response = error("GitHub rate limit reached", 429)
            delay = retry_seconds(exc.response)
            if delay is not None:
                response.headers["Retry-After"] = str(delay)
            return response
        return error("GitHub unavailable", 502)

    @api.get("/availability")
    async def check(
        request: Request,
        owner: Annotated[str, Query(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$")],
        repo: Annotated[str, Query(pattern=r"^[a-zA-Z0-9_.-]{1,100}$")],
        number: Annotated[int, Query(gt=0)],
    ):
        if repo in (".", "..") or any(
            len(request.query_params.getlist(k)) != 1
            for k in ("owner", "repo", "number")
        ):
            return error("Invalid issue coordinates")
        key = owner.lower(), repo.lower(), number

        async def run():
            try:
                async with github(8) as client:
                    return await availability(client, owner, repo, number)
            finally:
                checks.pop(key, None)

        if key not in checks:
            checks[key] = asyncio.create_task(run())
        try:
            return JSONResponse(
                await asyncio.shield(checks[key]), headers={"Cache-Control": "no-store"}
            )
        except Missing:
            return error("Public issue not found", 404)
        except (httpx.RequestError, ValueError, KeyError, TypeError):
            return error("Issue check unavailable", 502)

    @api.get("/health")
    async def health():
        return {"status": "ok"}

    @api.get("/candidates")
    @api.get("/issues")
    async def issues(
        request: Request,
        language: Annotated[str, Query(pattern=r"^[a-zA-Z0-9+#.-]{1,32}$")],
    ):
        if len(request.query_params.getlist("language")) != 1:
            return error("Enter one language")
        try:
            return Response(
                await lookup(language, request.url.path == "/candidates"),
                media_type="application/json",
            )
        except httpx.HTTPStatusError:
            if request.url.path == "/candidates":
                raise
            return error("GitHub search unavailable", 502)
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            return error("GitHub search unavailable", 502)

    @api.post("/profile")
    async def profile(body: ProfileInput, response: Response):
        response.headers["Cache-Control"] = "no-store"
        try:
            async with github(8) as client:
                return await scan(client, body.username)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            if isinstance(exc, httpx.HTTPStatusError) and limited(exc.response):
                raise
            if (
                isinstance(exc, httpx.HTTPStatusError)
                and exc.response.status_code == 404
            ):
                return error("GitHub user not found.", 404)
            return error("GitHub unavailable or rate limited. Try again later.", 502)

    return api


app = create_app()
