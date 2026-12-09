# Slide Generator

## 1. Purpose and Design Status

The Slide Generator turns a project's current state into a progress report that a person can review, edit and present. It reads Project State snapshots submitted by the Intent Supervisor, helps the user write `report.md` with an LLM, and converts a confirmed report into a Slidev presentation.

The architecture was recorded in the [Decisions Log](../DECISIONS.md) on 2026-11-11, the Project State schema on 2026-11-18, and its change to Markdown content on 2026-11-24. This document records what has been implemented so far and what remains to be designed.

## 2. Goals and Scope

The full workflow should let a user:

- Select a project and view its latest Project State.
- Ask the LLM to generate a report with slide content and a script for each slide.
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

### 4.1 Saved Reports

The LLM generates `report.md` and `slide.json` together, and the user saves them under one name. The two files are stored in a private Vercel Blob store, and Firestore keeps a record at `projects/{projectId}/reports/{reportId}`:

| Firestore field | Meaning |
| --- | --- |
| `name` | The name entered by the user |
| `report_path` | `reports/{projectId}/{reportId}/report.md` in Blob |
| `slide_path` | `reports/{projectId}/{reportId}/slide.json` in Blob |
| `created_at`, `updated_at` | Set by the server |

Key decisions:

- **One report, two files.** `report.md` and `slide.json` are always generated and saved together, so every save sends both.
- **The server assigns the id.** The first save creates the report and returns a Firestore auto ID. Later saves of the same report use that id.
- **Only the latest files are kept.** Each save overwrites both files. Earlier versions cannot be read back, and if two tabs save the same report, the last save wins.
- **`slide.json` is checked only as a JSON object.** Its fields are decided by the slide generation code, so the API does not change when they do.
- **Files are not tied to a snapshot.** A report can cover several Project State snapshots, so it does not record which ones it was written from.
- **The list reads only Firestore.** It returns names, and the files are read from Blob when one report is opened.

### 4.2 API

The full input and output are in [`slide-generator/API.md`](../slide-generator/API.md#reports).

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/projects/{projectId}/reports` | Save a new report and get its id |
| `GET` | `/api/projects/{projectId}/reports` | List saved reports by name |
| `GET` | `/api/projects/{projectId}/reports/{reportId}` | Open one report with both files |
| `PUT` | `/api/projects/{projectId}/reports/{reportId}` | Replace both files of a saved report |

These endpoints have no authentication, so anyone who knows the URL can read or overwrite a saved report.

### 4.3 Local Report Workspace

Open the site root (`/`) after following [setup](../slide-generator/README.md). Select a project and click **Load project** to fetch its current State through `/api/projects/{projectId}/state`. The page supports report generation, manual Markdown editing, synchronized preview and Markdown downloads.

The current UI has no range selection or save/open controls. Slides are read-only and require report review before export. Changes stay in the page only; download Markdown before refreshing. The saved-file APIs above are unchanged.

## 5. LLM Report Generation

[Report Agent](../slide-generator/report-agent/README.md) reads current-format State snapshots and uses the configured LLM provider to generate a report based on the brief. Every page requires a title and Speaker Notes; Sources are optional. Missing information stays explicit. Validation checks structure and supplied source links, not every factual claim.

The report backend supports `google` and `anthropic` via `LLM_PROVIDER`; the Python workflows also support `openai`. Public repository reading, historical State reconstruction, Mock storage and conversation editing are outside this PR.

## 6. Slidev Generation

Confirmed report -> read-only Slidev source -> local web presentation, image-based PPTX or portable ZIP. Automatic effects choose validated settings without rewriting the confirmed text. Unsupported executable syntax is rejected.

Web playback requires a local Next.js server (`npm run dev` or `npm run build` followed by `npm start`); links expire after two hours. Rendering/playback is disabled on Vercel. PPTX needs Chromium and does not preserve browser animations. See [slide export](../slide-generator/slide-export/README.md) for installation and output limits.

## 7. Checks and Scope

Tests are centralized in [tests/](../slide-generator/tests/); see [TESTING.md](../slide-generator/TESTING.md). They inject responses and do not call live Firebase or a paid model. Real Firebase/Gemini acceptance and a fresh macOS run remain unverified. Vercel rendering is outside this phase.
