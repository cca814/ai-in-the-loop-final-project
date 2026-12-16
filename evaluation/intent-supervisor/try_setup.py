"""Try another Claude setup on a few PRs and compare it with the same-setup rerun.

It runs Stage 1 on the same commits, against the same checklist that rerun_ai.py used,
and changes only the effort and thinking settings of the Claude request. The production
scripts are not changed: the request body is rewritten in this process only. It also
records the tokens and seconds of each call.

    export ANTHROPIC_API_KEY=sk-...     # never commit it or paste it into a chat
    python3 evaluation/intent-supervisor/try_setup.py --effort medium --thinking disabled --dry-run
    python3 evaluation/intent-supervisor/try_setup.py --effort medium --thinking disabled
    python3 evaluation/intent-supervisor/try_setup.py --effort medium --thinking disabled --reason-first

--reason-first asks for each item's reason before its status, so the model explains before
it decides; the prompt is changed in this process only. Results go to
evaluation/intent-supervisor/data/setups/<effort>-<thinking>[-reason-first]/. A run that stops can be started
again; finished PRs are skipped.
"""
import argparse
import csv
import io
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(HERE))
import significant_change_detector as detector  # noqa: E402
import rerun_ai  # noqa: E402

# Five PRs whose result changed between the two rerun runs, two that were Yes at Level 5
# both times, one that was No both times, and #70, Inconclusive both times.
DEFAULT_PRS = [29, 39, 40, 46, 52, 57, 30, 33, 60, 70]
FIELDS = ["pr", "run", "result", "highest_level", "score", "matched",
          "input_tokens", "output_tokens", "seconds", "reason_first", "error"]
STATUS_FIRST = '{"id": "C1", "status": "matched|not_matched|unknown", "reason": "change and impact",'
REASON_FIRST = '{"id": "C1", "reason": "change and impact", "status": "matched|not_matched|unknown",'
FIRST_KEY = re.compile(r'"id"\s*:\s*"C\d+"\s*,\s*"(reason|status)"')

calls = []
api_errors = []


def patch_claude_request(effort, thinking):
    """Send every Claude request with this effort and thinking, and record its usage."""
    original = detector.request.urlopen

    def urlopen(req, *args, **kwargs):
        if not req.full_url.startswith("https://api.anthropic.com/"):
            return original(req, *args, **kwargs)
        body = json.loads(req.data)
        body["output_config"] = {**body.get("output_config", {}), "effort": effort}
        body["thinking"] = {"type": thinking}
        req.data = json.dumps(body).encode("utf-8")
        start = time.monotonic()
        try:
            with original(req, *args, **kwargs) as response:
                raw = response.read()
        except HTTPError as exc:
            # The detector would print only "HTTP Error 400"; keep the API's own reason.
            try:
                reason = json.loads(exc.read()).get("error", {}).get("message", "")
            except ValueError:
                reason = ""
            api_errors.append(f"HTTP {exc.code}: {reason}".strip(": "))
            raise
        data = json.loads(raw)
        usage = data.get("usage", {})
        # How many checklist items the model wrote with the reason before the status.
        text = "".join(block.get("text", "") for block in data.get("content", []) if block.get("type") == "text")
        firsts = FIRST_KEY.findall(text)
        calls.append({"input_tokens": usage.get("input_tokens"), "output_tokens": usage.get("output_tokens"),
                      "seconds": round(time.monotonic() - start, 1),
                      "reason_first": f"{firsts.count('reason')}/{len(firsts)}"})
        return io.BytesIO(raw)

    detector.request.urlopen = urlopen


