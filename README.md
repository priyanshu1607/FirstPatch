# FirstPatch

A Chrome extension for discovering open, unassigned GitHub issues labeled "good first issue" by repository language. Search starts with up to 100 public, non-archived, non-fork repositories in the selected language with good first issues, ordered by stars. It checks groups of 25 repositories for up to 100 recent matches per group, starting 30 days ago (UTC). It returns up to 10 issues by repository stars, newest first for ties. Searches can return fewer results when recent openings are scarce.

## Phase 1 shortlist

Open Discover, choose a language and search. Popular orders by stars and then opening date. Newest prioritizes opening date across the available batches. Set a 7, 14 or 30 day UTC window, minimum stars, maximum comments or one issue per repository. Reset restores the defaults. The popup filters before taking ten results. A limited search indicates a GitHub result cap. An incomplete search indicates missing upstream data.

Use Check availability for a read-only snapshot of the issue, assignment and public pull request references. Follow the evidence and contribution links. A PR reference can be incidental. Missing references cannot establish that an issue is free. The check covers up to 100 timeline events and reports uncertainty on incomplete coverage. Availability checks use anonymous GitHub requests.

Save and Dismiss keep issue details and the latest successful check in this browser. Saving a dismissed issue restores it. Undo reverses the last list change. Clear lists in Saved or Dismissed removes both lists after confirmation. Changing or removing a profile leaves lists alone. Keep this in mind on shared devices. A saved status may be stale until checked again.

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

- GET /candidates?language=Python returns up to four 100-issue batches, labels, repository, fetchedAt, partial and coverageLimited. Complete snapshots are cached for 30 seconds. GitHub throttling can return 429 with Retry-After or partial results with retryAfterSeconds when known.
- GET /availability?owner=langgenius&repo=dify&number=48050 returns public evidence, state, assigned, linkedPrStatus, guideUrl and checkedAt. Private and unavailable issues return 404.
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

For an existing Drizzle database, compare issues with backend/migrations/versions/0001_issues.py. Only if the schema already matches exactly and has no Alembic revision, baseline with alembic stamp 0001, then run alembic upgrade head. Development credentials are local only. Stop with docker compose down to preserve the volume.

## Shared public index

Direct discovery remains the default. After applying migration 0002, set INDEX_ENABLED=1 in the root .env and run docker compose up -d --build api worker. /candidates uses a PostgreSQL snapshot per normalized language. Its JSONB payload holds eligible public cards keyed logically by unique issue URL, including repository, date, stars, comments and labels. The legacy /issues endpoint stays direct. No user profiles are indexed.

A cold search fetches and stores complete results. After 15 minutes the UI labels results stale and requests a Celery refresh. At 24 hours the API stops serving the snapshot. An incomplete or failed refresh keeps the previous complete snapshot. Successful refreshes replace the entire language set, removing closed and assigned issues. Redis suppresses duplicate jobs for five minutes. Worker concurrency is two.

Optional scheduling requires INDEX_ENABLED=1 and a comma-separated INDEX_LANGUAGES list in .env. Check available GitHub quota first. Start with docker compose --profile schedule up -d --build. Beat checks every 15 minutes. One full scan uses up to five search calls per attempt and up to three retries with backoff. One language can therefore consume 20 calls per hour before retries. Monitor worker request counts and HTTP 429. Leave scheduling off unless budgeted. For rollback stop scheduler, set INDEX_ENABLED=0 and recreate api and worker. Keep database volumes.

## Release and support

Use pnpm --filter frontend exec playwright install chromium once. Run pnpm --filter frontend smoke after building. This loads the unpacked extension with fixture responses. Run pnpm --filter frontend package for a ZIP under frontend/.output. The verification workflow builds an artifact without publishing. Test in a separate browser profile before distribution.

Local builds request access to 127.0.0.1 and call port 3000. For a hosted build, set WXT_API_ORIGIN in the shell to the bare HTTPS origin without a trailing slash before both build and package. Only that host is requested. Supply TLS at a trusted reverse proxy. Configure proxy-based request limits and disable sensitive access logging. The sample Compose deployment binds only loopback. Its in-memory guard defaults to 120 requests per minute per client per API process, configurable via REQUESTS_PER_MINUTE. Do not expose database or Redis ports. Budget for the API, workers, managed PostgreSQL, Redis, backups and outbound traffic before public launch.

Use the GitHub issue tracker for support. Include the extension version and reproduction steps, omitting credentials and personal data. Roll back using the last tested ZIP and API image. Keep old schema revisions compatible and back up volumes before changes.

## Beginner validation

Use an isolated browser profile. Ask five consenting beginners to find an issue, check it, save it and reopen it without help. Record only completion and elapsed time. The release target is four out of five within three minutes. Check keyboard focus, the actual toolbar via chrome.action.openPopup(), and the profile and saved pages at 200% zoom. A tab alone does not reproduce toolbar sizing.

## Performance and tests

Search shares concurrent requests and caches successful public results per process for 30 seconds (128 entries maximum). Run node backend/load.mjs after building to measure local /candidates HTTP with fake GitHub responses at 1, 8 and 32 concurrent clients. The root test script runs API, cache, SQL binding and popup tests offline.
PostgreSQL is available to host tools at 127.0.0.1:15432. Containers use db:5432.

## GitHub profiles

Reload FirstPatch in chrome://extensions. Choose Add GitHub username, enter a username and click Scan repos. Reopen the popup for repository evidence and a suggested search language. Update profile rescans or changes the username. Clear profile removes the local copy.

POST /profile accepts {"username":"octocat"}. Public profiles are unverified. No login or OAuth configuration is needed.

The scan samples up to eight recent nonempty public projects you own from the first 100, excluding forks and archives. It counts primary languages and languages with at least 10% of bytes. Per project, it checks up to three root manifests, one directory tree and two additional manifests up to two directories deep. Generated directories are skipped. A partial flag identifies incomplete evidence. Counts indicate repository use, never proficiency.

## Personalization

Open Update profile to exclude projects, add languages or frameworks, remove inaccurate skills or reset changes. Reopen the popup after editing. Preferences are local to this browser and keyed by lowercase username. Clear profile deletes the current scan and its overrides. To delete another username's edits, rescan it and clear it. Clear lists separately or remove the extension to erase all extension data.

Choose Best match after selecting a language. Each distinct framework in an exact label or whole title term contributes one match. The card identifies the source. Ties use stars, opening date and URL. With no overlap, ranking stays Popular. Only the selected language is sent to discovery. The optional profile scan sends a public username to the configured API and GitHub. Availability checks send issue coordinates. No account, telemetry or private repository access is required.

## Pre-push toolbar check

With the local API running and Playwright Chromium installed, run the following from the repository root.

    npx.cmd pnpm@10.34.10 --filter frontend build
    npx.cmd pnpm@10.34.10 --filter frontend test:live

This opt-in test uses an isolated Chrome profile and real GitHub data. It scans octocat, edits a skill, opens the actual toolbar, searches Python, switches ordering and filters, checks availability, saves, dismisses, undoes, reopens offline and follows the GitHub link. It expects at least two recent Python candidates and consumes anonymous API quota. If the core quota is exhausted, wait until the indicated reset. The guest subset skips the profile and availability calls and still requires search quota.

    npx.cmd pnpm@10.34.10 --filter frontend test:live --guest

Use the smoke script for deterministic fixture tests in CI. No credentials are needed for either test.
