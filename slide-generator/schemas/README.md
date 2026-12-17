# Project State Schema

The Intent Supervisor submits one Project State snapshot to the Slide Generator when a same-repository PR is merged into `main`. This page explains every field in [`project_state.schema.json`](project_state.schema.json). See [`examples/`](examples/) for three consecutive snapshots of a made-up project, from `gh-run-1001.json` to `gh-run-1003.json`.

A snapshot has two parts:

- **Fields that the workflow script fills**, such as the event ID, the previous snapshot and the merged PR. The server checks their format and uses them to detect resubmissions, keep the order and list snapshots.
- **`content`**, the project's state written as Markdown. The server saves it unchanged as a Markdown file in Vercel Blob and does not check its structure. The API returns it in `content` like any other field.

## Fields

| Field | Required | What to fill in | Purpose |
| --- | --- | --- | --- |
| `event_id` | Yes | ID of this submission, e.g. `gh-run-<github.run_id>`. Must not contain `/`. | Detects resubmissions: the same `event_id` is stored only once. Also becomes the stored state's ID. |
| `project_id` | Yes | Stable project ID, e.g. `demo-app`. Must equal `{projectId}` in the request URL. | Identifies the project in URLs and in Firestore. The name may change; the ID never does. |
| `project_name` | Yes | Project name. | Shown in the project list and report titles. |
| `repository.full_name` | Yes | GitHub `owner/name`. | Shows which repository the data comes from. |
| `repository.url` | Yes | Repository URL. | Linked from the website. |
| `source_commit_sha` | Yes | The merge commit on the default branch (40-character SHA). | Traces which version of the code a report was based on. |
| `base_state_id` | Yes | `event_id` of the previous snapshot; `null` for the project's first snapshot. | Prevents an old state from overwriting a newer one: the server returns `409` if this is not the current state. |
| `updated_at` | Yes | When the snapshot was built, ISO 8601 with a time zone, e.g. `2026-11-17T14:00:00+08:00`. | Shown as "data as of" on the website and in `report.md`. Used to find the snapshots in a reporting period. |
| `pull_request.number` | Yes | Number of the merged PR. | Shown as "PR #42". |
| `pull_request.title` | Yes | Title of the merged PR. | Shown in the snapshot list. |
| `pull_request.url` | Yes | `https://` link to the PR. | Linked from the website and reports. |
| `pull_request.merged_at` | Yes | When the PR was merged, ISO 8601 with a time zone. | The actual merge time, which can differ from `updated_at`. |
| `generator` | No | Tool `name`, `version` and optional `model` that produced `content`. | Tracing when the data looks wrong. |
| `content` | Yes | The project's state as Markdown, at least one character. | Material for reports. Describe the **whole project as it is now**, not only what the PR changed. |

## Where the script gets each value

The [workflow](../../.github/workflows/project-state-uploader.yaml) passes merge metadata to the [uploader](../../scripts/project_state_uploader.py), which builds the snapshot.

| Field | Source |
| --- | --- |
| `event_id` | `gh-run-${{ github.run_id }}` |
| `project_id`, `project_name` | [`project.id` and `project.name`](../../.github/intent-supervisor.json) at the merge commit |
| `repository.full_name` | `${{ github.repository }}` |
| `repository.url` | `${{ github.server_url }}/${{ github.repository }}` |
| `source_commit_sha` | `github.event.pull_request.merge_commit_sha` |
| `base_state_id` | The `event_id` from `GET /api/projects/{projectId}/state`, or `null` if it returns `404` |
| `updated_at` | The uploader's local time with UTC offset, formatted in Python with `now.isoformat(timespec="seconds")` |
| `pull_request` | `number`, `title`, `html_url` and `merged_at` of `github.event.pull_request` |
| `generator` | The uploader's `GENERATOR_NAME`, `GENERATOR_VERSION` and resolved model ID when available. |
| `content` | The Markdown produced by the Intent Supervisor |

Pass the PR title to scripts through an environment variable, not by writing `${{ github.event.pull_request.title }}` inside `run:`. A title can contain shell commands, and GitHub inserts `${{ }}` values into the script before it runs.

## slide.json

[`slide.schema.json`](slide.schema.json) defines `slide.json`, the slides of one report. A model writes it from the confirmed `report.md`, and both presentation formats (the web slides and the PPTX) are drawn from it. See [`examples/slide.json`](examples/slide.json), which uses every layout.

`slide.schema.json` is generated from [`lib/deck/schema.ts`](../lib/deck/schema.ts) by `npm run schema`. Do not edit it by hand: change `schema.ts` and run the command. A test fails when the two differ.

| Field | What to fill in |
| --- | --- |
| `version` | Always `2`. |
| `title` | The deck title, used as the page title and the download name. |
| `lang` | The language of the report and the slides, as a BCP 47 code such as `en` or `zh-TW`. It sets the labels "Sources", "Done", "In progress" and "Blocked". |
| `slides` | 1 to 40 slides, in order. Each has a `layout` and that layout's fields. |
| `slides[].sources` | Optional, on every layout: up to 3 links shown in the slide's footer, each `{ "label", "url" }` with an `https://` address from the report. |

The layouts and their fields:

| `layout` | Fields | Use |
| --- | --- | --- |
| `title` | `title`, `subtitle`? | The first slide |
| `section` | `title`, `subtitle`? | A divider before a part of the deck, on a dark background |
| `agenda` | `title`, `items` (2–6) | An overview of the parts |
| `bullets` | `title`, `bullets` (1–6 `{ text, sub? }`, up to 3 `sub` each) | One topic in a few points |
| `two-column` | `title`, `left`, `right` (1–5 each) | Two groups of points without headings |
| `comparison` | `title`, `left`, `right` (each `{ heading, items }`) | Two sides with headings |
| `metrics` | `title`, `metrics` (2–4 `{ value, label }`) | Key numbers |
| `statement` | `text`, `attribution`? | One key message or quote |
| `timeline` | `title`, `events` (3–6 `{ date, text }`) | Dated events in order |
| `steps` | `title`, `steps` (3–5 `{ title, text? }`) | An ordered process |
| `table` | `title`, `header` (2–5), `rows` (1–6, one cell per column) | Small structured data |
| `status` | `title`, `done`, `inProgress`, `blocked` (0–5 each, at least 1 in total) | Work status |
| `closing` | `title`, `points`? (0–4) | The last slide |

`?` marks an optional field. Each field also has a length limit; see the schema or [`lib/deck/layouts.ts`](../lib/deck/layouts.ts).

All text is plain text on one line. The only markup is `**double asterisks**` around words to emphasize; anything else, such as `<b>` or `# `, is shown as written. Each presentation format escapes the text in its own way.

Two rules are checked in code but not in the JSON Schema: every `table` row has one cell per header column, and a `status` slide has at least one item.
