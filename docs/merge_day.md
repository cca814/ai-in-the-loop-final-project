# Merge Day: Team Worksheet
## One session, all four of you together | about 60 minutes (plus ~15 minutes of steward prep) | one worksheet per team

**What this is.** A team session to get `main` clean and running before you submit CP2: every open pull request merged or closed, conflicts resolved together, and the prototype running from beginning to end on a fresh copy.

**What this is not.** It is not a sprint to add features. **Nothing new goes in today.** If someone finishes a feature during the session, it waits for the next pull request after merge day.

**When.** After the walking skeleton and **before you submit CP2** (Monday, November 23, end of day): by **2026/11/29**. Leave time to fix what it uncovers. All four of you, in the same room or on one call with one shared screen.

**What you hand in (for CP2).**
1. The **merge plan entry in `DECISIONS.md`** (Part 0), with its **outcome** added at the end (Part 4)
2. This worksheet, saved in your repository as `docs/merge_day.md`

**How to use it.** One person types into this file while everyone talks; swap the typist at each part. ★ marks the parts to protect if time runs short. If you run out of time, write down what is left, and hand in what you have.

---

## Part 0 ★ | The steward's merge plan (before the session, ~15 min, the current code steward)

Write this as a new entry in `DECISIONS.md` **before** the session, so everyone can read it first.

**List every open branch and pull request:**

| # | Branch / PR | What it does (one line) | Author | Ready? (yes / needs work / close it) | Touches the same files as… |
|---|---|---|---|---|---|
| 1 | #30 `brian/intent-supervisor-stage2` | Adds the impact router, which requests reviewers for significant changes | Brian | Merged on 2026-11-29, before this session | `.github/workflows/significant-change-checklist-generator.yaml`, `scripts/significant_change_detector.py` |
| 2 | #28 `Eddy/add-test` | Adds the end-to-end API tests (`npm run test:api`) | Eddy | Merged on 2026-11-29, before this session | `slide-generator/package.json` (#29) |
| 3 | #29 `feat/report-frontend` | Adds the report editing page | Ray | Yes, rebased on `main` | `README.md`, `slide-generator/README.md`, `slide-generator/package.json`, `DECISIONS.md` (#27, #28) |
| 4 | #27 `CP2` | Adds the walking skeleton worksheet and the Slide Generator setup guide | Eddy | Merged on 2026-11-29, before this session | `README.md`, `slide-generator/README.md` (#29) |
| 5 | #31 `brian/project-state-uploader` | After a PR is merged, builds the Project State and submits it to `POST /states` | Brian | Yes, rebased on `main` | No other open PR |
| 6 | #32 `aron/update-readme` | Adds a quick start for the Intent Supervisor to `README.md` | Aron | Yes, rebased on `main` | `README.md` (#27, #29) |
| 7 | #33 `feat/report-backend` | Connects the report page to the Project State API and Gemini, and adds local Slidev exports | Ray | Yes, rebased on `main` | `README.md`, `slide-generator/README.md`, `docs/slide-generator.md` (#27, #29, #32) |
| 8 | #25 `feat/report-agent` | The earlier report agent PR | Ray | Close it | — |

**Merge order** (and why this order: for example "small and independent first", "the shared data model before the features that use it"):

> Already merged before this session, on 2026-11-29: #27 (00:32), #30 (00:41) and #28 (00:45).
>
> 1. #29, the report page, because the READMEs and `package.json` it changes were updated by #27 and #28, which are already in `main`.
> 2. #31, because merging it runs the uploader, which then submits a Project State for every later merge.
> 3. #32, the Intent Supervisor quick start, after #31, so that its merge also shows the uploader submitting the next Project State.
> 4. #33, the report backend, after #29 and #31, because it builds on the #29 page and reads the Project State that the uploader stores.

**Conflicts we expect** (which files, between which PRs):

> None. Every branch is rebased onto `main` before it is merged, so each PR already contains the PRs merged before it. After rebasing #29, check that the setup steps from #27 and the `test:api` script from #28 are still in the READMEs and `package.json`.

**What "done" means today** (one sentence: what must run end to end?):

> On `main`, three things run end to end:
>
> 1. **A reviewer is added automatically:** a pull request whose significant change score is higher than the predefined threshold gets a reviewer added.
> 2. **A snapshot is uploaded when a PR is merged:** the Project State Uploader workflow builds a snapshot and stores it in the database with `POST /api/projects/{projectId}/states`.
> 3. **The Project State is read from the database:** a stored snapshot is returned by `GET /api/projects/{projectId}/state`.

**PRs we will close without merging, and why:**

> #25 `feat/report-agent`: it mixed the frontend, the report agent and mock storage in one large PR. It is replaced by #29 for the frontend and a #33 backend PR that will follow, as agreed in `DECISIONS.md` on 2026-11-28. Delete the branch after closing.

