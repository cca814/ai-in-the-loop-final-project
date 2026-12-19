"""Compare the Intent Supervisor's Stage 1 results with human labels, and with itself.

Inputs, all in this folder:
- labels/<name>.csv: one sheet per rater, `needs_reviewer` = yes or no per PR (blank = not labeled).
- data/ai_results.csv: the bot's result on each PR (collect_ai_results.py).
- data/rerun_results.csv: every PR assessed twice with one setup (rerun_ai.py), if present.

Writes results.md. Run from the repository root:

    python3 evaluation/intent-supervisor/analyze.py
"""
import csv
from itertools import combinations
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
BLOCK_LEVEL = 5  # block_min_level in .github/intent-supervisor.json
ANSWERS = {"yes": True, "y": True, "no": False, "n": False}


def load_labels(folder):
    """Return {rater: {pr: True/False}} for every rater with at least one label."""
    raters = {}
    for path in sorted(Path(folder).glob("*.csv")):
        answers = {}
        with path.open(encoding="utf-8") as file:
            for row in csv.DictReader(file):
                value = (row.get("needs_reviewer") or "").strip().lower()
                if not value:
                    continue
                if value not in ANSWERS:
                    raise ValueError(f"{path.name}: PR {row['pr']} has '{value}'; write yes or no.")
                answers[int(row["pr"])] = ANSWERS[value]
        if answers:
            raters[path.stem] = answers
    return raters


def reference(raters):
    """{pr: True/False} by majority of the raters who labeled it; ties are left out."""
    votes = {}
    for answers in raters.values():
        for pr, answer in answers.items():
            votes.setdefault(pr, []).append(answer)
    ref = {}
    for pr, answers in votes.items():
        yes = sum(answers)
        if yes * 2 != len(answers):
            ref[pr] = yes * 2 > len(answers)
    return ref, sorted(pr for pr in votes if pr not in ref)


def asks_reviewer(row):
    """The workflow requests a reviewer for Yes and for Inconclusive (review_inconclusive)."""
    return row["result"] in ("Yes", "Inconclusive")


def blocks(row):
    return row["result"] == "Yes" and int(row["highest_level"] or 0) >= BLOCK_LEVEL


def cohen_kappa(a, b):
    """Cohen's kappa for two equal-length lists of booleans; None when undefined."""
    n = len(a)
    if n == 0:
        return None
    observed = sum(x == y for x, y in zip(a, b)) / n
    pa, pb = sum(a) / n, sum(b) / n
    expected = pa * pb + (1 - pa) * (1 - pb)
    return None if expected == 1 else (observed - expected) / (1 - expected)


def pct(part, whole):
    return f"{part}/{whole} ({part / whole:.0%})" if whole else "n/a"


def fmt(value):
    return "n/a" if value is None else f"{value:.2f}"


def prs(rows):
    return ", ".join(f"#{r['pr']}" for r in rows) or "none"


def against_humans(ai_rows, ref, heading, note):
    """Markdown: how often the AI asked for a reviewer when the humans said one was needed."""
    rows = [r for r in ai_rows if int(r["pr"]) in ref]
    needed = [r for r in rows if ref[int(r["pr"])]]
    not_needed = [r for r in rows if not ref[int(r["pr"])]]
    asked = [r for r in rows if asks_reviewer(r)]
    missed = [r for r in needed if not asks_reviewer(r)]
    extra = [r for r in not_needed if asks_reviewer(r)]
    return [heading, "", note, "",
            "| | Humans: needs a reviewer | Humans: does not |",
            "| --- | --- | --- |",
            f"| AI asked for a reviewer (Yes or Inconclusive) | {len(needed) - len(missed)} | {len(extra)} |",
            f"| AI did not (No) | {len(missed)} | {len(not_needed) - len(extra)} |",
            "",
            "| Measure | Value |", "| --- | --- |",
            f"| **Detection rate**: PRs that need a reviewer and got one | {pct(len(needed) - len(missed), len(needed))} |",
            f"| Of those, judged Yes (not only Inconclusive) | {pct(sum(r['result'] == 'Yes' for r in needed), len(needed))} |",
            f"| False alarms: PRs that do not need a reviewer but got one | {pct(len(extra), len(not_needed))} |",
            f"| Agreement with the humans | {pct(len(rows) - len(missed) - len(extra), len(rows))} |",
            f"| Reviewer requests that the humans agree with | {pct(len(asked) - len(extra), len(asked))} |",
            "",
            f"Missed: {prs(missed)}. False alarms: {prs(extra)}.", ""]


