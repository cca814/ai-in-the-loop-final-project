# Slide Generator

## 1. Purpose and Design Status

The Slide Generator reads Project State snapshots submitted by the Intent Supervisor and helps the user generate and edit `report.md`. The saved report can then be turned into slides that are viewed in the page or downloaded as offline web slides or a PowerPoint file.

The architecture was recorded in the [Decisions Log](../DECISIONS.md) on 2026-11-11, the Project State schema on 2026-11-18, and its change to Markdown content on 2026-11-24. This document records what is implemented and what is not.

## 2. Goals and Scope

The full workflow should let a user:

- Select a project and view its latest Project State.
- Ask the LLM to generate a detailed Markdown report, then use it as context for separate slide generation.
- Edit the report by hand or ask the LLM to revise it.
- Keep one saved report per project, with the slides made from it, and open it again later.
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

Open `/` after following [setup](../slide-generator/README.md#run-it-locally). The steps are in [Use the web page](../slide-generator/README.md#use-the-web-page).

**Load project** reads the project's States list and its saved report, if any. The timeline selects a range from a movable start to the latest State, and **View state details** reads a State's content only when the user opens it. The browser sends only the brief and the first and last State of the range; the server reads the States in between.

A generated report is saved on the server at once. Edits are saved when the user clicks **Continue to presentation** and the text changed, which also deletes the old slides. The presentation view shows the slides in a frame from `/slides/{projectId}` and downloads them through the export endpoint. [`ProjectContext`](../slide-generator/app/contexts/) holds the loaded project, so the three components share it.

## 5. LLM Report Generation

`app/api/projects/[projectId]/report/generate/route.ts` reads the selected range of
States and sends them with the brief through the shared provider in `lib/ai/`. `LLM_PROVIDER` defaults to `google`;
`anthropic` selects Claude. Credentials and model names are configured on the server.
The prompt in `lib/reports/prompt.ts` requests a continuous Markdown report,
without slide pages or speaker notes, based only on the supplied States.

The States go to the model in timeline order; a range with a missing State file is rejected.
The server limits report input to 200 States and 1,000,000 UTF-8 bytes; this is not a model token
budget. Generated facts still require human review.

The Python workflows also support `openai`. Reading a public repository directly,
rebuilding past States and revising the report by chatting with the model are not implemented.

## 6. Slide Generation

Saved `report.md` -> `slide.json` -> web slides (in the browser or as an offline ZIP) or PowerPoint (PPTX). This section explains how each part works and why it is built that way. Read it before reviewing or changing anything under `slide-generator/lib/deck/`, `slide-generator/lib/slides/` or the slide routes. The endpoints are in [API.md](../slide-generator/API.md#report-and-slides), and the decisions in the [Decisions Log](../DECISIONS.md) entries of 2026-12-09 and 2026-12-10.

### 6.1 What the flow has to achieve

The design follows from five requirements:

1. **It runs on Vercel.** Serverless functions have no browser. The previous tool, Slidev, needed Vite and Chromium, so it could only run on a local server.
2. **Web slides and PowerPoint look the same.** Users choose a format by where they present, not by which one looks better.
3. **The model's output is always usable.** A deck that breaks the layout, overflows a slide or invents a link must never reach the user.
4. **Decks are not monotonous.** A model left alone writes ten bullet slides in a row.
5. **Chinese and English both work**, including offline.

Each part below exists to meet one or more of these.

### 6.2 The pipeline at a glance

```mermaid
flowchart LR
  R[report.md<br/>saved by the user] --> O[1. Outline<br/>model picks a layout per slide]
  O --> D[2. Draft<br/>model writes the slides]
  D --> C{Checks}
  C -- problems --> D
  C -- ok --> S[slide.json]
  S --> L[layout.ts<br/>boxes at fixed px]
  L --> M[marp.ts<br/>web slides]
  L --> P[pptx.ts<br/>PowerPoint]
  M --> Z[zip.ts<br/>offline ZIP or web page]
```

- **Generation** (report to `slide.json`) calls the model and runs once, on `POST /api/projects/{projectId}/slide/generate`. The result is saved.
- **Rendering** (`slide.json` to a file) calls no model and runs on every export. It is plain JavaScript and fast.

Keeping the two apart means an export never costs a model call, and the renderers can be tested without one.

### 6.3 `slide.json`: a fixed set of layouts

`slide.json` is a list of slides, and each slide uses one of 13 layouts: title, section, agenda, bullets, two-column, comparison, metrics, statement, timeline, steps, table, status and closing. Each layout has its own fields and limits, for example `metrics` has 2 to 4 items, each a value of at most 12 characters and a label of at most 50. See [the example](../slide-generator/schemas/examples/slide.json) and [the field guide](../slide-generator/schemas/README.md).

**Why layouts instead of Markdown.** With Markdown as the source, the model could write anything: nested lists, long tables, raw HTML. Each renderer would have to handle all of it, and PowerPoint has no Markdown. A fixed set of layouts limits what the renderers must support, and lets each layout be designed and tested once.

**One list, used everywhere.** [`lib/deck/layouts.ts`](../slide-generator/lib/deck/layouts.ts) describes every layout once: when to use it, when not to, and its limits. The schema descriptions, the prompt and the tests are all built from it, so the model is told exactly what the schema accepts.

**One schema, written once.** [`lib/deck/schema.ts`](../slide-generator/lib/deck/schema.ts) defines the deck in Zod. `schemas/slide.schema.json` is generated from it (`npm run schema`), and a test fails if the committed file is out of date.

**Text markup.** Slide text is plain text on one line. `**double asterisks**` mark emphasis; nothing else is markup. This keeps escaping simple and identical in both formats.

### 6.4 Generation: from report to `slide.json`

The code is in [`lib/slides/`](../slide-generator/lib/slides/). The route is `POST /api/projects/{projectId}/slide/generate`, which reads the **saved** report, never text sent by the browser.

#### Two model calls: plan first, then write

1. **Outline.** The model returns a title, the language, and for each slide a layout and a one-line purpose.
2. **Slides.** The model writes the deck from the report and the approved outline.

**Why two calls.** Variety is a property of the whole deck, and it is cheap to fix in an outline of short lines. If the model wrote the full deck first, fixing "too many bullet slides" would mean rewriting most of it. Planning first also gives the second call a clear structure to follow.

#### The draft schema

In the second call the model does not fill in `slide.json` directly. It fills in a **draft** ([`draft.ts`](../slide-generator/lib/slides/draft.ts)), which `fromDraft` turns into a deck.

The providers use *constrained decoding*: the output is forced to match a JSON schema while it is written. That only works if the provider accepts the schema, and the full deck schema is too much:

- Gemini treats each optional field and each length or count limit as added complexity, and rejects schemas that are too complex.
- The AI SDK's Anthropic provider stops enforcing a schema with more than 10 optional fields. With `sources` on every layout, the deck has more.

So the draft has **no optional fields** (an empty string or list means "leave it out") and **no limits** (each limit is written in the field's description instead). The limits are still enforced: the draft is converted and checked against the full schema afterwards, and any problem goes back to the model. A test checks that every deck survives `toDraft` and `fromDraft` unchanged, so the two schemas cannot drift apart.

> These provider limits are stated from the providers' behaviour but were not re-measured when this document was written. If a later provider version accepts the full schema, the draft can be removed.

#### Checks and retries

After each call the result is checked ([`lib/deck/checks.ts`](../slide-generator/lib/deck/checks.ts)). Problems are written as plain sentences, such as `Slide 4 (table): its text is too long to fit on one slide. Shorten it or split it across slides.`, and sent back to the model in the same conversation, at most twice per step.

| Kind | Checks | If still failing after the retries |
| --- | --- | --- |
| **Hard** | The deck follows the schema. The text of every slide fits on its page. Every cited link appears in the report. | The request fails with `502 invalid_model_output`, and nothing is saved. |
| **Soft** | The first slide is `title`; `closing` is last; no more than 2 of the same layout in a row; `bullets` on at most 40% of slides; at least 4 different layouts from 6 slides up. | The deck is kept. |

**Why the split.** A hard problem makes the deck wrong or unreadable: broken layout, cut-off text, an invented source. A soft problem only makes it dull, and failing the whole request for that would waste the work.

**Why links are checked.** The report is the only source of facts. A model asked for "sources" will invent plausible URLs; checking each one against the report text stops that.

The same layout rules appear in the prompt, so the model usually gets them right the first time; the checks catch the rest.

#### Saving the result

Slides are saved as soon as they are generated, because users cannot edit them. Generation can take a minute. If the report is generated again or saved in the meantime, the late slides are written to the old save's folder and the request fails with `409 report_changed`, as section 4.1 explains, so a late result can never replace or mix with the current files. See [`lib/store/report.ts`](../slide-generator/lib/store/report.ts).

### 6.5 Rendering: one arrangement, two renderers

#### The shared arrangement

[`lib/deck/layout.ts`](../slide-generator/lib/deck/layout.ts) turns every slide into a **frame**: a list of boxes at fixed pixel positions on a 1280 × 720 page. A box is either text (with its paragraphs, size, color and alignment) or a shape (a line or a filled rectangle). Both renderers draw exactly these boxes.

**Why share it.** If each renderer laid out slides its own way, the web slides would use CSS flow and the PPTX would use hand-placed coordinates, and every layout would have to be built twice and kept in step. With one arrangement, the two formats can differ only where a browser and PowerPoint wrap a line differently.

How a slide is placed:

1. Each layout builds its blocks (heading, list, columns, table…) at full size.
2. The blocks are stacked and centered vertically, as in uncover.
3. If they are taller than the page, every size shrinks together: 90%, 80%, down to 50%.
4. If even 50% does not fit, the frame records an overflow. That is the "text does not fit" hard problem in [Checks and retries](#checks-and-retries).

#### Measuring text without a browser

To stack blocks, `layout.ts` must know how tall each text block will be, on a server with no browser. [`lib/deck/text.ts`](../slide-generator/lib/deck/text.ts) estimates it:

- `textWidth` adds up the width of each character from a table of measured widths, plus the letter spacing.
- `lineCount` wraps Latin text between words and Chinese text between any two characters, as browsers do, and counts the lines.
- Lines are measured against a box 4% narrower than the real one, so a line that only just fits counts as wrapping instead of overflowing.

It is an estimate. A real browser or PowerPoint may break a line one word differently, which is the main remaining difference between the formats.

#### Style: Marp's uncover theme, measured

The style comes from Marp's built-in **uncover** theme. [`lib/deck/theme.ts`](../slide-generator/lib/deck/theme.ts) extends it with three things only:

1. **The font, Noto Sans TC.** uncover uses the system's fonts, which differ on every computer and do not cover Chinese. The PPTX can name only one font, and the text measurement needs to know which font it measures, so both formats use one known font. It is licensed under the SIL Open Font License, so it may be shipped in the ZIP.
2. **Two status colors** for the `status` layout, which uncover has no equivalent for.
3. **Classes for absolutely placed boxes**, so the web slides can draw the frames from `layout.ts`.

The web slides use this theme directly. The PPTX cannot use CSS, so it reads the same values from [`lib/deck/uncover-tokens.json`](../slide-generator/lib/deck/uncover-tokens.json).

**How the tokens are made.** [`scripts/extract-theme-tokens.ts`](../slide-generator/scripts/extract-theme-tokens.ts) (`npm run theme:tokens`) renders a sample deck with marp-core, opens it in Chromium through Playwright, and reads what the browser computed:

- page size, padding, font size, letter spacing, line height and heading sizes from `getComputedStyle`;
- colors by styling a probe element with each of uncover's CSS variables, then painting the result on a 1-pixel canvas to get a solid hex value, once for normal and once for inverted slides;
- the page-number corner from `section::after`, the footer and the table borders;
- the width of every printable ASCII character, regular and bold, by measuring each one at 100px. One Chinese character stands for all of them.

**Why measure instead of copying the values by hand.** Hand-copied values miss inherited styles and drift with every Marp upgrade. Measured values are what the browser actually draws. The script runs on a developer's machine only, after changing `theme.ts` or upgrading `@marp-team/marp-core`. The JSON records the marp-core version it was measured with. Chromium is never needed on the server.

#### The renderers

| File | Output | How |
| --- | --- | --- |
| [`marp.ts`](../slide-generator/lib/deck/marp.ts) | HTML and CSS | Writes one Marp slide per frame, whose body is one line of HTML: each box as an absolutely placed element. marp-core renders it with the theme. |
| [`pptx.ts`](../slide-generator/lib/deck/pptx.ts) | `.pptx` | Draws each box as a PowerPoint text box or shape with PptxGenJS, converting px to inches and points, with colors from the tokens. The text stays editable. |
| [`zip.ts`](../slide-generator/lib/deck/zip.ts) | ZIP, or a web page | Wraps the Marp HTML in a page with a small viewer (arrow keys, F for full screen, slide number in the URL). The ZIP carries only the font files for the characters on the slides, since Vercel caps a response at 4.5 MB; the web page loads them from the site's `/fonts/`. |
| [`files.ts`](../slide-generator/lib/deck/files.ts) | HTTP response | Builds the `pptx` or `zip` download, or the web page served at `/slides/{id}`, and sets the headers. |

**Security.** All slide text comes from a model and is untrusted. `marp.ts` escapes every piece of text as HTML, and Marp is configured with an allowlist that admits only the tags and attributes `marp.ts` itself writes, so slide text cannot add markup or scripts. The web page is also sent with a Content Security Policy that lets it run only its own inline script and load only the site's fonts.

### 6.6 How to change things

**Add a layout.**
1. Add it to `layouts.ts` with its use, avoid and limits.
2. Add its fields to `schema.ts` and to the draft in `draft.ts`.
3. Add its arrangement to `ARRANGE` in `layout.ts`.
4. Add a slide using it to `schemas/examples/slide.json`.
5. Run `npm run schema`, `npm test` and `npm run visual:diff`.

The tests fail until the schema, the draft, the arrangement and the example all have it.

**Change a limit** (such as the maximum title length): change it in `layouts.ts` and `schema.ts`, and the description in `draft.ts`. Run `npm run schema`.

**Change the look** (colors, sizes, font): change `theme.ts`, then run `npm run theme:tokens` so the PPTX follows. Compare both formats with `npm run visual:diff`.

**Upgrade marp-core:** run `npm run theme:tokens` and `npm run visual:diff`, and check the diff of `uncover-tokens.json`.

### 6.7 Known limits

- **Line breaks are estimated.** The two formats can wrap a line one word differently.
- **The PPTX does not contain the font.** On a computer without Noto Sans TC, PowerPoint substitutes another font and line breaks may shift.
- **Only Chromium and LibreOffice have been checked.** Firefox, Safari and real PowerPoint are not yet verified.
- **The provider limits behind the draft schema were not re-measured** ([The draft schema](#the-draft-schema)).
- **No images.** There is no image source, so no layout takes one.
- **Slides cannot be edited**, only regenerated.
- **The example deck is in English**, so the visual comparison does not cover Chinese text unless it is given a Chinese deck.

### 6.8 File map

| Path | Role |
| --- | --- |
| `lib/deck/layouts.ts` | The 13 layouts and the deck rules |
| `lib/deck/schema.ts` | The deck schema (Zod) |
| `lib/deck/checks.ts` | Hard and soft checks |
| `lib/deck/layout.ts` | Slide to frame: boxes at fixed positions |
| `lib/deck/text.ts` | Emphasis, escaping, text measurement |
| `lib/deck/theme.ts` | The Marp theme: uncover plus three changes |
| `lib/deck/uncover-tokens.json` | Values measured from the theme |
| `lib/deck/fonts.ts` | Noto Sans TC files and `@font-face` rules |
| `lib/deck/marp.ts`, `pptx.ts`, `zip.ts`, `files.ts` | The renderers and the formats |
| `lib/slides/prompt.ts`, `draft.ts`, `generate.ts` | Prompts, the draft schema, the two-step generation |
| `lib/store/report.ts` | The saved report and slides in Firestore and Blob |
| `scripts/` | Schema generation, theme measurement, visual comparison, font copying |

All paths are under `slide-generator/`.

## 7. Checks and Scope

Tests are centralized in [tests/](../slide-generator/tests/). See [TESTING.md](../slide-generator/TESTING.md) for unit tests, optional browser regressions, manual acceptance and verification limits. The main checks:

| Check | What it covers | Command |
| --- | --- | --- |
| Deck tests ([`deck.test.ts`](../slide-generator/tests/deck.test.ts)) | Schema, generated JSON schema in sync, text measurement, every example slide fits, escaping, PPTX, ZIP and web contents | `npm test` |
| Generation tests ([`slides.test.ts`](../slide-generator/tests/slides.test.ts)) | Outline then slides, retries with feedback, rejection, the draft round trip. Model replies are injected; no paid model is called. | `npm test` |
| Visual comparison | Draws every example slide as web (Chromium) and PPTX (LibreOffice) and reports the share of pixels that differ | `npm run visual:diff` |
| API client tests ([`api-client.test.ts`](../slide-generator/tests/api-client.test.ts)) | The web page's calls to the API, with injected responses | `npm test` |
| API test ([`api-test.ts`](../slide-generator/tests/api-test.ts)) | Save and replace a report, and export its slides in every format, against a running server | `npm run test:api` |

Injected responses do not prove live provider or database connectivity. A live run of slide generation remains unverified.
