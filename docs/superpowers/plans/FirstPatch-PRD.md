# FirstPatch | Product requirements for upcoming releases

Proposed roadmap, independently reviewed, 2026-12-27. Companion document: [Delivery plan](2026-12-27-firstpatch-roadmap.md).

## Decision and outcome

Help a first-time contributor answer three questions before opening a GitHub tab. Can I work on this? Is someone already doing it? Can I come back to it?

Ship a useful shortlist first. Keep public username scans optional, keep popularity first by default, and let users explicitly choose personalized ordering. The priorities, budgets and success thresholds below are proposals. No login or external analytics are required.

## Starting point

The Chrome popup already searches by language. It starts with up to 100 popular public non-fork, non-archived repositories with good first issues. Groups of 25 yield up to 100 matches each, limited to open unassigned good first issues since 30 days ago. The API returns up to 10 by stars then opening date, with comment counts. The scan samples up to eight owned public repositories, checks root manifests, saves evidence locally and suggests a language. The username is unverified. The existing API uses a 30-second process cache. PostgreSQL and a BullMQ ping worker exist but do not power searches.

The gaps are practical. A popular project can dominate the list. Comments alone cannot prove availability. A React dependency in a developer's repository says little about whether an issue uses React. Closing the popup loses the current shortlist.

## R1 | Choose and return to an issue (P0)

**F1. Search controls.** A guest can leave Popular selected, switch to Newest, and narrow the opening window to 7 or 14 days from the default 30. Add optional maximum comments, minimum stars and one-result-per-repository controls. Exclude dismissed URLs and apply filters before selecting the ten results. Backfill from remaining eligible candidates. Newest must consider later repository batches. Preserve default stars descending, opening time descending and use URL ascending to break remaining ties. Show the active filters and a single reset action. Never silently widen an empty search.

**F2. Availability and contribution path.** Each card keeps stars, age, comments and the original issue link. On demand, check whether the issue is still open, assigned, or linked to an open pull request. Warn when a claim is likely and show the evidence link and check time. Distinguish unknown from no linked PR found. Never assert that nobody is working on it. Link to contribution instructions when available, otherwise to the repository. Quote no private content and perform no writes on GitHub.

**F3. Save and dismiss.** Save a card, close Chrome, reopen Saved and reach the same issue. A second save cannot duplicate it. Hide dismissed issues from discovery and provide Undo and a restore list. Keep saved items visible even when closed, labeled with their last known status. Saving restores a dismissed issue. Dismissing removes it from Saved. Undo restores the prior state. Clearing or changing a username must explain that lists belong to this browser and provide a separate clear-lists action. No username required.

**F4. Usable failure states.** Distinguish loading, no eligible matches, filtered-out results, incomplete results, offline, rate limit and service error. Label an intentionally capped search separately from upstream failures. Preserve the last successful results for the same query with their timestamp where possible. Show retry timing only when known. Ignore late responses for superseded requests. Keyboard users can reach every control, see focus, and hear result counts via a status region. Keep the compact popup free of horizontal scrolling.

## R2 | Match actual experience (P1)

**F5. Improve evidence.** List every sampled project, including those without recognized skills. Let users exclude sample projects, add or remove skills, and distinguish manual choices from detected evidence. Detect supported nested manifests with a bounded scan, skip generated and vendored directories, and count a framework once per project. Keep overrides per username on this device across rescans. Clear them with the profile. Mark skipped and incomplete scans. A user with zero repositories can still search and add skills.

**F6. Best match, opt-in.** Require a selected language for eligibility. Rank by the number of distinct overlapping frameworks explicitly named in issue labels or title, then stars, opening time and URL. Match normalized whole names and approved aliases. Show the exact shared signals and their sources. Never present a proficiency score. With no overlap, preserve Popular ordering and explain the fallback. Keep manual search available after profile deletion.

Example: a developer selects TypeScript and includes React. A 4,000-star issue labeled React outranks a 70,000-star generic issue only in Best match. Removing React restores the popularity order. A title containing "reactive" alone does not match React.

## R3 | Reliable distribution (P1 before wider release)

**F7. Shared public index.** Deduplicate refresh jobs by language, reuse public repository and issue metadata across users, and respect upstream quotas. Expose freshness and incomplete coverage. Recheck saved or selected issues on demand. Never index user profiles, bookmarks, tokens or private repositories. Keep the local setup usable without the index.

**F8. Release readiness.** Provide a reviewed Chrome build, documented permissions and data handling, repeatable CI, a supported HTTPS API configuration for users without Docker and an offline development path using fixtures. Document host costs, abuse limits, logging and rollback before any public launch. Keep publishing a separate decision.

## Acceptance and measurement

| Proposed gate | How to verify |
| --- | --- |
| Default search stays predictable | Fixture suite preserves eligibility and order, including star ties and later batches. |
| Useful shortlist | At least 4 of 5 consenting beginners can find, check, save and reopen an issue without help in three minutes. Record task outcomes only. |
| Explainable matching | Every promoted fixture has a visible matching signal. Zero unsupported claims in the reviewed sample. |
| Reliable results | At 8 local clients, warm cached search p95 below 500 ms over 2,000 requests with zero errors. Report cold GitHub latency separately. |
| Privacy and accessibility | No login prompts or profile persistence on the server. Verify storage deletion, keyboard flow, focus and 200% zoom before release. |

These are targets, not observed outcomes. The product measures discovery. It cannot infer contribution success from a click.

## Deferred decisions

- Optional GitHub authentication, private scans and cross-device sync require a separate consent, account ownership and deletion design. Google login is out of scope.
- AI explanations, file suggestions, estimated difficulty, maintainer responsiveness, learning paths and pull request tracking need separate evidence and evaluation before prioritization.
- Firefox, Edge and a standalone dashboard follow Chrome validation. Keep the popup focused until usability tests show a need.
- Before R3, decide who operates the public API, which languages receive scheduled refreshes and what quota is affordable. Until then use local development.
