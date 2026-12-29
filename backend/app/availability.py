import re
from datetime import UTC, datetime

from .discovery import limited

import httpx


class Missing(Exception):
    pass


async def public(client, path):
    response = await client.get(path)
    if response.status_code in (404, 410):
        raise Missing()
    repo = response.raise_for_status().json()
    return repo.get("private") is False and repo.get("visibility", "public") == "public"


async def optional(client, path, **kwargs):
    try:
        response = await client.get(path, **kwargs)
    except httpx.RequestError:
        return None
    if limited(response):
        response.raise_for_status()
    return response if response.is_success else None


async def availability(client, owner, repo, number):
    root = f"/repos/{owner}/{repo}"
    link = f"https://github.com/{owner}/{repo}"
    if not await public(client, root):
        raise Missing()
    path = f"{root}/issues/{number}"
    response = await client.get(path)
    if response.status_code in (404, 410):
        raise Missing()
    issue = response.raise_for_status().json()
    if "pull_request" in issue:
        raise Missing()
    result = dict(
        state=issue["state"],
        assigned=bool(issue.get("assignees") or issue.get("assignee")),
        checkedAt=datetime.now(UTC).isoformat(),
        linkedPrStatus="unknown",
        evidenceUrl=f"{link}/issues/{number}",
        guideUrl=link,
    )
    # A public reference is evidence, never a guarantee of exclusive ownership.
    timeline = await optional(client, path + "/timeline", params={"per_page": 100})
    if timeline is not None:
        uncertain = "next" in timeline.links
        for event in timeline.json():
            if event.get("event") not in ("cross-referenced", "connected"):
                continue
            source = (event.get("source") or {}).get("issue")
            if not source:
                uncertain = True
                continue
            if "pull_request" not in source or source.get("state") == "closed":
                continue
            url = source.get("html_url", "")
            match = re.fullmatch(
                r"https://github\.com/([\w-]+/[\w.-]+)/pull/[1-9]\d*", url, re.ASCII
            )
            if (
                not match
                or source.get("state") != "open"
                or (source.get("repository") or {}).get("private")
            ):
                uncertain = True
                continue
            if match[1].lower() != f"{owner}/{repo}".lower():
                try:
                    if not await public(client, "/repos/" + match[1]):
                        uncertain = True
                        continue
                except Missing:
                    uncertain = True
                    continue
            result.update(linkedPrStatus="open", evidenceUrl=url)
            break
        else:
            if not uncertain:
                result["linkedPrStatus"] = "none"
    guide = await optional(client, root + "/community/profile")
    if guide is not None:
        url = ((guide.json().get("files") or {}).get("contributing") or {}).get(
            "html_url"
        )
        if url and url.lower().startswith(link.lower() + "/blob/"):
            result["guideUrl"] = url
    return result
