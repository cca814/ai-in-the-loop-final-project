"""Run Stage 1 again on every PR in ai_results.csv, with one setup, several times.

The original results came from four AI setups and checklists of 9 to 27 items. This run
uses one model, one effort level and one checklist for every PR, and repeats each PR so
the results show whether the AI gives the same answer twice. It writes rerun_results.csv.

    export ANTHROPIC_API_KEY=sk-...     # never commit it or paste it into a chat
    python3 evaluation/intent-supervisor/rerun_ai.py --dry-run
    python3 evaluation/intent-supervisor/rerun_ai.py --runs 2

It calls the paid API: one checklist call, then one call per PR per run. A run that
stops can be started again; finished PRs are skipped.
"""
import argparse
import csv
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib import request

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = HERE / "data"
SCRIPTS = ROOT / "scripts"
OUT_DIR = DATA / "reruns"
RESULTS = DATA / "rerun_results.csv"
REPO = "cca814/ai-in-the-loop-final-project"
PROVIDER, MODEL = "anthropic", "claude-haiku-5-5"
FIELDS = ["pr", "run", "result", "highest_level", "score", "matched", "error"]

sys.path.insert(0, str(SCRIPTS))
import ai_config  # noqa: E402


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True)


def ensure_commit(sha):
    if git("cat-file", "-e", f"{sha}^{{commit}}").returncode:
        git("fetch", "-q", "origin", sha)
    return not git("cat-file", "-e", f"{sha}^{{commit}}").returncode


def pull_requests():
    """Title and description of every PR, from the GitHub API."""
    prs, page = {}, 1
    while True:
        req = request.Request(f"https://api.github.com/repos/{REPO}/pulls?state=all&per_page=100&page={page}",
                              headers={"User-Agent": "intent-supervisor-evaluation"})
        if os.environ.get("GITHUB_TOKEN"):
            req.add_header("Authorization", f"Bearer {os.environ['GITHUB_TOKEN']}")
        with request.urlopen(req, timeout=30) as response:
            batch = json.load(response)
        prs.update({pr["number"]: pr for pr in batch})
        if len(batch) < 100:
            return prs
        page += 1


def read_rows():
    """The PRs in ai_results.csv, with the base and head commit the bot assessed."""
    with (DATA / "ai_results.csv").open(encoding="utf-8") as file:
        return list(csv.DictReader(file))


def result_row(pr, run, path):
    data = json.loads(path.read_text(encoding="utf-8"))
    metrics = data["metrics"]
    verdict = {True: "Yes", False: "No", None: "Inconclusive"}[metrics["significant"]]
    matched = [a["id"] for a in data["assessment"]["assessments"] if a["status"] == "matched"]
    return {"pr": pr, "run": run, "result": verdict, "highest_level": metrics["max_level"],
            "score": metrics["significance_score"], "matched": " ".join(matched), "error": ""}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--runs", type=int, default=2)
    parser.add_argument("--main-ref", default="origin/main", help="Main revision the shared checklist is built from")
    parser.add_argument("--dry-run", action="store_true", help="Check inputs only; no API calls")
    args = parser.parse_args(argv)

    if not hasattr(ai_config, "MAX_OUTPUT_TOKENS"):
        sys.exit("These scripts still stop Claude at 16384 tokens; run this after PR #71 is merged.")
    rows = read_rows()
    missing = [r["pr"] for r in rows if not (ensure_commit(r["base_sha"]) and ensure_commit(r["head_sha"]))]
    if missing:
        sys.exit(f"Commits not found for PR {', '.join(missing)}; fetch the PR heads first (see README).")
    main_sha = git("rev-parse", args.main_ref).stdout.strip()
    checklist = OUT_DIR / f"{main_sha}.md"
    if args.dry_run:
        print(f"OK: {len(rows)} PRs, all commits present. Checklist from {args.main_ref} ({main_sha[:7]}).")
        print(f"Would make {1 if not checklist.exists() else 0} checklist call and "
              f"{len(rows) * args.runs} assessment calls with {MODEL}, effort {ai_config.CLAUDE_EFFORT}.")
        return 0
    if not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("Set ANTHROPIC_API_KEY first.")
    if not os.environ["ANTHROPIC_API_KEY"].isascii():
        sys.exit("ANTHROPIC_API_KEY has non-ASCII characters; set it to the real key (it starts with sk-).")

    OUT_DIR.mkdir(exist_ok=True)
    if not checklist.exists():
        made = subprocess.run([sys.executable, str(SCRIPTS / "checklist_generator.py"), "--provider", PROVIDER,
                               "--model", MODEL, "--repo-path", str(ROOT), "--main-ref", main_sha,
                               "--output-dir", str(OUT_DIR)])
        if made.returncode or not checklist.exists():
            sys.exit("Checklist generation failed; nothing else was run.")

    prs = pull_requests()
    results = []
    for run in range(1, args.runs + 1):
        (OUT_DIR / f"run{run}").mkdir(exist_ok=True)
        for row in rows:
            pr = int(row["pr"])
            out = OUT_DIR / f"run{run}" / f"pr-{pr}.json"
            if not out.exists():
                print(f"run {run}, PR #{pr} ...", flush=True)
                with tempfile.TemporaryDirectory() as tmp:
                    body = Path(tmp, "body.md")
                    body.write_text(prs.get(pr, {}).get("body") or "", encoding="utf-8")
                    done = subprocess.run(
                        [sys.executable, str(SCRIPTS / "significant_change_detector.py"),
                         "--provider", PROVIDER, "--model", MODEL, "--repo-path", str(ROOT),
                         "--checklist-path", str(checklist), "--base-ref", row["base_sha"],
                         "--head-ref", row["head_sha"], "--pr-title", prs.get(pr, {}).get("title", row["title"]),
                         "--pr-body-file", str(body), "--output", str(Path(tmp, "report.md")),
                         "--json-output", str(out)], capture_output=True, text=True)
                if done.returncode:
                    error = (done.stderr.strip().splitlines() or ["failed"])[-1]
                    print(f"  {error}")
                    results.append({"pr": pr, "run": run, "error": error})
                    continue
            results.append(result_row(pr, run, out))
    with RESULTS.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(results)
    failed = sum(1 for r in results if r["error"])
    print(f"Wrote {len(results)} results to {RESULTS} ({failed} failed; run again to retry them).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
