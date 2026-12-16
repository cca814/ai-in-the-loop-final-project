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

## 2026-12-16 — Code steward: Ray

**What:** Ray takes over the code steward role from Eddy.

**Who:** Ray and Eddy.

**Why:** Every member serves as code steward at least twice, and this is Ray's second time.
