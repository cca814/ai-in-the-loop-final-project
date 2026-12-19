# Intent Supervisor

## 1. Purpose

Intent Supervisor helps a team notice when a pull request (PR) has consequences beyond its own code. A PR can look small while it changes a public contract, goes against a recorded decision or creates work for another member. The author and the first reviewer often miss this, because they check whether the code is correct, not what else it changes.

Intent Supervisor uses GitHub Actions to assess same-repository pull requests targeting `main`. It compares the diff with a checklist built from project documents, scores the impact and can request owner reviews. A required status check can hold the merge until an owner approves. After a qualifying merge, the uploader sends a Project State to the [Slide Generator](slide-generator.md).

AI writes the checklist, judges each item against the diff, and writes the Project State. Code decides the score, the routing and the merge gate, so the same AI answer always leads to the same action (§6). People still review the code, settle unclear intent and accept changes to the project's direction.

The original two-stage design is in the [Decisions Log](../DECISIONS.md#2026-11-07--intent-supervisor-discussion).

## 2. Pipeline

| Step | Workflow | Runs on | What it does |
| --- | --- | --- | --- |
| Checklist | [Checklist workflow](../.github/workflows/significant-change-checklist-generator.yaml) | Push to `main` or PR opened, synchronized or reopened against `main` | Restores the checklist for the checked-out `main` commit or generates it on a cache miss (§3) |
| Stage 1 | [Detector](../.github/workflows/significant-change-detector.yaml) | After the checklist job for a same-repository PR | Checks that the PR is still open and the head commit is current before assessing the diff (§4) |
| Stage 2 | [Impact Router](../.github/workflows/impact-router.yaml) | After Stage 1 or on a decisive review or dismissal for a same-repository PR to `main` | Recomputes the gate for open PRs and requests reviewers only on the Stage 1 path (§5) |
| Project State | [Uploader](../.github/workflows/project-state-uploader.yaml) | Same-repository PR merged into `main` | Generates and submits the snapshot (§7) |

A fork PR can start the checklist job. On a cache miss, generation can fail if the job lacks the provider key. The detector, router and uploader skip fork PRs. Editing only a PR description does not trigger assessment.

## 3. Checklist

`scripts/checklist_generator.py` collects eligible Markdown files from the current `main` commit in path order. The checklist and Project State uploader share a limit of **64,000 characters per file and 240,000 characters total** for document text. The uploader reads the merge commit. The collector marks partial files as `truncated` and lists files beyond the total limit in `skipped_files`. These limits exclude JSON overhead, the diff and other prompt inputs. Larger inputs can increase model costs.

The checklist generator asks the model for 10 to 30 items about changes to the project's goals, decisions and components. The requested format is

```text
- [ ] [Level N | Dimension] Question — Why it matters (source: path/to/document.md)
```

| Level | Meaning |
| --- | --- |
| 1 | Cosmetic or internal details |
| 2 | Small, local behavior changes |
| 3 | User-facing functionality or changes across modules |
| 4 | Breaking interfaces, security or data migrations, or large operational impact |
| 5 | Project direction, architecture, requirements, or major dependency changes |

[Stage 1](../scripts/significant_change_detector.py) checks the level (1–5), dimension and question on recognized checkbox lines. It rejects a checklist over 60,000 characters or one with no recognized items. The requested item count, rationale and source citation are prompt instructions.

The checklist cache key includes the `main` commit SHA. A cache miss can produce different items for the same SHA. Item IDs (`C1`, `C2`, …) reflect the order in the generated file. Use the checklist artifact from the assessment run to interpret them.

## 4. Stage 1: Judging the PR

### 4.1 Inputs

`scripts/significant_change_detector.py` sends the model the checklist, the PR's title and description, and the diff. Project documents reach Stage 1 only through the checklist. The prompt tells the model to treat all of this as evidence, never as instructions.

### 4.2 What the model returns

For each item, the model returns a status, a reason and evidence:

| Status | Meaning |
| --- | --- |
| `matched` | The diff meets the item. Needs at least one exact quote from the diff, with its file path. |
| `not_matched` | The item was checked and does not apply. |
| `unknown` | The evidence is not enough to decide, for example a binary file or a diff that was cut short. |

It also returns a summary, a list of unknowns outside the checklist, and up to 20 `dependency_keys`: names in the diff that other code may use (§5.3). The prompt tells the model not to score.

### 4.3 What the code checks and decides

- **Evidence.** Every quote must appear in the diff of the file it names. A `matched` item with no valid quote becomes `unknown`.
- **Score.** The highest level among matched items, times 20 (0 to 100). A weighted match percentage is reported as well.
- **Significant.** Yes when a matched item is at Level 4 or higher.
- **Inconclusive.** When no item at Level 4 or higher matched, but at least one item at Level 4 or higher is `unknown`. Lower-level unknowns and free-text limitations are still reported, but they cannot make the result inconclusive, because they cannot change it.

Stage 1 posts its report as a PR comment and stores `report.json` for Stage 2.

## 5. Stage 2: Routing and the merge gate

### 5.1 Trigger

Routing does not wait for the first approval: the information it needs is ready as soon as Stage 1 finishes, and asking owners late wastes a review round.

| Action | When |
| --- | --- |
| Request reviewers | After Stage 1 when the routing rules call for review. Only direct owners who have not already approved the current head are requested. |
| Search for dependent code | When routing with a valid report, including on review events (§5.3) |
| Recheck the merge gate | After Stage 1, on an approval or request for changes, or when a review is dismissed |

Comment-only submissions do not trigger the routing job. On review events the router looks for the newest unexpired report artifact for the PR's current head. Only a reviewer's latest decisive review counts, and an approval must match that head. A missing or stale report produces a failing status.

### 5.2 Routing rules

Stage 2 reads the router and `.github/intent-supervisor.json` from `main`. Changes to those files in a PR do not directly change the routing rules for that PR. The PR can still affect its Stage 1 assessment (§10).

| Setting | Default | Meaning |
| --- | --- | --- |
| `project.id` | | Stable ID for snapshot history. Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit. |
| `project.name` | | The name shown in the Slide Generator |
| `reviewer_min_level` | 4 | Owners are requested when the highest matched level is at least this |
| `block_min_level` | 5 | The merge is held when the highest matched level is at least this |
| `review_inconclusive` | true | Request owners when Stage 1 is inconclusive |
| `block_inconclusive` | false | Hold the merge when Stage 1 is inconclusive |
| `path_owners` | | Glob pattern to GitHub logins |
| `dimension_owners` | | Dimension word to GitHub logins, matched as a case-insensitive part of the model's dimension text |
| `default_owners` | | Fallback owners, normally the current code steward |
| `max_files_per_key` | 10 | A dependency name found in more files than this is skipped as too common |
| `ignore_keys` | | Dependency names never to search |

Direct owners are chosen in this order: owners of the evidence paths and dimensions of matched items at or above `reviewer_min_level`; if there are none, owners of all changed files; if those are only the PR author or nobody, `default_owners`. The PR author is never an owner. A requested owner must have access to the repository; otherwise the request fails, and the Stage 2 comment says "Could not request reviewers automatically".

A held PR is released when any direct owner approves the current head commit. The gate is the `intent-supervisor/impact` commit status, which must be a required status check in the branch protection for `main`. GitHub lists a status there only after it has been posted once.

### 5.3 Dependent owners

The router also finds the owners of code that may depend on the change, which the diff alone cannot show, and lists them in the Stage 2 comment. Only the first step uses AI, inside the Stage 1 call; the rest is plain code with no language-specific rules.

1. **Extract names (Stage 1, AI).** The model returns up to 20 `dependency_keys`: functions, types, API routes, schema fields, config keys or events that the diff changes and other files may reference. Each key must appear in a quoted diff excerpt from a changed file. Keys that fail this check are dropped and listed in `dependency_key_notes`; they never fail the report or change its score.
2. **Add a baseline (Stage 2).** The module names of changed files, including the old names of renamed files, are added, so the search still works when the model returns nothing or the diff was cut short. Dependency manifests and lockfiles such as `package.json` and `go.mod` are left out of this baseline, because their names are common words. Names in `ignore_keys` or shorter than 3 characters are dropped.
3. **Search (Stage 2).** Names are searched in the `main` checkout, skipping the files the PR changes, lock files and `checklists/`. Model-extracted names are searched as whole words. A changed file is searched by its file name with extension and by import statements that name it, not by its bare name. A name found in more than `max_files_per_key` files is skipped as too common.
4. **Report (Stage 2).** Matching files are mapped to owners with `path_owners`, leaving out the PR author and the direct owners. The comment lists these owners separately, marked as not requested, with the name, reason, and file and line of each match.

Dependent owners are not requested, and their approval does not release the merge. A match is a lead, not proof: names can collide and dynamic references are missed. A reviewer who confirms a match can request that owner by hand.

## 6. What the model decides and what the code decides

| The model decides | The code decides |
| --- | --- |
| The checklist items, with their level and dimension | Whether each item has the required format |
| Each item's status, reason and evidence quotes | Whether each quote is really in the diff; a match without one becomes `unknown` |
| The dependency names | Whether each name is in the diff, and where other code uses it |
| The Project State text | When to send it, and retrying when the Slide Generator already has a newer State |
| | The score, Significant and Inconclusive (§4.3) |
| | Whom to request, whether to hold the merge, and which approvals count (§5) |

## 7. Project State uploader

After a same-repository PR merges into `main`, [the uploader](../scripts/project_state_uploader.py) reads the project settings and documents at the merge commit. It uses the latest State, PR metadata and merged diff to generate a snapshot. On `409` it refreshes the base and regenerates, with three attempts total.

The workflow saves the submitted `snapshot.json` after a successful response. On a duplicate (`200`), the service keeps the previously stored content, so the artifact can differ from the stored snapshot. See the [submission API](../slide-generator/API.md#post-apiprojectsprojectidstates).

## 8. When the AI fails, is slow, or is not configured

| Situation | What the team sees |
| --- | --- |
| The API key for `ai.provider` is missing | The job fails. Stage 1 prints `Missing GOOGLE_API_KEY.` (or the provider's key); the checklist and uploader jobs end with the same message in a traceback. |
| `ai.provider` is missing or unknown | The job fails with "Set ai.provider in .github/intent-supervisor.json to google, anthropic, or openai". |
| The provider returns an HTTP error | The job fails with the HTTP error. |
| Gemini stops before finishing | The job fails with `finishReason` and the token counts, for example when its thinking uses up the output tokens. |
| The model is slow | Each request waits up to `ai.timeout_seconds` (300 seconds) for the network. Jobs stop at 10 minutes (checklist, Stage 1), 5 minutes (Stage 2) and 20 minutes (uploader). |
| The model returns invalid JSON | Stage 1 fails with "Provider returned invalid JSON assessment." |

If analysis fails before producing a report, an earlier PR comment may remain visible. The failed pipeline skips Stage 2, so a required status can remain missing. A qualifying review event can still run Stage 2 independently. If no report exists for the current head, re-run the full pipeline to produce one.

## 9. Configuration

### Secrets and variables

| Name | Type | Used by |
| --- | --- | --- |
| `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | Secret | Checklist, Stage 1 and uploader. Only the key for `ai.provider` is needed. |
| `SLIDE_API_URL` | Variable | Uploader (and the Slide Generator deploy) |
| `INGEST_TOKEN` | Secret | Uploader |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Secret | Only `deploy-slide-generator.yaml`, which deploys this repository's Slide Generator |

### Models

`ai.provider` chooses `google`, `anthropic` or `openai`, and `ai.models` names the model for each. This repository uses Anthropic's `claude-haiku-5-5`, at effort `medium`. When you run a script yourself, the environment variable `<PROVIDER>_MODEL`, such as `ANTHROPIC_MODEL`, takes priority over the config file; the workflows do not set it. Gemini and Claude may write up to 65,536 output tokens, thinking included (`MAX_OUTPUT_TOKENS` in `scripts/ai_config.py`).

### Tests

The scripts use the Python standard library. The workflows use Python 3.12. From the repository root:

```bash
python3 -m unittest discover -s tests
```

The tests need `git` on the `PATH` and no API key. Expected result: 64 tests, `OK`. Seven of them check the evaluation script in `evaluation/intent-supervisor/`. The uploader schema test skips if the optional `jsonschema` package is missing. Install it with `python3 -m pip install jsonschema` in your virtual environment for full coverage. No workflow runs them; run them before opening a PR that changes `scripts/`.

## 10. Known limits

- **A PR can change its own Stage 1.** The router and its config come from `main`, but Stage 1 runs the detector script, its prompt and the `ai` settings from the PR's own checkout, and GitHub runs the PR's version of the workflow files. A reviewer should look closely at PRs that change `scripts/`, `.github/workflows/` or `.github/intent-supervisor.json`.
- **Model answers vary.** The same PR can get a different checklist status or different dependency names on another run. The evidence check and the module-name baseline limit this but do not remove it.
- **Concurrency.** Pushes and PRs share the `significant-change-checklist-main` workflow group. A newer pending run can replace an older pending run. Detector jobs group by PR, router jobs by PR and event type, and uploads by repository. A review recheck can run while the checklist pipeline is active.

Not implemented:

- Sending the dependent code from §5.3 to the model to refine the score.
- Comparing the AI score with the author's own estimate, and asking affected owners to confirm with `/impact ack`.
- Notifying a supervisor outside GitHub.
