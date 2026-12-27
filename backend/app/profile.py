import base64
import json
import re
from collections import defaultdict

import httpx

FRAMEWORKS = {
    "react":"React", "next":"Next.js", "vue":"Vue", "nuxt":"Nuxt", "@angular/core":"Angular",
    "express":"Express", "fastify":"Fastify", "svelte":"Svelte", "@nestjs/core":"NestJS",
    "django":"Django", "flask":"Flask", "fastapi":"FastAPI", "spring-boot":"Spring Boot",
    "gin-gonic/gin":"Gin", "actix-web":"Actix Web", "rocket":"Rocket", "rails":"Rails",
    "laravel/framework":"Laravel", "react-native":"React Native", "flutter":"Flutter",
}
FILES = {
    **{name:["package.json"] for name in ("TypeScript","JavaScript","Vue","Svelte")},
    "Python":["requirements.txt","pyproject.toml"], "Java":["pom.xml","build.gradle"],
    "Go":["go.mod"], "Ruby":["Gemfile"], "Rust":["Cargo.toml"], "PHP":["composer.json"],
    "Dart":["pubspec.yaml"],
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
    return [name for key, name in FRAMEWORKS.items()
            if re.search(r"""(?:^|[\s"'/>])""" + re.escape(key) +
                         r"""(?=$|[\s"'<>=~!^;\[,-])""", clean)]


def rank(groups):
    return [{"name": name, "repos": repos}
            for name, repos in sorted(groups.items(), key=lambda pair: -len(pair[1]))]


async def scan(client, login):
    response = await client.get(f"/users/{login}/repos", params={
        "type":"owner", "sort":"pushed", "direction":"desc", "per_page":100
    })
    repos = [r for r in response.raise_for_status().json()
             if r.get("size") and not any(r.get(k) for k in ("fork","private","archived"))
             and r["owner"]["login"].lower() == login.lower()][:8]
    languages, frameworks = defaultdict(list), defaultdict(list)
    partial = False
    for repo in repos:
        name = repo["name"]
        root = f"/repos/{login}/{name}"
        used = {}
        if repo.get("language"):
            used[repo["language"]] = None
        try:
            sizes = (await client.get(root + "/languages")).raise_for_status().json()
            total = sum(sizes.values())
            used.update(dict.fromkeys(k for k, n in sizes.items() if n >= total * 0.1))
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            partial = True
        for lang in used:
            languages[lang].append(name)
        paths = dict.fromkeys(p for lang in used for p in FILES.get(lang, []))
        found = {}
        for path in list(paths)[:3]:
            try:
                response = await client.get(root + "/contents/" + path)
                if response.status_code == 404:
                    continue
                file = response.raise_for_status().json()
                if file["size"] >= 150000 or file["encoding"] != "base64":
                    partial = True
                    continue
                text = base64.b64decode(file["content"]).decode("utf8", errors="replace")
                found.update(dict.fromkeys(detect(path, text)))
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                partial = True
        for framework in found:
            frameworks[framework].append(name)
    return dict(login=login, count=len(repos), languages=rank(languages),
                frameworks=rank(frameworks), partial=partial)
