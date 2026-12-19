"""Collect the Intent Supervisor's Stage 1 result for every PR it assessed.

Reads the latest "Significant Change Report" comment on each PR from the GitHub API
and the AI settings each PR's head commit used, then writes ai_results.csv.
Run from the repository root after fetching the PR heads:

    git fetch origin '+refs/pull/*/head:refs/remotes/origin/pr/*'
    python3 evaluation/intent-supervisor/collect_ai_results.py

GITHUB_TOKEN is optional; without it the API allows 60 requests an hour.
"""
import csv
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib import request

REPO = "cca814/ai-in-the-loop-final-project"
MARKER = "<!-- significant-change-detector-report -->"
OUT = Path(__file__).resolve().parent / "data" / "ai_results.csv"
FIELDS = ["pr", "title", "url", "assessed_at", "base_sha", "head_sha", "provider", "model",
          "checklist_items", "highest_level", "score", "result", "matched"]


def get_all(path):
    items, page = [], 1
    while True:
        sep = "&" if "?" in path else "?"
        req = request.Request(f"https://api.github.com/repos/{REPO}/{path}{sep}per_page=100&page={page}",
                              headers={"Accept": "application/vnd.github+json",
                                       "User-Agent": "intent-supervisor-evaluation"})
        token = os.environ.get("GITHUB_TOKEN")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        with request.urlopen(req, timeout=30) as response:
            batch = json.load(response)
        items += batch
        if len(batch) < 100:
            return items
        page += 1


def parse_report(body):
    """Return the fields of one Stage 1 report comment."""
    def find(pattern):
        match = re.search(pattern, body)
        return match.group(1) if match else ""
    rows = re.findall(r"^\| (C\d+) \| (\d) \| .*? \| (matched|not_matched|unknown) \|", body, re.M)
    matched = [(item, int(level)) for item, level, status in rows if status == "matched"]
    return {
        "base_sha": find(r"Base: `([0-9a-f]{40})`"),
        "head_sha": find(r"Head: `([0-9a-f]{40})`"),
        "checklist_items": len(rows),
        "highest_level": max((level for _, level in matched), default=0),
        "score": find(r"Significance score: \*\*(\d+)/100"),
        "result": find(r"Significant change: \*\*(\w+)\*\*"),
        "matched": " ".join(item for item, _ in matched),
    }


def ai_settings(sha):
    """Provider and model in the PR head's config. Before 2026-11-30 the workflow picked
    the provider from whichever API key was set, which this script cannot see."""
    shown = subprocess.run(["git", "show", f"{sha}:.github/intent-supervisor.json"],
                           capture_output=True, text=True)
    if shown.returncode:
        return "unknown", "unknown"
    ai = json.loads(shown.stdout).get("ai", {})
    provider = ai.get("provider")
    if not provider:
        return "unknown", "unknown"
    models = ai.get("models", {})
    model = models.get(provider) or models.get("gemini" if provider == "google" else provider)
    # #57 renamed the provider "gemini" to "google"; count both as one.
    return ("google" if provider == "gemini" else provider), model or "default in scripts/ai_config.py"


def main():
    titles = {pr["number"]: pr["title"] for pr in get_all("pulls?state=all")}
    latest = {}
    for comment in sorted(get_all("issues/comments"), key=lambda c: c["updated_at"]):
        if comment["body"].startswith(MARKER):
            latest[int(comment["issue_url"].rsplit("/", 1)[1])] = comment
    rows = []
    for number in sorted(latest):
        report = parse_report(latest[number]["body"])
        provider, model = ai_settings(report["head_sha"]) if report["head_sha"] else ("unknown", "unknown")
        rows.append({"pr": number, "title": titles.get(number, ""),
                     "url": f"https://github.com/{REPO}/pull/{number}",
                     "assessed_at": latest[number]["updated_at"],
                     "provider": provider, "model": model, **report})
    with OUT.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote {len(rows)} PRs to {OUT}")


if __name__ == "__main__":
    sys.exit(main())
