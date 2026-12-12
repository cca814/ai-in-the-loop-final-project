# Slide Generator

## 1. Purpose and Design Status

The Slide Generator reads Project State snapshots submitted by the Intent Supervisor and helps the user generate and edit `report.md`. Through its API, a saved report can be turned into slides that are viewed in the browser or downloaded as offline web slides or a PowerPoint file; the editor is not yet connected to that API.

The architecture was recorded in the [Decisions Log](../DECISIONS.md) on 2026-11-11, the Project State schema on 2026-11-18, and its change to Markdown content on 2026-11-24. This document records what has been implemented so far and what remains to be designed.

## 2. Goals and Scope

The full workflow should let a user:

- Select a project and view its latest Project State.
- Ask the LLM to generate a detailed Markdown report, then use it as context for separate slide generation.
- Edit the report by hand or ask the LLM to revise it.
- Save a report, its `report.md` with its `slide.json`, by name and open it again later.
- Confirm a version and generate a presentation from it.
- Download `report.md` and the presentation files.

Editing a report never changes the Project State. The Project State is updated only by the Intent Supervisor.

## 3. Project State Interface

### 3.1 Schema

The format is defined in [`schemas/project_state.schema.json`](../slide-generator/schemas/project_state.schema.json) and explained field by field in [`schemas/README.md`](../slide-generator/schemas/README.md). Three chained examples are in [`schemas/examples/`](../slide-generator/schemas/examples/).

Key decisions:

- **Script fields plus Markdown.** The JSON keeps only the fields that the workflow script can fill, such as `event_id`, `base_state_id` and the merged PR. The project's state is sent as Markdown in `content`, and the server stores it without checking its structure.
- **Files in Vercel Blob.** `content` is saved as `states/{projectId}/{eventId}.md` in a private Vercel Blob store, and Firestore keeps its path in `content_path`. Firestore does not store the Markdown itself. The API reads the file and still returns it in `content`.
- **Complete snapshots.** Each merged PR produces one snapshot whose `content` describes the whole project, not only the changes from that PR.
- **`pull_request` instead of a list of recent changes.** Each snapshot records the merged PR that produced it. To describe what changed in a period, the Slide Generator lists the PRs of all snapshots in that period.
- **Merged PRs only.** A snapshot is produced only when a PR is merged, and `pull_request.merged_at` records when.

### 3.2 Submission Rules

| Rule | Behavior |
| --- | --- |
| Authentication | `Authorization: Bearer <INGEST_TOKEN>`; otherwise `401` |
| Size limit | 800 KB; otherwise `413` |
| Validation | JSON Schema with ajv, then `project_id` must equal `{projectId}` in the URL; otherwise `400` with every problem listed |
| Idempotency | `event_id` (`gh-run-<github.run_id>`) is the document ID; a repeated `event_id` returns `200` without writing |
| Ordering | `base_state_id` must equal the project's current state; otherwise `409` |
| Atomicity | The duplicate check, the base check and the write run in one Firestore transaction |

The validation is in [`lib/project-state.ts`](../slide-generator/lib/project-state.ts).

### 3.3 API

The full input and output of each endpoint are in [`slide-generator/API.md`](../slide-generator/API.md).

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/projects/{projectId}/states` | Store a snapshot from GitHub Actions |
| `GET` | `/api/projects` | List projects |
| `GET` | `/api/projects/{projectId}/state` | Get the current snapshot |
| `GET` | `/api/projects/{projectId}/states` | List the merged PR of each snapshot, optionally within `from` and `to` |
| `GET` | `/api/projects/{projectId}/states/{eventId}` | Get one snapshot |
| `GET` | `/api/health` | Check the Firestore connection |

## 4. Report Editing

### 4.1 The Saved Report

Each project keeps one `report.md`, saved by the user after reviewing it, and one `slide.json`, made from that saved report by the server. Both are private files in Vercel Blob under `reports/{projectId}/{revision}/`, where `revision` is a new id made on every save. The project's Firestore document points at them in its `report` field:

| Field | Meaning |
| --- | --- |
| `report.revision` | A new id made on every save, and the name of its Blob folder |
| `report.updated_at` | When the report was last saved |
| `report.slide` | `{ updated_at }` when `slide.json` exists, otherwise `null` |

Key decisions:

- **One report per project.** There are no report ids or list; the project id is enough.
- **Slides belong to the saved report.** They are made from the saved text, never from text sent by the browser. Generating a new report or saving the report deletes them. The server does not compare texts: the frontend saves only when the user changed the report.
- **Generated files are saved at once.** A generated report replaces the old report as soon as it is written, and generated slides replace the old slides. A failed generation changes nothing.
- **Every save gets its own folder.** Slides that finish after the report was saved again are written to the old save's folder, and the Firestore transaction that would record them sees the new revision and refuses, even when the text is the same. The old folder is deleted only after the record points elsewhere, so a late delete cannot remove the current files. A folder named after the text's hash would not do: after saving A, then B, then A again, the late cleanup from saving B could delete A's files.
- **Only the latest files are kept.** Earlier versions cannot be read back, and if two tabs save the same project's report, the last save wins.
- **The report records its range.** It is written from the snapshots between `from_event_id` and `to_event_id`, both included, which the server reads itself. The range is stored with the report but not returned yet.

### 4.2 API

The full input and output are in [`slide-generator/API.md`](../slide-generator/API.md#report-and-slides).

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/projects/{projectId}/report/generate` | Write a report from a range of snapshots and a brief, and save it; the old slides are deleted |
| `GET` | `/api/projects/{projectId}/report` | Read the saved report |
| `PUT` | `/api/projects/{projectId}/report` | Save the edited report; the old slides are deleted |
| `POST` | `/api/projects/{projectId}/slide/generate` | Make slides from the saved report and save them |
| `GET` | `/api/projects/{projectId}/slide/export?format=zip\|pptx` | Download the saved slides; `404` when there are none |
| `GET` | `/slides/{projectId}` | Show the saved slides as a page in the browser |

