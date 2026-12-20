# Decisions Log

## 2026-09-21 — Initial code steward

**What:** Aron is the initial code steward for the team.  
**Why:** Assigned by team agreement

## 2026-11-04 — Work assignment

**What:** The project is split into two parts: **Intent Supervisor** and **Slide Generator**. Aron and Brian are assigned to the Intent Supervisor, and Eddy and Ray are assigned to the Slide Generator.  
**Who:** All team members.  
**Why:** To speed up development by dividing the work into parts that pairs can own independently.

## 2026-11-07 — Intent Supervisor discussion

**What:** Decided to build the Intent Supervisor as a two-stage pipeline:
- **Stage 1 (PR summary):** Runs automatically when a PR is opened or updated. It reads the PR and the existing spec documents (AGENTS.md, DECISIONS.md, README.md, etc.) and produces a PR summary and a significance criteria checklist.
- **Stage 2 (Impact assessment):** Runs after the first reviewer approves the PR. It uses the Stage 1 summary and checklist, the PR, and the codebase to produce an impact score and decide whether to trigger an action: notify the supervisor, add a reviewer, or block the merge.

We also listed candidate features to consider after the core pipeline works:
- **Author self-assessment:** Authors rate the expected impact in the PR template, and the AI flags any dimension where its score differs by 2 or more.
- **Downstream acknowledgment:** When a dimension scores high enough (e.g. public API), the affected teams are tagged and must confirm with `/impact ack`.
- **Reviewer score adjustment (TBD):** Reviewers confirm or override the AI's score with a reason, and overrides are collected to refine the scoring criteria.
- **Review assignment by dimension (TBD):** With multiple reviewers, suggest who reviews which dimension (e.g. security, public API).

**Who:** Aron and Brian.  
**Why:** To agree on an implementation approach before development starts, so both members work from the same design and avoid conflicting changes later.

## 2026-11-08 — Implementation sync-up

**What:** Held an online meeting where the Intent Supervisor pair and the Slide Generator pair presented their implementation plans and reviewed each other's approach. We pointed out areas that need extra care and discussed where the two parts share an interface and what else should be defined together.  
**Outcome:** Both pairs agreed with each other's plans. The Slide Generator pair (Eddy and Ray) will define a data interface for the Intent Supervisor pair to follow. When a PR triggers the GitHub Action, the Intent Supervisor will upload the repository's data in this format to an online database, which the Slide Generator will use as its input.  
**Who:** All team members.  
**Why:** To make sure both parts fit together, catch design problems early through cross-review, and agree on shared definitions before each pair builds further.

## 2026-11-11 — Slide Generator architecture discussion

**What:** Discussed using a frontend and backend to provide a web interface for Stage 2, and using Slidev to generate presentations.  
**Outcome:** Decided to use Next.js deployed on Vercel and Firebase Firestore to store Project State, report drafts, and conversation history. Users will be able to review and manually edit the generated `report.md`, or request changes through an LLM conversation. Once confirmed, the report will be converted into Slidev-compatible `slide.md` and rendered into a presentation using the Slidev CLI.  
**Who:** Ray and Eddy.  
**Why:** To let users review and refine report content before generating presentations, while keeping project data and generated reports accessible through a shared web application.

## 2026-11-18 — Project State schema

**What:** Defined the Project State schema that the Intent Supervisor uses to submit project data to the Slide Generator.  
**Outcome:** The schema and example data are in `slide-generator/schemas/`.  
**Who:** Eddy, in discussion with all team members.  
**Why:** To keep both pairs working from the same data format, so the Intent Supervisor's output can be used directly by the Slide Generator.

## 2026-11-23 — Report and slides storage

**What:** Decided how the web page saves `report.md` and `slides.md`.  
**Outcome:** The user names a file in the web page and saves it. Both file types are stored in Firestore at `projects/{projectId}/reports/{reportId}`, with a `type` of `report` or `slides`. The server assigns the id on the first save, and later saves overwrite the same file, so only the latest content is kept. A file is not tied to a Project State snapshot. The API lists saved files by name and returns the content when one is opened. This replaces the per-snapshot draft in the mock storage and the saved report versions proposed earlier. The API is described in `slide-generator/API.md`.  
**Who:** Eddy and Ray.  
**Why:** A report can cover several Project State snapshots, so saving one draft per snapshot would not work. Earlier versions are not needed, so keeping only the latest content keeps the API simple.

## 2026-11-24 — Project State content as Markdown

