#!/usr/bin/env python3
"""Adds your other live GitHub Pages repos to apps.json. Review the file before publishing."""
import json, urllib.request
ORG = "PixelProTech-ZA"
SKIP = {"command-centre", "vybora", "-vybora", "pixel-command", "pixel-fix-proza"}  # internal, adults-only or the main site
apps = json.load(open("apps.json"))
have = {a["url"].lower() for a in apps}
page = 1
while True:
    repos = json.load(urllib.request.urlopen(f"https://api.github.com/users/{ORG}/repos?per_page=100&page={page}"))
    if not repos:
        break
    for r in repos:
        name = r["name"]
        url = f"https://{ORG.lower()}.github.io/{name}/"
        if r["has_pages"] and not r["fork"] and name.lower() not in SKIP and not name.lower().endswith(".github.io") and url.lower() not in have:
            apps.append({"name": name.replace("-", " "), "text": r["description"] or "A free app from PixelProTech.", "url": url})
            print("added", name)
    page += 1
json.dump(apps, open("apps.json", "w"), indent=1)
