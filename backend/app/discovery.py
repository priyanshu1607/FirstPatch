import re
import time
from datetime import UTC, datetime, timedelta

import httpx


def limited(response):
    return response.status_code == 429 or (
        response.status_code == 403
        and (
            response.headers.get("x-ratelimit-remaining") == "0"
            or "retry-after" in response.headers
            or "rate limit" in response.text.lower()
        )
    )


def retry_seconds(response):
    delay = response.headers.get("retry-after", "")
    if delay.isdigit():
        return int(delay)
    reset = response.headers.get("x-ratelimit-reset", "")
    if reset.isdigit() and response.headers.get("x-ratelimit-remaining") == "0":
        return max(0, int(reset) - int(time.time()))
    return None


async def search(client, language, full=False):
    snapshot = dict(
        items=[],
        fetchedAt=datetime.now(UTC).isoformat(),
        partial=False,
        coverageLimited=False,
    )

    async def items(endpoint, query, sort):
        response = await client.get(
            "/search/" + endpoint,
            params={"q": query, "sort": sort, "order": "desc", "per_page": 100},
        )
        data = response.raise_for_status().json()
        rows = data["items"]
        snapshot["partial"] |= bool(data.get("incomplete_results"))
        snapshot["coverageLimited"] |= data.get("total_count", len(rows)) > len(rows)
        return rows[:100]

    repos = await items(
        "repositories",
        f"language:{language} is:public archived:false fork:false good-first-issues:>0",
        "stars",
    )
    since = (datetime.now(UTC) - timedelta(days=30)).date()
    matches = {}
    successful = 0
    last_error = None
    for offset in range(0, len(repos), 25):
        batch = repos[offset : offset + 25]
        stars = {r["full_name"].lower(): r["stargazers_count"] for r in batch}
        scope = " ".join("repo:" + r["full_name"] for r in batch)
        query = f'is:issue is:open is:public archived:false no:assignee label:"good first issue" created:>={since} {scope}'
        try:
            rows = await items("issues", query, "created")
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            if not full:
                raise
            last_error = exc
            snapshot["partial"] = True
            if isinstance(exc, httpx.HTTPStatusError) and limited(exc.response):
                if not successful:
                    raise
                snapshot["rateLimited"] = True
                delay = retry_seconds(exc.response)
                if delay is not None:
                    snapshot["retryAfterSeconds"] = delay
                break
            continue
        successful += 1
        for issue in rows:
            url = issue["html_url"]
            match = re.fullmatch(
                r"https://github\.com/([^/]+/[^/]+)/issues/[1-9][0-9]*", url
            )
            if not match or match[1].lower() not in stars:
                continue
            row = dict(
                title=issue["title"],
                url=url,
                stars=stars[match[1].lower()],
                createdAt=issue["created_at"],
                comments=issue["comments"],
            )
            if full:
                row.update(
                    repository=match[1],
                    labels=[label["name"] for label in issue.get("labels", [])],
                )
            matches[url.lower()] = row
        if not full and len(matches) >= 10 and offset + 25 < len(repos):
            threshold = sorted((m["stars"] for m in matches.values()), reverse=True)[9]
            if repos[offset + 25]["stargazers_count"] < threshold:
                break
    if last_error and not successful:
        raise last_error
    ordered = sorted(matches.values(), key=lambda i: i["url"])
    ordered.sort(key=lambda i: (i["stars"], i["createdAt"]), reverse=True)
    if not full:
        return ordered[:10]
    snapshot["fetchedAt"] = datetime.now(UTC).isoformat()
    snapshot["items"] = ordered
    return snapshot