def rater_agreement(raters):
    names = sorted(raters)
    if len(names) < 2:
        return ["## 3. Do the raters agree?", "",
                "Needs two raters or more; with one, the human answer is that rater's.", ""]
    lines = ["## 3. Do the raters agree?", "",
             "| Raters | PRs both labeled | Same answer | Cohen's kappa |", "| --- | --- | --- | --- |"]
    for a, b in combinations(names, 2):
        common = sorted(set(raters[a]) & set(raters[b]))
        xa, xb = [raters[a][p] for p in common], [raters[b][p] for p in common]
        lines.append(f"| {a} / {b} | {len(common)} | {pct(sum(x == y for x, y in zip(xa, xb)), len(common))} "
                     f"| {fmt(cohen_kappa(xa, xb))} |")
    return lines + [""]


def consistency(rerun_rows):
    """Markdown comparing the first two same-setup runs of each PR."""
    by_pr = {}
    for row in rerun_rows:
        if not row.get("error"):
            by_pr.setdefault(int(row["pr"]), {})[int(row["run"])] = row
    pairs = [(runs[1], runs[2]) for _, runs in sorted(by_pr.items()) if 1 in runs and 2 in runs]
    failed = sum(1 for row in rerun_rows if row.get("error"))
    same = lambda test: pct(sum(test(x) == test(y) for x, y in pairs), len(pairs))  # noqa: E731
    flips = [x for x, y in pairs if {x["result"], y["result"]} == {"Yes", "No"}]
    differ = [x for x, y in pairs if asks_reviewer(x) != asks_reviewer(y)]
    return ["## 4. Does the AI give the same answer twice?", "",
            f"Each PR was assessed twice with the same setup. PRs with both runs: {len(pairs)}; "
            f"failed calls: {failed}.", "",
            "| Measure | Value |", "| --- | --- |",
            f"| **Same reviewer decision** (asked for a reviewer or not) | {same(asks_reviewer)} |",
            f"| Same block decision (Yes at Level {BLOCK_LEVEL}) | {same(blocks)} |",
            f"| Same result (Yes / Inconclusive / No) | {same(lambda r: r['result'])} |",
            f"| Same highest matched Level | {same(lambda r: r['highest_level'])} |",
            f"| Same matched checklist items | {same(lambda r: r['matched'])} |",
            f"| Cohen's kappa, Yes against not Yes | "
            f"{fmt(cohen_kappa([x['result'] == 'Yes' for x, _ in pairs], [y['result'] == 'Yes' for _, y in pairs]))} |",
            f"| Yes in one run and No in the other | {len(flips)} |",
            "", f"Reviewer decision differs on: {prs(differ)}.", ""]


def setups(ai_rows):
    lines = ["## 5. Which AI setup produced the bot's results", "",
             "| Provider | Model | PRs | Yes | Inconclusive | No |", "| --- | --- | --- | --- | --- | --- |"]
    for provider, model in sorted({(r["provider"], r["model"]) for r in ai_rows}):
        rows = [r for r in ai_rows if (r["provider"], r["model"]) == (provider, model)]
        lines.append(f"| {provider} | {model} | {len(rows)} | "
                     + " | ".join(str(sum(r["result"] == x for r in rows)) for x in ("Yes", "Inconclusive", "No"))
                     + " |")
    return lines + ["", "The checklist is regenerated when main changes, so PRs were also judged against "
                    "different checklists (column `checklist_items` in data/ai_results.csv).", ""]


def analyze(ai_rows, raters, rerun_rows=None):
    ref, split = reference(raters)
    lines = ["# Intent Supervisor: evaluation results", "",
             "Generated by `evaluation/intent-supervisor/analyze.py`. Do not edit by hand.", "",
             f"Raters: {', '.join(sorted(raters)) or 'none yet'}. PRs with a human answer: {len(ref)}"
             f" (raters split evenly on {len(split)}: {', '.join(f'#{p}' for p in split) or 'none'}). "
             f"PRs assessed by the AI: {len(ai_rows)}.", "",
             "A PR needs a reviewer when most raters said yes. The workflow asks for a reviewer when the AI "
             "answers Yes or Inconclusive (`review_inconclusive: true`).", ""]
    if rerun_rows:
        first = [r for r in rerun_rows if r["run"] == "1" and not r.get("error")]
        lines += against_humans(first, ref, "## 1. Detection rate",
                                "AI answers from the same-setup rerun, run 1: one model and one checklist for every PR.")
    lines += against_humans(ai_rows, ref, "## 2. Detection rate of the bot's own comments",
                            "The answers the bot posted on each PR, from four AI setups and many checklists.")
    lines += rater_agreement(raters)
    if rerun_rows:
        lines += consistency(rerun_rows)
    lines += setups(ai_rows)
    return "\n".join(lines)


def read_csv(path):
    with path.open(encoding="utf-8") as file:
        return list(csv.DictReader(file))


def main():
    rerun = DATA / "rerun_results.csv"
    report = analyze(read_csv(DATA / "ai_results.csv"), load_labels(HERE / "labels"),
                     read_csv(rerun) if rerun.exists() else None)
    (HERE / "results.md").write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    sys.exit(main())