---

## Part 1 | Agree the plan (5 min)

Read the steward's plan together. Change the order if someone sees a problem. Then decide who **drives** (types) for each merge: rotate so at least three of you drive.

| Merge # | Driver | Reviewer on screen |
|---|---|---|
| #29 | Aron | Brian |
| #31 | Eddy | Ray |
| #32 | Ray | Brian |
| #33 | Aron | Eddy |
| Merge-day | Brian | Ray |

---

## Part 2 ★ | Merge one at a time (about 35 min)

For **each** pull request, in plan order:

1. **Update it with `main`** (`git pull origin main` on the branch, or "Update branch" on GitHub)
2. **Conflicts? Resolve them together.** Read both sides out loud. If an AI tool proposes a resolution, the driver explains what it keeps and what it drops **before** you accept it. If nobody can explain it, resolve that part by hand
3. **Run the tests and the app** on the branch
4. **Review and merge** (the reviewer on screen approves, with at least one real comment if they have one)
5. **Run the tests and the app again on `main`**. Only then go to the next one

| # | PR | Conflicts? (where) | How we resolved them | Tests after merge (pass / fail) | App runs on `main`? |
|---|---|---|---|---|---|
| 1 | #29 | None | Rebased onto `main` before merging | Pass: `npm run test:api` 17/17 against production, run after #31 was also merged | Yes: the Deploy Slide Generator run passed, and `/reports` and `/api/health` respond in production |
| 2 | #31 | None | Rebased onto `main` before merging | Pass: `npm run test:api` 17/17 against production | Yes: the Project State Uploader run passed and stored `gh-run-46272438411` for `ai-in-the-loop-final`, which `GET /api/projects/ai-in-the-loop-final/state` returns |
| 3 | #32 | None | Rebased onto `main` before merging | Not needed: it changes only `README.md` | Yes: the Project State Uploader run passed and stored `gh-run-46273434992`, built on `gh-run-46272438411` from #31 |
| 4 | #33 | None | Rebased onto `main` before merging | Pass: `npm run test:api` 17/17 against production | Yes: the Deploy Slide Generator run passed, and `/reports` and `/api/health` respond in production, the uploader stores a third Project State built on `gh-run-46273434992`, and `/reports` loads `ai-in-the-loop-final` |

**If something breaks on `main`:** stop merging. Fix it now (one small PR), or revert the last merge (`git revert -m 1 <merge commit>`) and write down why. Do not stack more merges on a broken `main`.

---

## Part 3 ★ | The fresh-clone test (10 min)

Someone who is **not** the steward:

1. Clones the repository into a **new folder** (`git clone <repo> merge_day_check`)
2. Follows **only the README** to install and run it
3. Does the **main task** of your tool from start to finish

| | |
|---|---|
| Who did it | Eddy |
| Did the README work without help? (yes / partly / no) | yes |
| What was missing from the README? | none |
| Did the main task work end to end? | yes |
| Any API key or setup step that only one person knows? | all member knew it |

Fix small README gaps now. Anything bigger becomes an issue.

---

## Part 4 ★ | Record the outcome (5 min)

**Add the outcome under the steward's merge plan in `DECISIONS.md`:**

> **Outcome (2026-11-29):** Merged #29, #31, #32 and #33 during the session, after #27, #30 and #28 earlier that day. Closed #25, because #29 and #33 replace it. No conflicts, because every branch was rebased onto `main` before merging. Fresh-clone test by Eddy: worked. `main` is green: the deploy and Project State Uploader runs passed, and `npm run test:api` passed 17/17 against production. The uploader stored a Project State after each of #31, #32 and #33, each built on the one before, and the report page reads the latest one with `GET /api/projects/ai-in-the-loop-final/state`. Slidev exports run only on a local server; production returns 403 for them by design. Left for after CP2: issues #21, #23 and #24.

**Team check** (honestly, in a line each):

1. What made merging harder than it needed to be? (for example: long-lived branches, big PRs, two people editing the same file)

   > #25 grew into a long-lived PR of more than 100 files that mixed the frontend, the report agent and mock storage, so it could not be reviewed and was closed and split into #29 and a later backend PR. Several PRs also edited the same READMEs, which left two setup sections that disagreed on the Node.js version.

2. One habit we will change for Phase 3:

   > Keep each PR small and focused on one part, keep rebasing onto `main` before merging, and run `npm run test:api` after every merge instead of once at the end.

3. Could each of us run the prototype and do the main task without help? If not, who will practise with whom before CP2?

   > Not yet. Only Eddy ran the fresh-clone test today, and the Firebase values are shared by Eddy in a private message. Before Phase 3, each of the others will follow the README on their own machine once, with Eddy available for questions.

---