def read_csv(path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as file:
        return list(csv.DictReader(file))


def same(a, b):
    return a and b and not a["error"] and not b["error"] and a["result"] == b["result"]


def compare(rows, baseline, prs, label):
    """Print each PR's results in both setups, then the summary."""
    def by_run(data):
        return {(int(r["pr"]), int(r["run"])): r for r in data}
    new, old = by_run(rows), by_run(baseline)

    def show(r):
        if not r:
            return "-"
        return "ERROR" if r["error"] else f"{r['result']} L{r['highest_level']}"

    print(f"\n| PR | rerun run 1 | rerun run 2 | {label} run 1 | {label} run 2 |")
    print("| --- | --- | --- | --- | --- |")
    for pr in prs:
        print(f"| #{pr} | {show(old.get((pr, 1)))} | {show(old.get((pr, 2)))} "
              f"| {show(new.get((pr, 1)))} | {show(new.get((pr, 2)))} |")
    for name, data in (("rerun (effort low, adaptive thinking)", old), (label, new)):
        both = [pr for pr in prs if data.get((pr, 1)) and data.get((pr, 2))]
        agree = sum(1 for pr in both if same(data[(pr, 1)], data[(pr, 2)]))
        print(f"{name}: same result twice on {agree}/{len(both)} PRs")
    measured = [r for r in rows if r["output_tokens"]]
    if measured:
        def mean(key):
            return sum(float(r[key]) for r in measured) / len(measured)
        print(f"{label}: per call {mean('input_tokens'):.0f} input tokens, "
              f"{mean('output_tokens'):.0f} output tokens, {mean('seconds'):.1f} s (n={len(measured)})")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--effort", required=True, choices=["low", "medium", "high"])
    parser.add_argument("--thinking", required=True, choices=["adaptive", "disabled"])
    parser.add_argument("--prs", type=int, nargs="+", default=DEFAULT_PRS)
    parser.add_argument("--runs", type=int, default=2)
    parser.add_argument("--reason-first", action="store_true", help="Ask for each reason before its status")
    parser.add_argument("--dry-run", action="store_true", help="Check inputs only; no API calls")
    args = parser.parse_args(argv)

    if detector.INSTRUCTIONS.count(STATUS_FIRST) != 1:
        sys.exit("The detector's output format changed; update STATUS_FIRST in this script.")
    label = f"{args.effort}-{args.thinking}" + ("-reason-first" if args.reason_first else "")
    out_dir = rerun_ai.DATA / "setups" / label
    results_path = rerun_ai.DATA / "setups" / f"{label}.csv"
    checklists = sorted(rerun_ai.OUT_DIR.glob("*.md"))
    if len(checklists) != 1:
        sys.exit("Expected the one checklist rerun_ai.py made in data/reruns/; run it first.")
    checklist = checklists[0]
    ai_rows = {int(r["pr"]): r for r in read_csv(rerun_ai.DATA / "ai_results.csv")}
    unknown = [pr for pr in args.prs if pr not in ai_rows]
    if unknown:
        sys.exit(f"Not in ai_results.csv: {unknown}")
    todo = [(run, pr) for run in range(1, args.runs + 1) for pr in args.prs
            if not (out_dir / f"run{run}" / f"pr-{pr}.json").exists()]
    if args.dry_run:
        print(f"OK: checklist {checklist.name[:7]}, PRs {args.prs}. Would make {len(todo)} calls with "
              f"{rerun_ai.MODEL}, effort {args.effort}, thinking {args.thinking}"
              f"{', reason before status' if args.reason_first else ''}. Results: data/setups/{label}/")
        return 0
    if not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("Set ANTHROPIC_API_KEY first.")
    if not os.environ["ANTHROPIC_API_KEY"].isascii():
        sys.exit("ANTHROPIC_API_KEY has non-ASCII characters; set it to the real key (it starts with sk-).")

    patch_claude_request(args.effort, args.thinking)
    if args.reason_first:
        detector.INSTRUCTIONS = detector.INSTRUCTIONS.replace(STATUS_FIRST, REASON_FIRST)
    previous = {(int(r["pr"]), int(r["run"])): r for r in read_csv(results_path)}
    prs = rerun_ai.pull_requests()
    rows = []
    for run in range(1, args.runs + 1):
        (out_dir / f"run{run}").mkdir(parents=True, exist_ok=True)
        for pr in args.prs:
            out = out_dir / f"run{run}" / f"pr-{pr}.json"
            if out.exists():
                rows.append(previous.get((pr, run)) or rerun_ai.result_row(pr, run, out))
                continue
            print(f"run {run}, PR #{pr} ...", flush=True)
            calls.clear()
            api_errors.clear()
            row = ai_rows[pr]
            with tempfile.TemporaryDirectory() as tmp:
                body = Path(tmp, "body.md")
                body.write_text(prs.get(pr, {}).get("body") or "", encoding="utf-8")
                try:
                    code = detector.main([
                        "--provider", rerun_ai.PROVIDER, "--model", rerun_ai.MODEL, "--repo-path", str(ROOT),
                        "--checklist-path", str(checklist), "--base-ref", row["base_sha"],
                        "--head-ref", row["head_sha"], "--pr-title", prs.get(pr, {}).get("title", row["title"]),
                        "--pr-body-file", str(body), "--output", str(Path(tmp, "report.md")),
                        "--json-output", str(out)])
                    error = "" if not code and out.exists() else "detector failed; see the error above"
                except (Exception, SystemExit) as exc:  # one failed PR must not stop the others
                    error = f"{type(exc).__name__}: {exc}"
            if error and api_errors:
                error = api_errors[-1]
            usage = calls[-1] if calls else {"input_tokens": "", "output_tokens": "", "seconds": "", "reason_first": ""}
            if error:
                print(f"  {error}")
                out.unlink(missing_ok=True)
                rows.append({"pr": pr, "run": run, **usage, "error": error})
                if not any(not r["error"] for r in rows):
                    sys.exit(f"The first call failed, so nothing else was run: {error}")
                continue
            rows.append({**rerun_ai.result_row(pr, run, out), **usage})
    # Keep the results of PRs and runs this call did not cover.
    done = {(int(r["pr"]), int(r["run"])) for r in rows}
    kept = [r for key, r in previous.items() if key not in done]
    with results_path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS, restval="", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(sorted(kept + rows, key=lambda r: (int(r["run"]), int(r["pr"]))))
    print(f"Wrote {len(rows)} results to {results_path}.")
    compare(read_csv(results_path), read_csv(rerun_ai.RESULTS), args.prs, label)
    return 0


if __name__ == "__main__":
    sys.exit(main())