**What:** Simplified the Project State schema.  
**Outcome:** The JSON keeps only the fields that the workflow script can fill: `event_id`, `project_id`, `project_name`, `repository`, `source_commit_sha`, `base_state_id`, `updated_at` and the merged `pull_request`. The rest of the state is sent as Markdown in `content`, and the Slide Generator stores it without checking its structure. This replaces `milestones`, `features`, `risks`, `trigger`, `source_refs` and `data_gaps` from the 2026-11-18 schema. The schema and examples are in `slide-generator/schemas/`.  
**Who:** All team members.  
**Why:** The reason why we change the schema is because use markdown to document what PR do can have more flexible content and more detail in code base, so that AI can organize documents for complete PR content.

## 2026-11-26 — Code steward: Eddy

**What:** Eddy takes over the code steward role from Aron for review PR #25.
**Outcome:** Eddy reviews the open pull requests to `main` and leaves at least one real comment before approving each. On #25, Eddy asked whether the next PR will replace the mock data and mock API with the real API and Firestore, and how the report agent should read the Project State after #19 replaces the structured fields with a Markdown `content` field. The role then passes to the steward for the walking skeleton session.  
**Who:** All team members.  
**Why:** Every member serves as code steward at least once.

## 2026-11-28 — Code steward: Brian

**What:** Brian takes over the code steward role from Eddy after PR #27. 
**Who:** All team members.  
**Why:** Every member records as code steward at least once.

## 2026-11-28 — Slide Generator scope and PR split

