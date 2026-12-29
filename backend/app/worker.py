import asyncio
import logging
import os
import re

from celery import Celery
import httpx
from redis import Redis
from sqlalchemy.exc import SQLAlchemyError

from .discovery import search, limited, retry_seconds
from .index import publish, read

broker = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/1")
app = Celery("firstpatch", broker=broker, backend=broker)
app.conf.update(
    task_default_queue="firstpatch",
    result_expires=300,
    accept_content=["json"],
    worker_prefetch_multiplier=1,
    broker_connection_timeout=3,
)
redis = Redis.from_url(broker, socket_timeout=2, socket_connect_timeout=2)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger(__name__)


@app.task(name="firstpatch.ping")
def ping():
    return "pong"


def enqueue(language):
    key = "fp:queued:" + language.lower()
    if not redis.set(key, 1, nx=True, ex=300):
        return False
    try:
        refresh.apply_async(args=[language.lower()], expires=290, retry=False)
    except Exception:
        redis.delete(key)
        raise
    return True


async def collect(language):
    calls = 0

    async def count(request):
        nonlocal calls
        calls += 1

    headers = {"User-Agent": "FirstPatch"}
    if token := os.getenv("GITHUB_TOKEN"):
        headers["Authorization"] = "Bearer " + token
    try:
        async with httpx.AsyncClient(
            base_url="https://api.github.com",
            timeout=10,
            headers=headers,
            event_hooks={"request": [count]},
        ) as client:
            return await search(client, language, True)
    finally:
        log.info("Public discovery calls this attempt: %d", calls)


@app.task(
    bind=True,
    name="firstpatch.refresh",
    max_retries=3,
    acks_late=True,
    ignore_result=True,
)
def refresh(self, language):
    if not re.fullmatch(r"[a-zA-Z0-9+#.-]{1,32}", language):
        return
    lock = redis.lock("fp:refresh:" + language.lower(), timeout=150, blocking=False)
    if not lock.acquire():
        return
    delay = 30 * 2**self.request.retries
    try:
        old = read(language)
        if old and not old["stale"]:
            return
        wait = redis.ttl("fp:quota")
        if wait > 0:
            raise self.retry(countdown=wait + 1, expires=wait + 300)
        try:
            data = asyncio.run(collect(language))
            if publish(language, data):
                return
            if data.get("rateLimited"):
                delay = max(delay, data.get("retryAfterSeconds", 60))
                redis.set("fp:quota", 1, ex=delay)
        except httpx.HTTPStatusError as exc:
            if limited(exc.response):
                delay = max(delay, retry_seconds(exc.response) or 60)
                redis.set("fp:quota", 1, ex=delay)
            elif exc.response.status_code < 500:
                return
        raise self.retry(countdown=delay, expires=delay + 300)
    except (httpx.RequestError, SQLAlchemyError):
        raise self.retry(countdown=delay, expires=delay + 300)
    finally:
        if lock.owned():
            lock.release()


@app.task(name="firstpatch.schedule", ignore_result=True)
def schedule():
    for language in os.getenv("INDEX_LANGUAGES", "").split(","):
        if re.fullmatch(r"[a-zA-Z0-9+#.-]{1,32}", language.strip()):
            enqueue(language.strip())


if os.getenv("INDEX_ENABLED") == "1" and os.getenv("INDEX_LANGUAGES"):
    app.conf.beat_schedule = {
        "refresh-public": {"task": "firstpatch.schedule", "schedule": 900.0}
    }