`slide.json` itself is never returned: the UI has no place to show it.

These endpoints have no authentication, so anyone who knows the URL can read or replace a project's report, or start a paid model call.

### 4.3 Report Workspace

Open `/` after following [setup](../slide-generator/README.md#run-it-locally).
Select a project and click **Load project**. The page loads the latest State's full content plus
history metadata; the timeline selects a start through the latest loaded State.
Older State content loads when generating or expanding a State in **Project details**.
History truncation falls back to the latest State only, with a notice.

The editor supports manual Markdown, synchronized preview and Markdown downloads.
Changes stay in the page; download before refreshing. The saved-report APIs above
remain available separately. See [workflow and limits](../slide-generator/README.md#report-workflow).

The editor is being switched to the report and slide APIs in section 4.2; until then its generate, slide and export controls call endpoints that no longer exist.

## 5. LLM Report Generation

`app/api/projects/[projectId]/report/generate/route.ts` reads the selected range of
States and sends them with the brief through the shared provider in `lib/ai/`. `LLM_PROVIDER` defaults to `google`;
`anthropic` selects Claude. Credentials and model names are configured on the server.
The prompt in `lib/reports/prompt.ts` requests a continuous Markdown report,
without slide pages or speaker notes, based only on the supplied States.

The States go to the model in timeline order; a range with a missing State file is rejected.
The browser limits report input to 1,000,000 UTF-8 bytes; this is not a model token
budget or server-side validation. Generated facts still require human review.

`POST /api/projects/{projectId}/report/generate` (section 4.2) writes a report the same way, but the server reads the States of the range itself, with the same 1,000,000-byte limit, and saves the result.

The Python workflows also support `openai`. Public repository reading, historical
State reconstruction, Mock storage and conversation editing remain outside this PR.

## 6. Slide Generation

Saved `report.md` -> `slide.json` -> web slides (in the browser or as an offline ZIP) or PowerPoint (PPTX). Everything runs on Vercel; no browser is needed on the server. The decision is recorded in the [Decisions Log](../DECISIONS.md) on 2026-12-09.

This section is a summary. [Slide Generation: How It Works and Why](slide-generation.md) explains each part in detail and how to change it.

### 6.1 From report to slide.json

`POST /api/projects/{projectId}/slide/generate` reads the project's saved report and asks the model twice:

1. **Outline:** a layout and a one-line purpose for each slide.
2. **Slides:** the deck, written from the report and the approved outline.

In the slides step, the model fills in a draft of `slide.json` ([`lib/slides/draft.ts`](../slide-generator/lib/slides/draft.ts)). The draft has no optional fields: an empty string or list means "leave it out". It also has no length or item limits; those are written in its descriptions instead. The providers can then enforce the draft while the model writes. Gemini rejects larger schemas as too complex, and the AI SDK's Anthropic provider stops enforcing a schema with more than 10 optional fields. The draft is turned into `slide.json` and checked against the full schema, and its problems are sent back like the checks below.

The model chooses from 13 layouts: title, section, agenda, bullets, two-column, comparison, metrics, statement, timeline, steps, table, status and closing. [`lib/deck/layouts.ts`](../slide-generator/lib/deck/layouts.ts) lists them once, with when to use each and its length limits. The schema descriptions and the prompt are made from that list.

Each step is checked, and the problems found are sent back to the model, at most twice per step:

- **Variety:** the deck starts with a title slide, uses at most two of the same layout in a row, uses bullets for at most 40% of the slides, and uses at least four layouts from six slides up.
- **Fit:** the text of every slide fits on its page.
- **Sources:** every cited link appears in the report.

A deck whose text does not fit or that cites an unknown link is rejected. A deck that is only monotonous is kept. Users cannot edit slides; they regenerate them.

### 6.2 Drawing the slides

| Format | Tool | Result |
| --- | --- | --- |
| Web slides | marp-core, with Marp's uncover theme | A page opened in a new browser tab, or a ZIP with `index.html` and the Noto Sans TC fonts for offline viewing; arrow keys move between slides |
| PowerPoint | PptxGenJS | Editable text boxes and shapes |

The two formats look the same because they share one source for each half of the design:

- **Content and arrangement:** [`lib/deck/layout.ts`](../slide-generator/lib/deck/layout.ts) turns each slide into boxes at fixed positions on the 1280 × 720 page. Both renderers draw exactly those boxes.
- **Style:** uncover's colors, sizes, letter spacing and line height. The web slides use the theme directly. The PPTX reads the same values from `uncover-tokens.json`, measured from the theme in Chromium.

The font is Noto Sans TC in both, because uncover's system fonts differ on every computer and must cover Chinese. Text that is too long for its slide is set smaller, down to half size.

The remaining differences are line breaks: browsers and PowerPoint wrap text slightly differently. `npm run visual:diff` compares every layout in both formats; see [TESTING.md](../slide-generator/TESTING.md#comparing-the-two-slide-formats).

### 6.3 Not done yet

- Connecting the editor to the report and slide API. It still calls the removed `/api/reports/*` endpoints.
- Showing the slides inside the workspace page (an iframe).
- Opening the ZIP in Firefox and Safari, and the PPTX in PowerPoint, have not been checked; only Chromium and LibreOffice have.

## 7. Checks and Scope

Tests are centralized in [tests/](../slide-generator/tests/). See
[TESTING.md](../slide-generator/TESTING.md) for unit tests, optional browser
regressions, manual acceptance and verification limits. Injected responses do not
prove live provider or database connectivity. A live run of slide generation remains unverified.
