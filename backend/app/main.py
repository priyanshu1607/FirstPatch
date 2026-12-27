import asyncio
import os
from time import monotonic
from typing import Annotated

import httpx
from fastapi import FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

from .discovery import search
from .profile import scan


class ProfileInput(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}$")]


def error(message, status=400):
    return JSONResponse({"error": message}, status, headers={"Cache-Control": "no-store"})


def create_app(transport=None):
    api = FastAPI(title="FirstPatch")
    cache = {}

    def github(timeout):
        return httpx.AsyncClient(base_url="https://api.github.com", timeout=timeout,
                                 transport=transport, headers={"User-Agent": "FirstPatch"})

    async def lookup(language):
        key = language.lower()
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
                    results = JSONResponse(await search(client, language)).body
                if cache.get(key, (None,))[0] is task:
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
        return error("Enter one language")

    @api.get("/health")
    async def health():
        return {"status": "ok"}

    @api.get("/issues")
    async def issues(request: Request, language: Annotated[str, Query(pattern=r"^[a-zA-Z0-9+#.-]{1,32}$")]):
        if len(request.query_params.getlist("language")) != 1:
            return error("Enter one language")
        try:
            return Response(await lookup(language), media_type="application/json")
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            return error("GitHub search unavailable", 502)

    @api.post("/profile")
    async def profile(body: ProfileInput, response: Response):
        response.headers["Cache-Control"] = "no-store"
        try:
            async with github(8) as client:
                return await scan(client, body.username)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 404:
                return error("GitHub user not found.", 404)
            return error("GitHub unavailable or rate limited. Try again later.", 502)

    return api


app = create_app()
