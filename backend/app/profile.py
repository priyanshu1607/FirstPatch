from urllib.parse import quote
import base64
import json
import re
from collections import defaultdict

import httpx

from .discovery import limited


def remaining_calls(response, previous):
    if limited(response):
        return 0
    return int(response.headers.get("x-ratelimit-remaining", previous - 1))


FRAMEWORKS = {
    "react": "React",
    "next": "Next.js",
    "vue": "Vue",
    "nuxt": "Nuxt",
    "@angular/core": "Angular",
    "express": "Express",
    "fastify": "Fastify",
    "svelte": "Svelte",
    "@nestjs/core": "NestJS",
    "django": "Django",
    "flask": "Flask",
    "fastapi": "FastAPI",
    "spring-boot": "Spring Boot",
    "gin-gonic/gin": "Gin",
    "actix-web": "Actix Web",
    "rocket": "Rocket",
    "rails": "Rails",
    "laravel/framework": "Laravel",
    "react-native": "React Native",
    "flutter": "Flutter",
}
FILES = {
    **{
        name: ["package.json"] for name in ("TypeScript", "JavaScript", "Vue", "Svelte")
    },
    "Python": ["requirements.txt", "pyproject.toml"],
    "Java": ["pom.xml", "build.gradle"],
    "Go": ["go.mod"],
    "Ruby": ["Gemfile"],
    "Rust": ["Cargo.toml"],
    "PHP": ["composer.json"],
    "Dart": ["pubspec.yaml"],
}


def detect(path, text):
    if path.endswith(".json"):
        pkg = json.loads(text)
        deps = {}
        for group in ("dependencies", "devDependencies", "require"):
            if isinstance(pkg.get(group), dict):
                deps.update(pkg[group])
        return [FRAMEWORKS[k] for k in deps if k in FRAMEWORKS]
    clean = re.sub(r"#.*", "", text).lower()
    return [
        name
        for key, name in FRAMEWORKS.items()
        if re.search(
            r"""(?:^|[\s"'/>])""" + re.escape(key) + r"""(?=$|[\s"'<>=~!^;\[,-])""",
            clean,
        )
    ]


def rank(groups):
    return [
        {"name": name, "repos": repos}
        for name, repos in sorted(groups.items(), key=lambda pair: -len(pair[1]))
    ]


async def scan(client, login):
    response = await client.get(
        f"/users/{login}/repos",
        params={
            "type": "owner",
            "sort": "pushed",
            "direction": "desc",
            "per_page": 100,
        },
    )
    repos = [
        r
        for r in response.raise_for_status().json()
        if r.get("size")
        and not any(r.get(k) for k in ("fork", "private", "archived"))
        and r["owner"]["login"].lower() == login.lower()
    ][:8]
    languages, frameworks = defaultdict(list), defaultdict(list)
    partial = False
    supported = {f for group in FILES.values() for f in group}
    skip = {
        "vendor",
        "node_modules",
        "build",
        "dist",
        ".venv",
        ".next",
        "target",
        "generated",
    }
    remaining = int(response.headers.get("x-ratelimit-remaining", 500))
    for repo in repos:
        name = repo["name"]
        root = f"/repos/{login}/{name}"
        used = {}
        if repo.get("language"):
            used[repo["language"]] = None
        try:
            if remaining <= 0:
                raise ValueError()
            response = await client.get(root + "/languages")
            remaining = remaining_calls(response, remaining)
            sizes = response.raise_for_status().json()
            total = sum(sizes.values())
            used.update(dict.fromkeys(k for k, n in sizes.items() if n >= total * 0.1))
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            partial = True
        for lang in used:
            languages[lang].append(name)
        paths = dict.fromkeys(p for lang in used for p in FILES.get(lang, []))
        found = {}
        selected = list(paths)[:3]
        partial |= len(paths) > 3
        if repo.get("default_branch"):
            if remaining > len(selected):
                try:
                    branch = quote(repo["default_branch"], safe="")
                    response = await client.get(
                        root + "/git/trees/" + branch, params={"recursive": "1"}
                    )
                    remaining = remaining_calls(response, remaining)
                    tree = response.raise_for_status().json()
                    nested = []
                    for entry in tree["tree"]:
                        parts = entry["path"].split("/")
                        if (
                            entry["type"] != "blob"
                            or parts[-1] not in supported
                            or skip.intersection(parts[:-1])
                        ):
                            continue
                        if len(parts) > 3:
                            partial = True
                        elif len(parts) > 1:
                            nested.append(entry["path"])
                    partial |= bool(tree.get("truncated")) or len(nested) > 2
                    selected.extend(nested[:2])
                except (httpx.HTTPError, ValueError, TypeError, KeyError):
                    partial = True
            else:
                partial = True
        for path in selected:
            if remaining <= 0:
                partial = True
                break
            try:
                response = await client.get(root + "/contents/" + quote(path))
                remaining = remaining_calls(response, remaining)
                if response.status_code == 404:
                    continue
                file = response.raise_for_status().json()
                if file["size"] >= 150000 or file["encoding"] != "base64":
                    partial = True
                    continue
                text = base64.b64decode(file["content"]).decode(
                    "utf8", errors="replace"
                )
                found.update(dict.fromkeys(detect(path, text)))
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                partial = True
        for framework in found:
            frameworks[framework].append(name)
    return dict(
        sampledRepos=[r["name"] for r in repos],
        login=login,
        count=len(repos),
        languages=rank(languages),
        frameworks=rank(frameworks),
        partial=partial,
    )
