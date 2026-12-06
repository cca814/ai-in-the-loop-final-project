# Slide Generator

## 1. Purpose and Design Status

The Slide Generator reads Project State snapshots submitted by the Intent Supervisor and helps the user generate and edit `report.md`. Presentation rendering is being replaced separately.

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

### 4.1 Saved Reports

The saved-report API accepts `report.md` and `slide.json` together under one name; the current editor does not expose save/open controls. The two files are stored in a private Vercel Blob store, and Firestore keeps a record at `projects/{projectId}/reports/{reportId}`:

| Firestore field | Meaning |
| --- | --- |
| `name` | The name entered by the user |
| `report_path` | `reports/{projectId}/{reportId}/report.md` in Blob |
| `slide_path` | `reports/{projectId}/{reportId}/slide.json` in Blob |
| `created_at`, `updated_at` | Set by the server |

Key decisions:

- **One report, two files.** `report.md` and `slide.json` are submitted and saved together, so every save sends both.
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

### 4.3 Report Workspace

Open `/` after following [setup](../slide-generator/README.md#run-it-locally).
Select a project and click **Load project**. The page loads the latest State's full content plus
history metadata; the timeline selects a start through the latest loaded State.
Older State content loads when generating or expanding a State in **Project details**.
History truncation falls back to the latest State only, with a notice.

The editor supports manual Markdown, synchronized preview and Markdown downloads.
Changes stay in the page; download before refreshing. The saved-report APIs above
remain available separately. See [workflow and limits](../slide-generator/README.md#report-workflow).

## 5. LLM Report Generation

`app/api/reports/generate/route.ts` sends the supplied States and brief through the
shared provider in `lib/ai/`. `LLM_PROVIDER` defaults to `google`;
`anthropic` selects Claude. Credentials and model names are configured on the server.
The prompt in `lib/reports/prompt.ts` requests a continuous Markdown report,
without slide pages or speaker notes, based only on the supplied States.

The timeline sends every selected State in order and rejects partial reads.
The browser limits report input to 1,000,000 UTF-8 bytes; this is not a model token
budget or server-side validation. Generated facts still require human review.

The Python workflows also support `openai`. Public repository reading, historical
State reconstruction, Mock storage and conversation editing remain outside this PR.

## 6. Presentation Status

The old `slide-export/` and `report-agent/` packages have been removed. Current
legacy slide generation, playback and export endpoints return `501 not_implemented`,
even though presentation controls remain visible. Separately,
`GET /api/reports/render?projectId=...&reportId=...&format=pptx` renders a saved
`slide.json` as PPTX; see [API.md](../slide-generator/API.md#get-apireportsrender).
The timeline does not connect the editor to this rendering API.

## 7. Checks and Scope

Tests are centralized in [tests/](../slide-generator/tests/). See
[TESTING.md](../slide-generator/TESTING.md) for unit tests, optional browser
regressions, manual acceptance and verification limits. Injected responses do not
prove live provider or database connectivity.
