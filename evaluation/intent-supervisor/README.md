# Intent Supervisor: does it ask for a reviewer when one is needed?

This folder measures Stage 1 of the Intent Supervisor against the first criterion in [evaluation_plan.md](../../evaluation_plan.md): the AI should detect the changes that need a person's attention. It answers two questions:

1. **Detection rate.** Of the PRs that people say need a reviewer, how many did the AI send to one?
2. **Consistency.** Does the AI give the same answer when it judges the same PR twice?

| File | What it is |
| --- | --- |
| `labels/<name>.csv` | One sheet per teammate: `yes` or `no` for each PR. |
| `analyze.py` | Compares the labels with the AI, and the AI with itself, and writes `results.md`. |
| `results.md` | The numbers for the CP3 report. Generated; do not edit. |
| `collect_ai_results.py` | Reads the bot's answer on every PR it assessed and writes `data/ai_results.csv`. |
| `rerun_ai.py` | Runs Stage 1 again on every PR with one setup, twice, and writes `data/rerun_results.csv` and `data/reruns/`. Calls the paid API. |
| `try_setup.py` | Runs Stage 1 on a few PRs with another effort and thinking setting and compares the answers, tokens and seconds with the rerun. Writes `data/setups/`. Calls the paid API. |
| `data/` | The AI's answers: the bot's comments, the rerun and the setups tried. |

## How to label (about 30 minutes)

Each of the four of us labels alone, in our own sheet; `analyze.py` takes the majority answer as the human answer and also reports how often we agree. If someone cannot finish, leave their sheet blank: the script skips it.

1. Open your own sheet, `labels/<your name>.csv`. Do not open anyone else's sheet, `data/` or `results.md` until you have finished.
2. For each PR, open the `files_url` link and read the diff and the description. **Do not read the github-actions "Significant Change Report" comment**: it shows the AI's answer.
3. In `needs_reviewer`, write `yes` if the PR should have been seen by an owner before merging, and `no` if not. As a guide, `yes` means Level 4 or 5 on the checklist's scale: a change to the project's direction, architecture, requirements or a major dependency; a breaking interface; security or data migration; or a large operational impact.
4. Use `note` for anything that made the choice hard. Leave `needs_reviewer` blank only if you cannot judge the PR.
5. Commit only your own sheet.

## How to get the numbers

```bash
python3 evaluation/intent-supervisor/analyze.py
```

To refresh the AI results first, fetch the PR heads so the script can read which AI setup each PR used:

```bash
git fetch origin '+refs/pull/*/head:refs/remotes/origin/pr/*'
python3 evaluation/intent-supervisor/collect_ai_results.py
```

## Same-setup rerun

The original results mix four AI setups and many checklists. `rerun_ai.py` assesses every PR again with Claude Haiku 5.5 at the effort set in `scripts/ai_config.py`, against one checklist built from main, and does it twice, so `analyze.py` can report whether the AI gives the same answer twice (section 4 of `results.md`). Section 1 of `results.md` uses its first run.

```bash
export ANTHROPIC_API_KEY=sk-...   # in your own terminal; never commit it or paste it into a chat
python3 evaluation/intent-supervisor/rerun_ai.py --dry-run
python3 evaluation/intent-supervisor/rerun_ai.py --runs 2
python3 evaluation/intent-supervisor/analyze.py
```

It makes one checklist call and one call per PR per run (71 calls for 35 PRs and two runs, about US$0.30 on 2026-12-15 prices). If it stops, start it again: finished PRs are skipped. It needs the scripts from PR #71, which raise Claude's output limit.

The results in `data/rerun_results.csv` and `data/reruns/` were made at effort `low` with `max_tokens` 32000, the setting before the switch to `medium` and 65536. Running it again now uses the new setting.

## Limits to state in the report

- The AI results come from four setups: before 2026-11-30 the provider is unknown (the workflow used whichever API key was set), then Claude Haiku 5.5, Gemini 3.5 Flash-Lite, Gemini 4 Hydrogen and Claude Haiku 5.5 again. `analyze.py` lists them in section 5.
- The checklist is regenerated each time main changes, so PRs were judged against checklists of 9 to 27 items.
- The raters are the authors of these PRs, not outside reviewers, and each author knows their own PRs. With four raters a PR can split two to two; `analyze.py` leaves those out and lists them.
- A yes or no label cannot show whether the AI's Level is right, only whether a reviewer was needed.
- The original results come from one assessment per head commit; only the rerun shows whether the AI gives the same answer twice.
- The rerun judges every PR against today's checklist, which knows decisions made after the older PRs were opened.
