# FirstPatch

A Chrome extension for discovering open, unassigned GitHub issues labeled "good first issue" by repository language. Search starts with up to 100 public, non-archived, non-fork repositories in the selected language with good first issues, ordered by stars. It checks groups of 25 repositories for up to 100 recent matches per group, starting 30 days ago (UTC). It returns up to 10 issues by repository stars, newest first for ties. Searches can return fewer results when recent openings are scarce.

## Quick start on Windows

Install Docker Desktop with Linux containers and Node.js 24+ with npm. From PowerShell run

    Set-Location E:\FirstPatch
    npx.cmd pnpm@10.34.10 install --frozen-lockfile
    docker compose up -d --build
    npx.cmd pnpm@10.34.10 --filter frontend build

In chrome://extensions enable Developer mode, choose Load unpacked and select frontend\.output\chrome-mv3. Existing installs can keep their profiles and API address. The dev script starts Compose and WXT.

## Local development

The Python backend uses uv and Python 3.13 or 3.14. Docker includes its own Python. To run just the API locally, stop the Compose API first and run

    uv sync --directory backend --locked
    uv run --directory backend --locked uvicorn app.main:app --port 3000 --reload

Run npx.cmd pnpm@10.34.10 test for Vitest and pytest. The build script builds the extension and Docker images. After changing pyproject.toml, update uv.lock and regenerate the Docker install list from backend/ with uv export --frozen --no-dev --no-emit-project --no-hashes -o requirements.txt.

## API

- GET http://127.0.0.1:3000/health checks the API process.
- GET http://127.0.0.1:3000/issues?language=Python returns title, URL, repository stars, opening timestamp (createdAt) and comment count (comments). Encode plus signs and hashes in language names.

Anonymous GitHub searches are rate limited. Optionally set GITHUB_TOKEN in the backend environment for public search. Keep credentials out of source control.

FastAPI serves interactive docs at http://127.0.0.1:3000/docs. Public username scans always use anonymous requests. A partial scan keeps available evidence if upstream calls fail.

## Docker and schema

The API and Celery worker share a Python image definition. Redis uses database 1 for Celery. Verify the queue with

    docker compose exec worker python -c "from app.worker import ping; print(ping.delay().get(timeout=10))"

PostgreSQL persists in the pgdata volume. Review migrations before applying them. On a fresh database run

    docker compose exec api alembic upgrade head
    docker compose exec api alembic check

For an existing Drizzle database, compare issues with backend/migrations/versions/0001_issues.py. Only if the schema already matches exactly and has no Alembic revision, baseline with alembic stamp 0001 instead of recreating the table. Development credentials are local only. Stop with docker compose down to preserve the volume.

## Current scope

FastAPI uses HTTPX to search GitHub directly. SQLAlchemy provides a parameterized lookup and Celery supports a ping task. Scheduled indexing, issue persistence and personalized ranking are future work.

## Performance and tests

Search shares concurrent requests and caches successful public results per process for 30 seconds (128 entries maximum). Run node backend/load.mjs after building to measure local HTTP with fake GitHub responses at 1, 8 and 32 concurrent clients. The root test script runs API, cache, SQL binding and popup tests offline.
PostgreSQL is available to host tools at 127.0.0.1:15432. Containers use db:5432.

## GitHub profiles

Reload FirstPatch in chrome://extensions. Choose Add GitHub username, enter a username and click Scan repos. Reopen the popup for repository evidence and a suggested search language. Update profile rescans or changes the username. Clear profile removes the local copy.

POST /profile accepts {"username":"octocat"}. Public profiles are unverified. No login or OAuth configuration is needed.

The scan samples up to eight recently pushed, nonempty public repositories from the first 100, skipping forks and archives. It counts each primary language and languages with at least 10% of reported bytes. It checks up to three supported root manifests per repository. Dependencies can be indirect signals of familiarity. Nested projects and unlisted frameworks can be missed. Counts do not measure proficiency.
