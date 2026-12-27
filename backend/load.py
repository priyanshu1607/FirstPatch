"""Run the original Node HTTP client against an isolated local fixture server."""
import asyncio
import socket
from pathlib import Path

import httpx
import uvicorn

from app.main import create_app


def fixture(request):
    if request.url.path == "/search/repositories":
        language = request.url.params["q"].split()[0].split(":")[1]
        return httpx.Response(200, json={"items":[{"full_name":"example/"+language.replace("+","plus"),"stargazers_count":10}]})
    language = request.url.params["q"].split("repo:example/")[1]
    repo = language
    language = language.replace("plus","+")
    return httpx.Response(200, json={"items":[
        dict(title=f"{language} task {i}", created_at="2026-01-01", comments=0,
             html_url=f"https://github.com/example/{repo}/issues/{i+1}") for i in range(10)]})


async def main():
    app = create_app(transport=httpx.MockTransport(fixture))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if task.done():
                    await task
                    raise RuntimeError("Fixture server stopped")
                await asyncio.sleep(0.01)
            client = await asyncio.create_subprocess_exec("node", str(Path(__file__).with_suffix(".mjs")),
                                                          str(sock.getsockname()[1]))
            return await client.wait()
        finally:
            server.should_exit = True
            await task


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
