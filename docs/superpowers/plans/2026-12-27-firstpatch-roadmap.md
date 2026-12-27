# FirstPatch | Delivery plan

2026-12-27 | Proposed sequence for [product requirements](FirstPatch-PRD.md). Work from E:\FirstPatch. Each numbered change should be independently reviewable. Start with failing fixtures, implement the smallest passing change, then run the release checks below. No product code is included in this plan.

## Order and effort

| Change | Depends on | Estimate in engineering days |
| --- | --- | --- |
| 1. Candidate selection and filters | Existing API | 2-3 |
| 2. Shortlist and popup states | 1 | 2-3 |
| 3. Availability check | 2 | 2-4 |
| 4. Profile corrections and nested scans | R1 | 2-4 |
| 5. Best match | 1, 4 | 2-3 |
| 6. Public index | 1, 3, 5 and quota decision | 4-7 |
| 7. Distribution checks | 6 and hosting decision | 2-4 |

R1 takes about 6-10 engineering days, R2 another 4-7 and R3 another 6-11. Estimates assume one engineer and exclude hosting approval, recruiting testers and store review. Re-estimate after the availability prototype. Ship R1 locally before committing to operating a public service.

## R1 | Shortlist

### 1. Separate candidate retrieval from ranking (F1, F4)

- [ ] In backend/app.test.ts add a high-star older issue, low-star recent issue, equal timestamps, a later batch winner and empty filters. Confirm default behavior first.
- [ ] Extract backend/src/discovery.ts from backend/src/app.ts. Keep GET /issues?language=... and its ten-item array for existing callers. Add GET /candidates?language=... returning {items, fetchedAt, partial, coverageLimited, retryAfterSeconds?}. Include repository name, title, URL, stars, createdAt, comments and labels. Validate language with the existing Zod rule. Return only displayed public metadata.
- [ ] For candidates, examine all four possible batches within existing limits. Remove the top-ten early exit on this path. Deduplicate URLs. Return HTTP 200 with an empty list when no repositories qualify. Set coverageLimited for intentional caps. These bounded results are cacheable. Set partial for upstream incompleteness or failed batches. Stop on quota exhaustion. If any batches succeeded, return their results with partial and any known retry delay. Otherwise return 429 for quota exhaustion or 502 for other failures. Test all four outcomes. Coalesce identical requests and cache complete snapshots by normalized language for 30 seconds. Do not mix partial and complete snapshots.
- [ ] Add frontend/rank.ts and frontend/rank.test.ts. Use UTC cutoffs, inclusive numeric bounds, exclude dismissed URLs before sorting and diversity selection, then take ten. Test backfill when the first item is hidden. Keep user settings outside shared caches. Verify no duplicates, zero-comment filtering, a boundary date and reset.

### 2. Keep useful issues across sessions (F1, F3, F4)

- [ ] In frontend/entrypoints/popup/main.tsx bind the controls to local ranking. Fetch only when the language changes or the user refreshes. Preserve last results by language while the popup is open. Represent rate limits with HTTP 429 and optional Retry-After. Abort superseded fetches.
- [ ] Add frontend/shortlist.ts with versioned localStorage records keyed by canonical GitHub issue URL. Store minimal card fields and checked time. Handle missing, malformed and full storage without losing the visible list. Place Save and Dismiss buttons beside the issue anchor. Prevent navigation on either action. Save removes dismissal, Dismiss removes saved status and Undo restores the previous state. Test both transitions.
- [ ] Extend frontend/popup.test.tsx for remount, duplicate saves, undo, switching profiles, clear lists, empty and offline states. Check the existing frontend/entrypoints/connect/main.tsx replacement flow for the browser-local list notice. Test restoration without network.

### 3. Verify availability on demand (F2, F4)

- [ ] Prototype backend/src/availability.ts against fixtures and one public sample. Confirm what unauthenticated GitHub data actually establishes about linked open PRs. If incomplete, label it unknown and provide a GitHub link. Do not infer assignment from comments.
- [ ] Add GET /availability?owner=...&repo=...&number=... in backend/src/app.ts. Validate repository coordinates and a positive integer, construct requests with Octokit, and accept no arbitrary upstream URL. Verify public visibility before returning any data, even with a privileged token. Treat private and missing repositories identically and suppress private linked PRs. Test this with a privileged fixture. Return state, assigned, linkedPrStatus, evidenceUrl, guideUrl and checkedAt. Allow only trusted HTTPS GitHub links. Use one explicit check per click, coalesce duplicates and honor upstream retry limits.
- [ ] Test closed, assigned, open PR, missing guide, unknown, quota and deleted issue. Update saved status without deleting the card. Run the beginner task in the PRD and record actual outcomes before the R1 release decision.

## R2 | Personalization

### 4. Make skill evidence editable (F5)

