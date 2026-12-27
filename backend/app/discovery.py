from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit


async def search(client, language):
    async def items(endpoint, query, sort):
        response = await client.get("/search/" + endpoint, params={
            "q": query, "sort": sort, "order": "desc", "per_page": 100
        })
        return response.raise_for_status().json()["items"]

    repos = await items("repositories",
        f"language:{language} is:public archived:false fork:false good-first-issues:>0", "stars")
    since = (datetime.now(UTC) - timedelta(days=30)).date()
    matches = []
    for offset in range(0, len(repos), 25):
        batch = repos[offset:offset+25]
        stars = {r["full_name"].lower(): r["stargazers_count"] for r in batch}
        scope = " ".join("repo:" + r["full_name"] for r in batch)
        query = f'is:issue is:open is:public archived:false no:assignee label:"good first issue" created:>={since} {scope}'
        for issue in await items("issues", query, "created"):
            url = issue["html_url"]
            key = "/".join(urlsplit(url).path.split("/")[1:3]).lower()
            if key in stars:
                matches.append(dict(title=issue["title"], url=url, stars=stars[key],
                                    createdAt=issue["created_at"], comments=issue["comments"]))
        matches.sort(key=lambda i: (i["stars"], i["createdAt"]), reverse=True)
        # Continue across equal-star boundaries so newer issues can win ties.
        if len(matches) >= 10 and (offset+25 >= len(repos) or
                                   repos[offset+25]["stargazers_count"] < matches[9]["stars"]):
            break
    return matches[:10]
