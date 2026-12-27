import os

from celery import Celery

broker = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/1")
app = Celery("firstpatch", broker=broker, backend=broker)
app.conf.update(task_default_queue="firstpatch", result_expires=300, accept_content=["json"])


@app.task(name="firstpatch.ping")
def ping():
    return "pong"