**What:** Agreed to simplify the Slide Generator website and split the work from [PR #25](https://github.com/cca814/ai-in-the-loop-final-project/pull/25).
**Outcome:** Use English for the website. Keep `report.md` editable and `slides.md` read-only. Disable public GitHub repository URL loading and on-demand repository reading. Deliver two PRs: the frontend first, followed by backend API integration. For now, the backend PR will support only Gemini and remove the other provider implementations and settings; this does not rule out adding providers later.
**Who:** All team members.
**Why:** To reduce UI complexity and review the frontend and backend changes separately.

## 2026-11-28 — Walking skeleton

**What:** Built two thin slices in the walking skeleton session: requesting a reviewer automatically for pull requests with a high significant change score, and reading the Project State back from Firestore with `GET /state`.

**Outcome:** The reviewer step is in #30. The Project State was submitted by hand with an example snapshot instead of by the Intent Supervisor, and report and slide generation were left out. The worksheet is `docs/walking_skeleton.md`, merged in #27.

**Who:** All team members.

**Why:** To get one example through each part before merge day, and to find out early whether the pieces connect.

## 2026-11-29 — Code steward: Ray

**What:** Ray takes over the code steward role from Brian for merge day.

**Outcome:** Ray wrote the merge plan below and reviewed #31 and the merge day PR on screen, leaving at least one real comment before approving each.

**Who:** All team members.

**Why:** Every member serves as code steward at least once, and Ray had not served yet.

## 2026-11-29 — Merge day (steward: Ray)

**What:** Merged the open pull requests and checked that main runs end to end before submitting CP2.

**Plan:** Merge #29, #31, #32 and then #33, and close #25. No conflicts are expected, because every branch is rebased onto main before merging. Done means that a reviewer is added automatically to a pull request with a high significant change score, that a snapshot is uploaded when a PR is merged, and that the Project State is read back with `GET /state`. The worksheet is `docs/merge_day.md`.

**Outcome (2026-11-29):** Merged #29, #31, #32 and #33 during the session, after #27, #30 and #28 earlier that day. Closed #25, because #29 and #33 replace it. No conflicts, because every branch was rebased onto main before merging. Fresh-clone test by Eddy: worked. main is green: the deploy and Project State Uploader runs passed, and npm run test:api passed 17/17 against production. The uploader stored a Project State after each of #31, #32 and #33, each built on the one before, and the report page reads the latest one with `GET /api/projects/ai-in-the-loop-final/state`. Slidev exports run only on a local server; Vercel returns 403 for them by design. Left for after CP2: issues #21, #23 and #24.

**Who:** All team members.

**Why:** To submit CP2 from a clean main that runs end to end.

## 2026-11-30 — AI settings in one file for the Intent Supervisor

**What:** Moved the AI provider and model settings out of the workflow files into `.github/intent-supervisor.json`, read by the new `scripts/ai_config.py`, and switched the Intent Supervisor from Gemini to Anthropic ([#37](https://github.com/cca814/ai-in-the-loop-final-project/pull/37)). Raised the scripts' maximum output tokens the next day ([#38](https://github.com/cca814/ai-in-the-loop-final-project/pull/38)).

**Outcome:** The workflows no longer choose a provider. Python reads `ai.provider` and `ai.models` from the config file, and the README tells other teams to set the matching API key secret.

**Who:** Aron, reviewed by Brian.

**Why:** To change the provider and models in one place instead of in every workflow. After the switch, Anthropic runs stopped at the old token limit, so #38 raised it.

## 2026-12-02 — Vercel functions run in Tokyo

**What:** Moved the Vercel function region from Hong Kong (`hkg1`) to Tokyo (`hnd1`).

**Outcome:** Report generation returned `502 provider_unavailable` in production, while the same Gemini key worked locally. The Gemini API is not available in Hong Kong, and neither are the Anthropic and OpenAI APIs; all three support Japan. Since the move, the functions run in `hnd1` and generation works.

**Who:** Eddy.

**Why:** The providers decide by the server's location, so the functions must run in a region every provider we might use supports. Tokyo is close to the Firestore database. Rejected: staying in Hong Kong, where no provider works.

## 2026-12-02 — Files in Vercel Blob

**What:** Stored each Project State's Markdown and each report's `report.md` and `slide.json` as private files in Vercel Blob instead of as strings in Firestore.

**Outcome:** Files live at `states/{projectId}/{eventId}.md` and `reports/{projectId}/{reportId}/report.md` and `slide.json`; Firestore keeps their paths. The Project State API is unchanged. Reports now take `name`, `report` and `slide` together, because the LLM generates both files at once, and only the latest files are kept; `slide.json` is checked only as a JSON object. The 14 stored states were moved to Blob, and Firestore keeps only their `content_path`. `npm run test:api` passes 18/18.

**Who:** Eddy.

**Why:** To store the Markdown and JSON as real files. Rejected: Cloudflare R2 (a second account and keys to manage), Supabase Storage (free projects pause after a week without use) and Cloud Storage for Firebase (needs the paid Blaze plan). Vercel Blob is part of our Vercel Hobby plan, and the deployed functions reach the connected store with Vercel's OIDC token, so production needs no extra key.

## 2026-12-02 — Report workspace at the site root

**What:** Moved the report workspace from `/reports` to `/` ([#46](https://github.com/cca814/ai-in-the-loop-final-project/pull/46)), removed the create-next-app page and images, and moved the API tests into `tests/`.

**Outcome:** Opening the site shows the workspace. `/reports` returns `404`.

**Who:** Eddy, reviewed by Aron.

**Why:** The root still showed the create-next-app page. Rejected: re-exporting the page at `/` (`fix/report-home-redirect`), which serves the same page at two URLs that can drift apart.

## 2026-12-03 — Impact Router stops requesting reviewers for low-impact PRs

**What:** Changed when Stage 1 marks a report Inconclusive, and stopped matching dependency manifest file names in Stage 2 ([#48](https://github.com/cca814/ai-in-the-loop-final-project/pull/48), fixing [#45](https://github.com/cca814/ai-in-the-loop-final-project/issues/45)).

**Outcome:** A report is Inconclusive only when an unknown checklist item is at or above the threshold level. Stage 2 no longer searches for generic manifest names such as `package` or `go`; package names the AI extracts from those files are still searched. The PR that added `jszip` scored 0/100 but had requested two owners; with this change it requests none.

**Who:** Brian, reviewed by Aron.

**Why:** Almost every AI report lists an unknown item or a limitation, so Stage 2 requested owner reviews even for PRs that scored 0, and the manifest names matched unrelated code. Unknown items below the threshold cannot change the result.

## 2026-12-04 — Model calls through the Vercel AI SDK

**What:** Replaced the legacy `report-agent` and Slidev export code with a provider layer in `lib/ai/` built on the Vercel AI SDK, supporting Gemini and Claude ([#50](https://github.com/cca814/ai-in-the-loop-final-project/pull/50)).

**Outcome:** The report prompt moved to `lib/reports/prompt.ts`. Model errors are mapped to error codes such as `rate_limited` that the page can show. The Slidev export endpoints return `501` until the new slide renderer replaces them.

**Who:** Aron, reviewed by Eddy, Brian and Ray.

**Why:** One interface for both providers, so the app can switch provider through environment variables, and one place to handle model errors.

## 2026-12-06 — slide.json schema and a PPTX renderer

**What:** Gave `slide.json` a JSON Schema, checked it when a report is saved, and added a PptxGenJS renderer that turns a saved `slide.json` into a PowerPoint file ([#51](https://github.com/cca814/ai-in-the-loop-final-project/pull/51)).

**Outcome:** First step in replacing Slidev, which could not run on Vercel. The renderer and schema were later replaced by `slide.json` version 2 (2026-12-09 entry below).

**Who:** Eddy, reviewed by Ray.

**Why:** Every presentation format should come from one checked file that the AI writes. Rejected: adding `tsx` as a dev dependency to run the TypeScript tests; `"type": "module"` lets `node --test` import the files directly.

## 2026-12-09 — Reports from a range of States

**What:** Added a timeline to pick a range of Project States, from a movable start to the latest State, and generate the report from every State in the range ([#52](https://github.com/cca814/ai-in-the-loop-final-project/pull/52)).

**Outcome:** Older States are read only when opened. Range reads run in small batches with a shared 290-second deadline, and the report input is capped at 1,000,000 UTF-8 bytes. A project with more than 200 States fell back to its latest State; this was replaced on 2026-12-14.

**Who:** Ray. Aron requested changes, and approved after Ray's revisions.

**Why:** A report usually covers several merged PRs, such as a week of work, not only the latest State.

## 2026-12-09 — Docker Compose for local development

**What:** Added `slide-generator/Dockerfile` and a `docker-compose.yaml` at the repository root that run the Slide Generator on port 3000 with the source folder mounted ([#56](https://github.com/cca814/ai-in-the-loop-final-project/pull/56)).

**Outcome:** `docker compose up` starts the development server. It reads `slide-generator/.env.local`, so it needs the same Firebase, Blob and AI settings as `npm run dev`.

**Who:** Aron, reviewed by Eddy.

**Why:** We adopted Docker Compose to encapsulate the frontend build and runtime environment within a container, avoiding polluting the host system with global packages or configuration changes. It also establishes a single declarative foundation that makes integrating future backend services seamless while maintaining environment parity across machines.

## 2026-12-09 — One set of provider names, Gemini during development

**What:** Renamed the providers to `google`, `anthropic` and `openai` everywhere, with matching variables such as `GOOGLE_API_KEY` and `GOOGLE_MODEL`, and switched the Intent Supervisor back to Gemini ([#57](https://github.com/cca814/ai-in-the-loop-final-project/pull/57)).

**Outcome:** The Slide Generator and the Python workflows use the same provider names. `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` no longer work.

**Who:** Aron. Brian requested changes, and approved after Aron's revisions.

**Why:** One name for each provider across the app and the workflows, and Gemini to save money while developing, as #57 says.

## 2026-12-09 — Slides from one slide.json, drawn by Marp and PptxGenJS

**What:** Replaced Slidev with two tools that read the same `slide.json`: marp-core for the web slides and PptxGenJS for the PowerPoint file. Slides are generated from the confirmed `report.md` by a separate API call.

**Outcome:**
- `slide.json` version 2 gives each slide one of 13 layouts. Its schema is written once in `lib/deck/schema.ts`, and `slide.schema.json` is generated from it.
- The model plans the deck first, then writes it. The checks after each step keep the layouts varied, the text on its slides and the links from the report.
- Both formats draw the boxes that `lib/deck/layout.ts` places, in Marp's uncover theme with the font set to Noto Sans TC. The PPTX reads uncover's values measured in Chromium.
- Downloads are a ZIP that opens offline in a browser, and a PPTX. Slidev's web route, portable folder and speaker notes are gone, and users cannot edit slides.
- Saved version 1 `slide.json` files are not converted; rendering them returns `422`.

**Who:** Brian.

**Why:** Slidev needs Vite and Chromium, so it could not run on Vercel. Both new tools are plain JavaScript.

- One arrangement shared by both renderers makes the two formats look the same. Separate layouts per tool would drift apart.
- A JSON file with a fixed set of layouts limits what each renderer must support. Markdown as the source would let the model write anything.
- Rejected:
  - Marp's own HTML-to-PPTX export, which needs Chromium and makes image slides.
  - Hand-porting uncover's values to the PPTX, which would drift with each Marp upgrade.
  - Showing the slides in an iframe, postponed until the frontend and API are redesigned.

## 2026-12-10 — One saved report and slide.json per project

**What:** Replaced the report and slide endpoints with five under each project. The server keeps one `report.md` and one `slide.json` per project and makes the slides from the saved report.

**Outcome:**
- `POST /api/projects/{id}/report/generate` takes a brief and a range (`from_event_id`, `to_event_id`), reads those States on the server, writes the report and saves it, replacing the old one. `GET /api/projects/{id}/report` returns `{ report }`; `PUT` saves the edited text.
- `POST /api/projects/{id}/slide/generate` makes slides from the saved report and saves them. `GET /api/projects/{id}/slide/export?format=zip|pptx` downloads them, and `GET /slides/{id}` shows them as a page opened in a new tab, with fonts from `public/fonts` and a strict Content Security Policy. The page is outside `/api` so the user sees a plain page URL, not an API one.
- Generating or saving a report deletes its slides. The server does not compare the text; the frontend calls `PUT` only when the user changed it. A failed generation changes nothing.
- Files are stored under `reports/{projectId}/{revision}/`, a new id on every save, and the project document's `report` field points at them. Slides that finish after the report was saved again are refused with `409 report_changed`, even when the text is the same, and deleting an old folder never touches the current one.
- Removed: `/api/projects/{id}/reports[/{reportId}]` (several named reports per project) and everything under `/api/reports`: `generate` (a report from the States the browser sends), `render`, and the `501` stubs `slides`, `web`, `export` and `portable`. Reports saved under the old endpoints are not moved. The editor is switched to the new endpoints in a separate frontend change.

**Who:** Brian.

**Why:** Export no longer needs the browser to send slides back, and slides can only come from a report the user saved. One report per project is all the UI needs, so report ids and the list were dropped.

- Report generation reads the States of the chosen range on the server instead of taking them from the browser, and keeps the 1 MB limit the browser had. The range is stored with the report for later use but not returned.
- Rejected: keeping `render` next to a body-based `export`, since two routes drew the same slides; a `GET` for `slide.json`, since the UI never shows the JSON (a `404` from `export` tells it there are no slides); a `DELETE` for the report, since nothing in the UI removes one; and a server-side "text unchanged, keep the slides" check, since the frontend already knows whether the user edited.
- Not addressed: the endpoints need no token, so anyone can replace a report or start a paid model call.

## 2026-12-11 — Code steward: Eddy

**What:** Eddy takes over the code steward role from Ray for [PR #58](https://github.com/cca814/ai-in-the-loop-final-project/pull/58), Aron's frontend restyle of the Slide Generator.

**Outcome:** #58 splits `workspace.tsx` into `ProjectDetails`, `ReportEditor` and `Presentation`, and restyles the page with Tailwind CSS. Eddy ran tsc, ESLint and the unit tests on the branch and left review comments: the last commit deleted `workspace.css`, which held the State timeline styles from #52, so `--timeline-thumb-size` was undefined and the hover and scroll positions became `NaN`; choosing another project kept the previous project's States, so Generate sent the new id with the old States; a project with more than 200 States failed with `invalid_response` instead of falling back to the latest State; the slide buttons were placeholders that wait five seconds and fail; and the PR added three ESLint errors and unused state. Aron moved the timeline styles to Tailwind, cleared the States when the project changes so Generate waits for a load, removed the unused state, fixed the ESLint errors and the typos, cleared the report when a project is loaded, as the confirmation says, and limited the brief to 4,000 characters again. Eddy confirmed each fix on the new commit. #58 was merged on 2026-12-12. Three issues were left for later pull requests: the fallback to the latest State for a project with more than 200 States, the browser test that still looks for the old timeline classes and the removed review checkbox, and the slide buttons, which are connected as part of the slide generation work.

**Who:** Eddy and Aron.

**Why:** Every member serves as code steward at least twice, and this is Eddy's second time.

## 2026-12-12 — Frontend in three components, styled with Tailwind CSS

**What:** Split `workspace.tsx` into `ProjectDetails` (project, range and brief), `ReportEditor` (Markdown editor and preview) and `Presentation` (slides), and moved the styles to Tailwind CSS ([#58](https://github.com/cca814/ai-in-the-loop-final-project/pull/58)).

**Outcome:** Each part of the page has its own component and handlers. The review and the fixes it led to are in the 2026-12-11 code steward entry above.

**Who:** Aron, reviewed by Eddy.

**Why:** Originally, all state was kept in a single file, which made the codebase difficult to debug and maintain. We refactored the UI into modular components to colocate local state and follow React's best practices for separation of concerns. Additionally, because Tailwind CSS was previously only applied to parts of the project, we migrated the remaining styles to establish a unified styling approach.

## 2026-12-14 — The newest 200 States instead of the oldest

**What:** `GET /api/projects/{id}/states` now returns the newest States when a project has more than 200, and the page loads them instead of failing ([#63](https://github.com/cca814/ai-in-the-loop-final-project/pull/63)).

**Outcome:** This replaces the fallback from #52, which offered only the latest State, and closes the first follow-up from the #58 review. A bug found on 2026-12-14: the route read the newest 201 States in ascending order and then kept the first 200, so the newest State was left out. [#67](https://github.com/cca814/ai-in-the-loop-final-project/pull/67) fixed it on 2026-12-15: the route keeps the last 200 with `keepNewest()`, which has its own test (Eddy, reviewed by Brian).

**Who:** Aron, reviewed by Eddy.

**Why:** The newest States are the ones a progress report needs. The old query returned the oldest 200, without the latest.

## 2026-12-14 — Gemini 4 Hydrogen, with more output tokens and time

**What:** Changed the Intent Supervisor's model from `gemini-3.5-flash-lite` to `gemini-4-hydrogen` ([#64](https://github.com/cca814/ai-in-the-loop-final-project/pull/64)). After the change the Checklist Generator stopped working, so [#66](https://github.com/cca814/ai-in-the-loop-final-project/pull/66) raised Gemini's `maxOutputTokens` from 8,192 to 32,768, made the scripts read `ai.timeout_seconds` (300 seconds) instead of a fixed 120 seconds, and raised the job time limits.

**Outcome:** When Gemini does not finish, the error now names `finishReason` and the token counts instead of "did not complete or was blocked". `python3 -m unittest discover -s tests` runs 50 tests.

**Who:** Brian, reviewed by Aron.

**Why:** For #66: a local run returned `finishReason: MAX_TOKENS`, because thinking used 6,228 of the 8,192 output tokens, and an earlier run ran out of the 120-second timeout. For #64: the output and judgments of the older `gemini-3.5-flash-lite` were not as good as we expected, so we tried the newer `gemini-4-hydrogen` to improve them.

## 2026-12-14 — Editor connected to the report and slide API

**What:** Switched the page from the removed `/api/reports/*` endpoints to the report and slide endpoints under `/api/projects/{id}`, and added a project context that the components share ([#65](https://github.com/cca814/ai-in-the-loop-final-project/pull/65)).

**Outcome:** The page generates, edits and saves the report, generates slides from it, opens the web slides and downloads the ZIP or PPTX. The project list says whether each project has a saved report and slides. This closes the slide-button follow-up from the #58 review.

**Who:** Aron, reviewed by Eddy.

**Why:** The page still called the endpoints #62 removed, so report and slide generation failed. The state that several components need is kept in the parent and the context, which also removed effects that only copied state.

## 2026-12-14 — Documentation changes after the CP2 feedback

**What:** Changed the documentation in response to the CP2 feedback, and brought every guide up to date with the code on `main`.

**Outcome:**
- **A fresh clone needed privately shared Firebase values (A1).** [slide-generator/README.md](slide-generator/README.md) now explains how to create your own Firebase project, Vercel Blob store and AI key, so a new engineer can run the app without asking anyone. Team members can still use the production values.
- **No CLAUDE.md (A3).** Added [CLAUDE.md](CLAUDE.md) with the project layout, the commands and the rules for AI tools.
- **The AI usage guidelines were short, without evidence, and not followed (A3, B2).** [ai_usage_guidelines.md](ai_usage_guidelines.md) now lists the tools each member uses and gives each rule the incident behind it. It adds two rules from Phase 3 reviews: review the latest commit, and check every AI finding in the code. It also says where we still do not follow the rules: small pull requests are still approved with an empty body.
- **Phase 3 decisions.** Added entries for the decisions in #37 to #66 that were missing from this log, each with a link to its pull request.
- **The guides no longer matched the code.** Rewrote [docs/intent-supervisor.md](docs/intent-supervisor.md) to describe what is built, including what the model decides and what the code decides, and what users see when the AI fails. Updated the README, `TESTING.md`, `API.md` and the slide design documents for #58 to #65.
- Kept [evaluation_plan.md](evaluation_plan.md) as submitted for CP1, so the final evaluation can be compared with it.

**Who:** Eddy. The changed rules in `ai_usage_guidelines.md` take effect when all four members approve this pull request.

**Why:** The handoff README, the decisions log and the guidelines are graded against what the repository shows. Some feedback cannot be fixed afterwards: the CP2 records were written at the deadline, and nobody ran user tests in Phase 2. This entry is written now and says so.

Not addressed here, and still to do: user tests (A2), the prompt test suite on the final version, a second code steward turn for Aron, Brian and Ray, and a pull request with a requested-changes review for Brian. Eddy's came on #71.

## 2026-12-15 — Intent Supervisor back on Claude Haiku 5.5

**What:** Switched `ai.provider` in `.github/intent-supervisor.json` from `google` to `anthropic`, so the Intent Supervisor uses `claude-haiku-5-5` ([#70](https://github.com/cca814/ai-in-the-loop-final-project/pull/70)).

**Outcome:** The next Stage 1 run, on #68, stopped with "Claude response did not complete"; #71 gave Claude room to finish.

**Who:** Eddy, reviewed by Aron.

**Why:** The course gives us a Claude API key, so the Intent Supervisor no longer costs the team money on Claude, and we judged Claude to be the stronger model.

## 2026-12-15 — Claude at medium effort, with one 65,536-token output cap

**What:** Gave Claude room to finish in the Checklist Generator, Stage 1 and the Project State uploader ([#71](https://github.com/cca814/ai-in-the-loop-final-project/pull/71)). Claude runs at effort `medium` with thinking on, and Gemini and Claude share one output cap, `MAX_OUTPUT_TOKENS = 65536` in `scripts/ai_config.py`. When Claude does not finish, the error now names `stop_reason` and the output tokens.

**Outcome:** The largest PR we measured at the new effort, #68, used 24,748 output tokens in 100 seconds, inside the cap and the 300-second timeout. `python3 -m unittest discover -s tests` runs 53 tests. The same-setup rerun of 35 PRs, where 31 got the same reviewer decision both times, was measured at effort `low`, before this change.

**Who:** Eddy, reviewed by Brian, who requested changes: he asked for medium effort without thinking, and for one output cap instead of one per provider.

**Why:** Haiku 5.5 thinks by default, and thinking counts against `max_tokens`. The run on #68 stopped after 66 seconds, most likely at the old cap of 16,384: the same PR later used 24,748 tokens at medium effort. We tried Brian's suggestion on 10 PRs, twice each. Without thinking, the model wrote each item's status before its reason, and some reasons contradicted their status: on #39 it matched C12 while writing that the PR "does not touch marp-core, PptxGenJS or the model providers". #39 then flipped between Yes and No, and 1 of 20 replies failed validation. Asking for the reason before the status removed the contradictions, but did no better than thinking and would have changed the prompt. With thinking at medium effort, #33 used 17,453 tokens, more than the old cap. Haiku 5.5 allows 128K output tokens, and at about 240 tokens a second 65,536 tokens still fit the 300-second timeout. Rejected: thinking off, and the reason-first prompt.

## 2026-12-15 — Browser test for the current page

**What:** Rewrote `slide-generator/tests/timeline-browser.test.ts` for the page after #58 and #65 ([#69](https://github.com/cca814/ai-in-the-loop-final-project/pull/69)). It intercepts every API call and checks range selection over 200 States, State details, a truncated history, the report and slide flow, a saved project and a failed generation.

**Outcome:** All 5 browser tests pass against `npm run dev`. This closes the browser-test follow-up from the #58 review.

**Who:** Eddy, reviewed by Ray.

**Why:** The old test still looked for removed labels, classes and the `/api/reports/*` endpoints. Ray's review led to three changes: a truncated-history check that fails if the page offers only the latest State again, mocks that answer like the real routes (204 for slide generation, 500 for a provider error), and a `TESTING.md` that lists what the suite checks.

## 2026-12-16 — Code steward: Ray

**What:** Ray takes over the code steward role from Eddy.

**Who:** Ray and Eddy.

**Why:** Every member serves as code steward at least twice, and this is Ray's second time.

## 2026-12-16 — How we evaluate the final version

**What:** Added `evaluation/` with three parts, one per question in the CP3 evaluation section:

- `intent-supervisor/`: Stage 1's detection rate against human labels, and its consistency when it judges the same PR twice.
- `user-feedback/`: people outside the team use the tool for a real task and write what helped and where they got stuck.
- `prompt-tests/`: a new prompt test suite for the final version, for report generation, slide generation and Stage 1.

**Outcome:** The consistency run is done: 31 of 35 PRs got the same reviewer decision twice, and no PR went from Yes to No. All four of us labelled the 35 PRs. Against the majority answer (28 PRs; the 7 two-to-two splits are left out), the rerun asked for a reviewer on all 15 PRs that needed one, with 4 false alarms; the bot's own comments, from four setups, caught 11 of 15. The raters agreed with each other on 60% to 77% of PRs (Cohen's kappa 0.20 to 0.54). Prompt tests: 9 of 10 Slide Generator cases and 4 of 5 Stage 1 cases pass. The first user feedback session, on 2026-12-18, could not load any project on the site, so no report was made; the engineer found the review useful but wanted the decision before the scores. In the second session, on 2026-12-19, both tasks were finished: a PM update and an engineering handoff, exported as an 11-slide PPTX. The PM report stayed too technical after asking for plain English, and an earlier deck could not be exported. `lib/ai/index.ts` now imports its modules with their `.ts` extension, so the prompt tests can use the app's own AI client outside Next.js.

**Who:** Eddy, with Claude Code (Claude Opus 5.5).

**Why:** These follow the two criteria in [evaluation_plan.md](evaluation_plan.md): detecting significant changes, and the time to report progress. Each person labels a PR only `yes` or `no` (needs a reviewer), not a Level from 1 to 5. That is the decision the workflow acts on, and it takes about 30 minutes for 35 PRs. Rejected: four people labelling a Level each, which would show whether the AI's Level is right but would take each of us far longer. The CP2 prompt test suite tested the `report-agent` that #62 removed, so it was rewritten for the code on `main`. We first planned a timed user test, the same update by hand and with the tool, but replaced it with written feedback from each person: it shows where people get stuck, which a time cannot. Rejected: the timed comparison, so CP1's second criterion, the time to report progress, has no measurement; the only figure is the session 02 tester's own estimate, several hours by hand against one or two minutes to generate.

## 2026-12-17 — Code steward: Aron

**What:** Aron reviewed four Slide Generator pull requests covering API tests, dependency management, the report editor and slide delivery.

**Outcome:**

- [#28 — API tests](https://github.com/cca814/ai-in-the-loop-final-project/pull/28#discussion_r4726339696). Aron asked why the tests subtracted `1000` and `960` from the run number to derive dates and PR numbers. Eddy replaced those calculations with the example snapshots in `schemas/examples/`. Aron approved the PR.
- [#39 — Dependencies](https://github.com/cca814/ai-in-the-loop-final-project/pull/39#issuecomment-7317342283). Aron suggested consolidating the separate package manifests into `slide-generator/package.json`. He approved the addition of `jszip`. The manifests remained separate in this PR.
- [#52 — State timeline and report generation](https://github.com/cca814/ai-in-the-loop-final-project/pull/52#pullrequestreview-6211675531). Aron requested changes to convert the `.mjs` files to TypeScript. He also asked Ray to move React components into `components/`, separate shared utilities from the API client and reuse the report size check. Ray made those changes and simplified error handling. Aron approved the revised PR.
- [#59 — Slide generation](https://github.com/cca814/ai-in-the-loop-final-project/pull/59#discussion_r4898125413). Aron questioned which endpoint would serve the web presentation. Brian confirmed that the page would have its own route and added `/slides/{projectId}` in [#62](https://github.com/cca814/ai-in-the-loop-final-project/pull/62).

**Who:** Aron.

**Why:** The reviews aimed to keep test data consistent with the schema examples, reduce duplicate dependency declarations and validation logic, and make it clear which URL opens a presentation in the browser.

## 2026-12-18 — Code steward: Brian

**What:** Brian's reviews, recorded by pull request.

**Outcome:**

- [#29](https://github.com/cca814/ai-in-the-loop-final-project/pull/29#discussion_r4728251719): asked Ray to remove leftover lines from both READMEs. Ray removed them.
- [#50](https://github.com/cca814/ai-in-the-loop-final-project/pull/50#discussion_r4797863628): asked to apply `maxOutputTokens` to every provider. Aron did. One API key and model variable was postponed.
- [#57](https://github.com/cca814/ai-in-the-loop-final-project/pull/57#discussion_r4859761650): requested changes to set `ai.provider` to `google`. Aron changed it.
- [#68](https://github.com/cca814/ai-in-the-loop-final-project/pull/68#discussion_r4932965729): asked to merge `docs/slide-generation.md` into `docs/slide-generator.md`. Eddy merged them.
- [#71](https://github.com/cca814/ai-in-the-loop-final-project/pull/71#discussion_r4925212022): requested changes for one output cap and no thinking. Eddy combined the caps and kept thinking after testing (see 2026-12-15).

Brian also approved #7, #10, #11, #15, #16, #18, #19, #20, #27, #32, #33, #34, #35, #37, #38, #40, #41, #60, #67, #75 and #77.

**Who:** Brian.

**Why:** Steward turns did not rotate as planned, so each review is recorded with a link.

## 2026-12-20 — Project picker and history text after user feedback

**What:** Fixed two problems from the user feedback sessions in `slide-generator/components/ProjectDetails.tsx`. While the project list loads, the picker now says "Loading projects…" instead of "No projects available". The hint under the timeline gives the real number of loaded States instead of the fixed "Scroll horizontally to browse 200 states.", and a project with one State says that the report covers that PR only. State counts are singular for one State ("1 state").

**Outcome:** `npm test` passes (50 tests, the browser suite skipped without `TIMELINE_TEST_URL`), and the type check and lint are clean. The browser test now expects "1 state". The other suggestions from the two sessions are still open: an explanation and next step when the list is really empty, choosing both ends of the range, audience presets, a less technical PM report, export of an earlier deck, and the review comment leading with the decision.

**Who:** Brian.

**Why:** In session 02 (2026-12-19) the picker said "No projects available" until the project appeared, which made the tester think the setup was missing something, and the panel showed "1 states" next to an instruction to browse 200 States, so the tester could not tell whether more history should be there. Both texts were wrong for the page's actual state. Rejected for now: the larger changes the sessions asked for, which need design work beyond fixing the text.

## 2026-12-21 — README verification

**What:** Aron followed the [README](README.md) from start to finish and successfully ran the full project.

**Who:** Aron.

**Why:** Aron wanted to check whether the README covered every step a new contributor would need to set up and run the full project.