- [ ] Add nested workspace fixtures to backend/profile.test.ts. Extend POST /profile with sampledRepos listing every sampled repository name, including those without evidence. Test exclusion of a repository with no recognized skills. Reuse backend/src/profile.ts parsers. Prioritize root files, then supported manifests at most two directories deep. Start with one tree lookup and two additional manifest reads per sampled project, subject to remaining quota. Skip vendor, node_modules, build and dist. Surface truncation.
- [ ] In frontend/entrypoints/connect/main.tsx store explicit additions, removals and excluded repositories separately from scan evidence. Recompute counts from remaining distinct repositories. Test rescans, case-insensitive usernames, replacement, deletion and empty profiles. Wire Clear profile in frontend/entrypoints/popup/main.tsx to delete the current overrides too. Keep the current eight-project cap.

### 5. Explain each promotion (F6)

- [ ] Extend frontend/rank.ts with a pure matcher returning matched names and evidence. Apply filters before matching. Use exact labels and safely escaped title boundaries for names including Next.js. Never send a skill profile to the search service.
- [ ] Add the opt-in ordering and reason text in the popup. Test the PRD example, duplicate labels, no overlap, partial scans, manual overrides and clearing the profile. Confirm ordinary Popular mode is unchanged.

## R3 | Operations and distribution

### 6. Index public results safely (F7)

- [ ] Measure upstream requests per refresh, including retries. Start with on-demand refreshes. Enable schedules only when measured quota supports the chosen languages. Add Redis and database environment settings to the relevant services in compose.yaml.
- [ ] Extend backend/src/schema.ts and queries.ts with repository identity, issue metadata, eligibility, language membership and snapshot timestamps. Create a reviewed Drizzle migration. Preserve URL uniqueness. Replace the updatedAt ordering and ten-row limit in backend/src/queries.ts for candidate reads. Load the full bounded snapshot, reapply UTC age and freshness cutoffs at read time, and test a newly expired issue and a match beyond row ten. Test parameter binding and idempotent upserts against disposable PostgreSQL.
- [ ] Extend backend/src/worker.ts with BullMQ refresh jobs keyed by language. Use retry backoff and bounded concurrency. Publish a complete snapshot atomically. Keep serving the last complete snapshot within its freshness limits after a failed or partial refresh. Intentional coverage limits alone do not block publishing. Mark old data visibly stale after 15 minutes and stop serving it after 24 hours. Test closure, reassignment, quota exhaustion, concurrent refreshes and worker restart.
- [ ] Ship behind an index flag defaulting off. Compare direct and indexed results on identical fixtures. Roll back by disabling reads and schedules while retaining data for diagnosis.

### 7. Prepare a release candidate (F8)

- [ ] Consolidate API origin configuration for both extension entry points and frontend/wxt.config.ts. Permit only the selected development or production origin. Keep secrets server-side. Apply rate limits and remove identifying request details from logs.
- [ ] Add CI for locked install, tests, build, Compose validation and packaging. Add a browser smoke test for the built extension with a fixture API. Document support, data deletion, permissions and the release rollback procedure in README.md.
- [ ] Validate fresh install and update, absence of login prompts, offline behavior and the PRD gates. Record build version and results. Do not publish from CI until a separate release decision.

## Checks for every change

From the repository root run the applicable commands. Record pass, failure or skipped with reason in the project history.

    npx.cmd pnpm@10.34.10 test
    npx.cmd pnpm@10.34.10 build
    git diff --check
    git diff --cached --check
    docker compose config --quiet
    node backend/load.mjs

Update the load script to exercise /candidates before using it for the new performance gate. Use simulated upstream data for load tests. For UI work load frontend/.output/chrome-mv3 unpacked, verify stars, age, comments, filters, keyboard navigation and profile clearing. Run a single live smoke search only when quota permits. Never treat fixture throughput as live GitHub performance.

## Optional migration before R1 | Recommendation pending a stack decision

Added after the independent feature review. The steps above describe the existing TypeScript codebase. If the Python track is chosen, port the current behavior first and apply the same F1-F8 requirements to the Python services. Do not build two permanent APIs. The delivery estimates exclude this separate migration.

1. Capture sanitized fixtures for GET /health, GET /issues and POST /profile. Cover public-only scanning, forks, archived repositories, nested search batches, star and date ties, partial data, validation errors, cache expiry and concurrent requests. Preserve the current JSON casing and error status codes.
2. Build backend/app/main.py, discovery.py and profile.py using Python, FastAPI, Pydantic and HTTPX. Run pytest contract tests against the same fixtures as Fastify. Preserve 30-second caching, timeouts, concurrency limits and public-only requests. Keep the React, WXT, TypeScript and Tailwind extension and its local profile data unchanged.
3. Switch Dockerfile and compose.yaml to the tested API on port 3000. Update package scripts, CI, AGENTS.md, README and the local HTTP load harness. Compare the built extension against both APIs on identical fixtures. Require matching results, safe errors and no regression in warm p95 before switching. Keep the previous image for rollback.
4. Retain PostgreSQL for the planned relational index. Use SQLAlchemy and Alembic instead of Drizzle when implementing step 6. Inspect any existing schema and data before baselining migrations. Replace the ping-only BullMQ worker with Celery and Redis when refresh jobs are needed. Do not share queue messages between the two worker systems. Remove obsolete Node backend dependencies only after parity and rollback checks pass.
