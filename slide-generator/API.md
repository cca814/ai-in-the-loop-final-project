# Slide Generator API

The Slide Generator stores Project State snapshots and reports, and serves them over HTTP. The Markdown and JSON files (each snapshot's `content`, `report.md` and `slide.json`) are stored as private files in Vercel Blob; Firestore keeps the other fields and the path to each file. The API reads and writes both, so callers never deal with Blob directly.

- **GitHub Actions** (Intent Supervisor) submit a snapshot after each merged PR.
- **The frontend** reads projects, the current state and the snapshot history, drafts and saves each project's report (`report.md`), makes slides from it (`slide.json`), and shows or downloads them.

The format of a snapshot is defined in [`schemas/project_state.schema.json`](schemas/project_state.schema.json) and explained field by field in [`schemas/README.md`](schemas/README.md). Example snapshots are in [`schemas/examples/`](schemas/examples/).

## Endpoints

| Method | Path | Used by | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/projects/{projectId}/states` | GitHub Actions | Bearer token |
| `GET` | `/api/projects` | Frontend | None |
| `GET` | `/api/projects/{projectId}/state` | Frontend, GitHub Actions | None |
| `GET` | `/api/projects/{projectId}/states` | Frontend | None |
| `GET` | `/api/projects/{projectId}/states/{eventId}` | Frontend | None |
| `POST` | `/api/projects/{projectId}/report/generate` | Frontend | None |
| `GET` | `/api/projects/{projectId}/report` | Frontend | None |
| `PUT` | `/api/projects/{projectId}/report` | Frontend | None |
| `POST` | `/api/projects/{projectId}/slide/generate` | Frontend | None |
| `GET` | `/api/projects/{projectId}/slide/export?format=zip\|pptx` | Frontend | None |
| `GET` | `/slides/{projectId}` | Browser | None |
| `GET` | `/api/health` | Anyone | None |

The old `/api/reports/*` endpoints are removed. The web page uses the endpoints above.

## Conventions

- **Base URL:** `https://ai-in-the-loop-final.aronchiang.com` in production, `http://localhost:3000` in local development.
- **Format:** Requests and responses are JSON.
- **Errors:** Every error response has an `error` code. Some also have `details`.

  ```json
  { "error": "project_not_found" }
  ```

- **Times:** Times are ISO 8601 with a time zone offset, such as `2026-11-15T10:35:00+08:00` or `2026-11-15T02:35:00Z`. A time without an offset is rejected.
- **URL encoding:** In a query string, `+` means a space. Encode `+08:00` as `%2B08:00` with `URLSearchParams` or `encodeURIComponent`, or use `curl -G --data-urlencode`.
- **`projectId`:** 2 to 63 characters: lowercase letters, digits and `-`, starting with a letter or digit. For example, `demo-app`.
- **Snapshots are complete:** Each snapshot describes the whole project when a PR was merged, not only the changes from that PR. `pull_request` is the PR that produced it, and `content` is the state as Markdown.

---

## For GitHub Actions: submitting a snapshot

### Setup

| Name | Where | Value |
| --- | --- | --- |
| `INGEST_TOKEN` | Repository secret | The shared token. Ask Eddy for it. Never put it in the workflow file or in chat. |
| `SLIDE_API_URL` | Repository variable | The base URL, without a trailing `/` |

### Flow

1. Call `GET /api/projects/{projectId}/state`.
   - `200`: Use its `event_id` as `base_state_id` in the new snapshot.
   - `404`: This is the project's first snapshot. Use `"base_state_id": null`.
2. Build the new snapshot: fill the fields as described in [`schemas/README.md`](schemas/README.md#where-the-script-gets-each-value), and put the Markdown in `content`. Use `"event_id": "gh-run-<github.run_id>"`. It stays the same when the run is re-run, so a repeated submission is not stored twice.
3. Call `POST /api/projects/{projectId}/states`.

Only one run per project should submit at a time. Otherwise, two runs can read the same base and the second one gets `409`.

---

## Endpoint reference

### `POST /api/projects/{projectId}/states`

Stores a new snapshot and makes it the project's current state.

#### Request

| Part | Value |
| --- | --- |
| Header | `Authorization: Bearer <INGEST_TOKEN>` |
| Header | `Content-Type: application/json` |
| Body | One Project State snapshot, at most 800 KB |

Besides the JSON Schema, the server checks that `project_id` in the body equals `{projectId}` in the URL. It does not check the structure of `content`.

The server saves `content` as `states/{projectId}/{eventId}.md` in Vercel Blob before it stores the snapshot. A repeated `event_id` returns `200` without writing the file again, so a re-run that generates different Markdown cannot replace the stored one.

#### Responses

| Status | Meaning | Body |
| --- | --- | --- |
| `201` | Stored. It is now the current state. | `{ "ok": true, "state_id": "gh-run-1002" }` |
| `200` | A snapshot with this `event_id` was already stored. Nothing changed. | `{ "ok": true, "duplicate": true, "state_id": "gh-run-1002" }` |
| `400` | The body is not valid JSON. | `{ "error": "invalid_json" }` |
| `400` | The snapshot breaks the schema, or `project_id` does not match the URL. | `{ "error": "invalid_project_state", "details": [ ... ] }` |
| `401` | The token is missing or wrong. | `{ "error": "unauthorized" }` |
| `409` | `base_state_id` is not the project's current state. Not stored. | `{ "error": "stale_base_state", "current_state_id": "gh-run-1003" }` |
| `413` | The body is larger than 800 KB. | `{ "error": "payload_too_large" }` |

`details` lists every schema problem found. `project_id` is compared with the URL only after the schema passes.

```json
{
  "error": "invalid_project_state",
  "details": [
    "/pull_request must have required property 'merged_at'",
    "/content must NOT have fewer than 1 characters"
  ]
}
```

### `GET /api/projects`

Lists all projects, most recently updated first.

Response `200`:

```json
{
  "projects": [
    {
      "id": "demo-app",
      "name": "Demo App",
      "repository": {
        "full_name": "example-org/demo-app",
        "url": "https://github.com/example-org/demo-app"
      },
      "current_state_id": "gh-run-1003",
      "updated_at": "2026-11-17T10:00:00.000Z",
      "report": true,
      "slide": false
    }
  ]
}
```

`updated_at` is the `updated_at` of the current snapshot, converted to UTC. `report` is `true` when the project has a saved report, and `slide` when it also has slides made from that report; the web page uses them to decide what to show after loading a project.

### `GET /api/projects/{projectId}/state`

Returns the project's current snapshot.

Response `200`:

The full snapshot, in the same format as the POST body. See [`schemas/examples/gh-run-1003.json`](schemas/examples/gh-run-1003.json).

| Status | Body |
| --- | --- |
| `404` | `{ "error": "project_not_found" }`: the project has no snapshot yet. |
| `500` | `{ "error": "content_not_found" }`: the snapshot exists but its Markdown file is missing from Blob. |

### `GET /api/projects/{projectId}/states`

Lists the project's snapshots, oldest first. Each item has only the merged PR, not `content`. To read one in full, call `GET /api/projects/{projectId}/states/{eventId}`.

#### Query parameters

| Name | Required | Meaning |
| --- | --- | --- |
| `from` | No | Include snapshots with `updated_at` at or after this time. |
| `to` | No | Include snapshots with `updated_at` before this time. |

Without `from` and `to`, all snapshots are listed. The range is `from <= updated_at < to`, so two adjacent periods never share a snapshot.

```text
GET /api/projects/demo-app/states?from=2026-11-14T00:00:00%2B08:00&to=2026-11-18T00:00:00%2B08:00
```

Response `200`:

```json
{
  "project_id": "demo-app",
  "from": "2026-11-13T16:00:00.000Z",
  "to": "2026-11-17T16:00:00.000Z",
  "snapshots": [
    {
      "event_id": "gh-run-1002",
      "updated_at": "2026-11-15T10:35:00+08:00",
      "source_commit_sha": "3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39",
      "pull_request": {
        "number": 41,
        "title": "Add Markdown preview",
        "url": "https://github.com/example-org/demo-app/pull/41",
        "merged_at": "2026-11-15T02:30:12Z"
      }
    },
    {
      "event_id": "gh-run-1003",
      "updated_at": "2026-11-17T18:00:00+08:00",
      "source_commit_sha": "9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b",
      "pull_request": {
        "number": 42,
        "title": "Save report versions",
        "url": "https://github.com/example-org/demo-app/pull/42",
        "merged_at": "2026-11-17T09:55:03Z"
      }
    }
  ],
  "truncated": false
}
```

| Field | Meaning |
| --- | --- |
| `from`, `to` | The requested range in UTC, or `null` if not given. |
| `snapshots[].updated_at` | As submitted, with its original offset. |
| `snapshots[].pull_request` | The merged PR that produced the snapshot. |
| `truncated` | `true` if more than 200 snapshots match. Only the newest 200 are meant to be returned, oldest first; narrow the range to see older ones. Known bug: the route currently leaves out the newest snapshot when this happens (see [DECISIONS.md](../DECISIONS.md#2026-12-14--the-newest-200-states-instead-of-the-oldest)). |

| Status | Body |
| --- | --- |
| `400` | `{ "error": "invalid_period", "details": "..." }`: `from` or `to` is not a valid time, or `from` is not before `to`. |
| `404` | `{ "error": "project_not_found" }` |

### `GET /api/projects/{projectId}/states/{eventId}`

Returns one full snapshot, in the same format as the POST body.

| Status | Body |
| --- | --- |
| `200` | The snapshot. |
| `404` | `{ "error": "state_not_found" }` |
| `500` | `{ "error": "content_not_found" }`: the snapshot exists but its Markdown file is missing from Blob. |

### Report and slides

Each project keeps **one** report and **one** set of slides:

- `report.md`: the report, written from a range of snapshots and edited by the user.
- `slide.json`: the slides made from that report. It follows [`schemas/slide.schema.json`](schemas/slide.schema.json); see [`schemas/examples/slide.json`](schemas/examples/slide.json). The API never returns it; the web page shows the slides by opening [`/slides/{projectId}`](#get-slidesprojectid) in a frame, and downloads them with `GET .../slide/export`.

The slides always belong to the saved report: generating a new report or saving the report deletes them. Both files are stored in Vercel Blob under `reports/{projectId}/{revision}/`, where `revision` is a new id made on every save, and the project's Firestore document points at the current folder, along with the range the report was written from. Earlier versions cannot be read back. If two tabs save the same project's report, the last save wins. None of these endpoints needs a token, so anyone who can reach the API can replace a project's report or start a model call.

The usual order is: `POST .../report/generate` → the user reviews and edits → `PUT .../report` if the text changed → `POST .../slide/generate` → `GET .../slide/export`.

### `POST /api/projects/{projectId}/report/generate`

Writes a report from a range of the project's snapshots and **saves it** as the project's report, replacing the old report and deleting its slides. If generation fails, nothing changes.

Request body:

```json
{
  "brief": "Focus on the login work, for a non-technical audience.",
  "from_event_id": "gh-run-1001",
  "to_event_id": "gh-run-1003"
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `from_event_id`, `to_event_id` | Yes | The first and last snapshot of the range, as `GET .../states` lists them. Both are included, and they may be the same snapshot. |
| `brief` | No | The audience, language, focus and structure. An empty or missing brief uses a default. At most 4,000 characters. |

The server reads every snapshot in the range itself, in the order `GET .../states` lists them: at most 200 snapshots and 1,000,000 bytes of JSON.

Response `200`:

```json
{ "report": "# Week 12 progress\n\n..." }
```

| Status | Body |
| --- | --- |
| `400` | `{ "error": "invalid_json" }` |
| `400` | `{ "error": "invalid_request" }`: an event id is missing or not valid, or `brief` is not text or is too long. |
| `400` | `{ "error": "invalid_range" }`: `from_event_id` comes after `to_event_id`. |
| `404` | `{ "error": "project_not_found" }` or `{ "error": "state_not_found" }`: the project or one of the two snapshots does not exist. |
| `413` | `{ "error": "too_many_states" }` or `{ "error": "request_too_large" }`: the range has more than 200 snapshots or 1,000,000 bytes. Choose a shorter range. |
| `429` | `{ "error": "rate_limited" }` |
| `500` | `{ "error": "content_not_found" }`, `{ "error": "not_configured" }`, or a model provider error: `authentication_failed`, `billing_error` or `permission_denied`. |

### `GET /api/projects/{projectId}/report`

Returns the saved report.

Response `200`:

```json
{ "report": "# Week 12 progress\n\n..." }
```

| Status | Body |
| --- | --- |
| `404` | `{ "error": "project_not_found" }` or `{ "error": "report_not_found" }`: no report has been generated yet. |
| `500` | `{ "error": "content_not_found" }`: the file is missing from Blob. |

### `PUT /api/projects/{projectId}/report`

Saves the edited report, replacing the old one, and deletes its slides. The server does not compare the text with the saved report: the frontend calls this only when the user changed it.

Request body:

```json
{ "report": "# Week 12 progress\n\n..." }
```

`report` is the Markdown text, non-empty and at most 200,000 characters.

| Status | Body |
| --- | --- |
| `204` | No body. |
| `400` | `{ "error": "invalid_json" }` |
| `400` | `{ "error": "invalid_report", "details": [ ... ] }`: `report` is missing, not text or empty. |
| `404` | `{ "error": "project_not_found" }` |
| `413` | `{ "error": "request_too_large" }` |

### `POST /api/projects/{projectId}/slide/generate`

Makes slides from the **saved** report and saves them as the project's `slide.json`, replacing any earlier slides. There is no request body, and the response has none: show the slides with `GET .../slide/export`.

The model first plans the deck, choosing a layout for each slide, then writes it. Each step is checked, and the problems found are sent back to the model to fix, up to twice per step:

- **Hard problems:** the deck breaks the schema, text does not fit on a slide, or a slide cites a link that is not in the report. A deck that still has them is rejected.
- **Soft problems:** the layouts are too uniform, such as three slides in a row with the same layout. A deck with only these left is kept.

| Status | Body |
| --- | --- |
| `204` | No body. The slides are saved. |
| `404` | `{ "error": "project_not_found" }` or `{ "error": "report_not_found" }`: generate a report first. |
| `409` | `{ "error": "report_changed" }`: the report was replaced while the slides were being made. Nothing was saved; generate again. |
| `429` | `{ "error": "rate_limited" }` |
| `500` | `{ "error": "content_not_found" }`, `{ "error": "not_configured" }`, or a model provider error: `authentication_failed`, `billing_error` or `permission_denied`. |
| `502` | `{ "error": "invalid_model_output", "details": [ ... ] }`: the slides still had hard problems after the retries. |

This can take a minute or more: it makes at least two model calls.

### `GET /api/projects/{projectId}/slide/export`

Draws the saved `slide.json` as a download. A `404 slide_not_found` means the project has no slides yet. The web page learns this from `slide` in [`GET /api/projects`](#get-apiprojects) instead. To show the slides in the browser, open [`/slides/{projectId}`](#get-slidesprojectid).

```
GET /api/projects/demo-app/slide/export?format=zip
```

| `format` | Response |
| --- | --- |
| `zip` | `application/zip`: a `presentation/` folder with `index.html` and the font files. It opens offline in a browser. |
| `pptx` | `application/vnd.openxmlformats-officedocument.presentationml.presentation`: editable text boxes and shapes, laid out like the web slides. |

For `zip` and `pptx`, `Content-Disposition` names the file after the deck title: `filename` is always `slides.zip` or `slides.pptx`, and `filename*` holds the title, which may contain any language. The web page ignores both and saves the file as `slides.zip` or `slides.pptx`.

| Status | Body |
| --- | --- |
| `400` | `{ "error": "unsupported_format", "formats": ["pptx", "zip"] }` |
| `404` | `{ "error": "project_not_found" }` or `{ "error": "slide_not_found" }`: generate slides first. |
| `413` | `{ "error": "export_too_large" }`: the file would be over the 4.5 MB a Vercel function may return. |
| `422` | `{ "error": "invalid_slides", "message": "..." }`: the saved `slide.json` does not follow `slide.schema.json` (one made before a schema change). Generate the slides again. |

### `GET /slides/{projectId}`

The saved slides as a page to open in the browser, such as in a new tab. It is not under `/api`, so the address the user sees is a plain page URL. Arrow keys move between slides and F toggles full screen. The page loads Noto Sans TC from the site's `/fonts/`, and a `Content-Security-Policy` header lets it load nothing else.

| Status | Body |
| --- | --- |
| `200` | `text/html`: the slides. |
| `404` | Plain text: the project does not exist, or it has no slides yet. |
| `422` | Plain text: the saved slides were made before a schema change. Generate them again. |
| `413` | `{ "error": "export_too_large" }`, as for the export. |

### `GET /api/health`

Checks that the server can reach Firestore by writing and reading the document `_health/ping`.

Response `200`:

```json
{ "ok": true, "firestore": true }
```

Response `503` when the Firebase values are missing or wrong, or Firestore cannot be reached. The server log says why, for example "Failed to parse private key".

```json
{ "ok": false, "firestore": false, "error": "firestore_unavailable" }
```

---

## For the frontend: common tasks

| Task | Call |
| --- | --- |
| Show the project list | `GET /api/projects` |
| Show a project's current state | `GET /api/projects/{projectId}/state`, then render `content` as Markdown |
| List what was merged in a reporting period | `GET /api/projects/{projectId}/states?from=...&to=...`, then read each `pull_request` |
| Open one snapshot from the list | `GET /api/projects/{projectId}/states/{eventId}` |
| Write and save a report for a range | `POST /api/projects/{projectId}/report/generate` |
| Open a project's saved report | `GET /api/projects/{projectId}/report` |
| Save the edited report | `PUT /api/projects/{projectId}/report`, only if the text changed |
| Make slides from the saved report | `POST /api/projects/{projectId}/slide/generate` |
| Show the slides in the browser | Open `/slides/{projectId}` in a new tab |
| Download the slides | `GET /api/projects/{projectId}/slide/export?format=zip` or `format=pptx` |

```ts
const params = new URLSearchParams({
  from: "2026-11-14T00:00:00+08:00",
  to: "2026-11-18T00:00:00+08:00",
});
const res = await fetch(`/api/projects/${projectId}/states?${params}`);
const { snapshots, truncated } = await res.json();
```

```ts
const project = `/api/projects/${projectId}`;
const json = { "Content-Type": "application/json" };

// Generate (and save) a report for the selected range, then save the user's edits.
const range = { from_event_id: first.event_id, to_event_id: last.event_id };
const { report } = await (await fetch(`${project}/report/generate`, { method: "POST", headers: json, body: JSON.stringify({ brief, ...range }) })).json();
if (edited !== report) {
  await fetch(`${project}/report`, { method: "PUT", headers: json, body: JSON.stringify({ report: edited }) });
}

// Slides from the saved report, then show them.
await fetch(`${project}/slide/generate`, { method: "POST" });
window.open(`/slides/${projectId}`, "_blank", "noopener");
```
