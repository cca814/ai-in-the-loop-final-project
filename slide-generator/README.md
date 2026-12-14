# Slide Generator

Report editor: [setup and workflow](#report-workflow).

The Slide Generator stores the Project State snapshots that the Intent Supervisor submits after each merged PR, and one saved report per project, a `report.md` with the `slide.json` made from it. It turns the report into slides that can be viewed in the browser or downloaded as offline web slides or a PowerPoint file. The Markdown and JSON files are kept in Vercel Blob and the other data in Firestore, served by a Next.js API described in [API.md](API.md).

- **Production:** <https://ai-in-the-loop-final.aronchiang.com/reports>
- **Health check:** <https://ai-in-the-loop-final.aronchiang.com/api/health> returns `{"ok":true,"firestore":true}` when the server can reach Firestore.

## Run it locally

### Before you start

- Node.js 24.12 or later, with npm.
- The three Firebase values and the Blob token for `.env.local`. Ask the Firebase maintainer for them in a private message. Never commit them, or paste them into an issue, a PR or a group chat.

Local development connects to **the same Firestore database and Blob store as production**. Anything you write locally also appears on the deployed site, so use the example project `demo-app` for tests.

### Steps

From the repository root (skip the copy if `.env.local` already exists):

```bash
cd slide-generator
npm ci
cp .env.example .env.local
```

Open `.env.local` and fill in:

| Variable | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | From the Firebase maintainer |
| `FIREBASE_CLIENT_EMAIL` | From the Firebase maintainer |
| `FIREBASE_PRIVATE_KEY` | From the Firebase maintainer. Keep the surrounding double quotes and the `\n` sequences on one line. |
| `BLOB_READ_WRITE_TOKEN` | From the Firebase maintainer. Gives access to the Vercel Blob store that holds the Markdown and JSON files. |
| `INGEST_TOKEN` | Any long random string for local use, for example the output of `openssl rand -hex 32` |

Start the server:

```bash
npm run dev
```

Open <http://localhost:3000/api/health>. It should show `{"ok":true,"firestore":true}`. If it shows an error, check the three Firebase values. This checks Firestore only; loading State content also needs the Blob settings above.

After you change `.env.local` or any file in `schemas/`, stop the server with Ctrl+C and start it again.

### Try the main flow

Run these from `slide-generator/` while the server is running.

**1. Submit three example snapshots**, as the Intent Supervisor does after each merged PR:

```bash
TOKEN=$(grep '^INGEST_TOKEN=' .env.local | cut -d= -f2- | tr -d '"')
P=http://localhost:3000/api/projects/demo-app
for n in 1001 1002 1003; do
  curl -s -X POST "$P/states" -H "Authorization: Bearer $TOKEN" --data-binary @schemas/examples/gh-run-$n.json; echo
done
```

Each line should show `"ok":true`. If the snapshots were stored before, it shows `"duplicate":true`, which is also fine. A `409` means the project already has a newer snapshot; you can still read it in the next step.

**2. Read the project's state:**

```bash
curl -s "$P/states"; echo   # one line per merged PR, oldest first
curl -s "$P/state"; echo    # the latest snapshot, with its Markdown content
```

**3. Save the project's report and read it back:**

```bash
curl -s -X PUT "$P/report" -H 'content-type: application/json' -d '{"report":"# Hello"}' -o /dev/null -w '%{http_code}\n'   # 204
curl -s "$P/report"; echo   # {"report":"# Hello"}
```

Each project keeps one report. Generating a report (`POST $P/report/generate`) or slides (`POST $P/slide/generate`) calls the model, so neither is part of this check.

### Run the API tests

With the server running, in a second terminal:

```bash
cd slide-generator
npm run test:api
```

[`tests/api-test.ts`](tests/api-test.ts) runs 18 checks through the whole flow: submitting snapshots (including a resubmission, an out-of-order snapshot and invalid ones), listing and reading them, and saving, listing, overwriting and opening a report. Each run uses a new project, `api-test-<time>`, and deletes it from Firestore and its files from Blob when it finishes. Expected result: `pass 18`, `fail 0`.

To test the deployed site, run `BASE_URL=https://slide-generator-delta.vercel.app npm run test:api`. This needs the production `INGEST_TOKEN` in `.env.local`.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run test:api` | Runs the API tests against a running server |
| `npm run lint` | Runs ESLint |
| `npm run build` | Builds for production. It needs a filled-in `.env.local`. |

## Deployment

Every push to `main` that changes `slide-generator/` is deployed to Vercel production by [`.github/workflows/deploy-slide-generator.yaml`](../.github/workflows/deploy-slide-generator.yaml), which then calls `/api/health`. To deploy without a new commit, open **Actions → Deploy Slide Generator → Run workflow**.

- The Firebase values and `INGEST_TOKEN` for production are stored in the Vercel project settings.
- The Blob store `slide-generator-blob` is connected to the Vercel project, which sets `BLOB_STORE_ID`. Deployed functions reach it with Vercel's OIDC token, so production does not need `BLOB_READ_WRITE_TOKEN`.
- The workflow uses the repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, and the variable `SLIDE_API_URL`. Only the repository owner can change them.

## Where things are

| Path | Contents |
| --- | --- |
| `app/api/` | The API routes |
| `lib/` | Firestore and Blob access, request validation, and slide generation and rendering |
| `tests/api-test.ts` | The API tests |
| `schemas/` | The Project State and slide JSON Schemas, their field guide and examples |
| `API.md` | Input and output of every endpoint |

## Report workflow

Use the [local setup](#run-it-locally) above. All npm commands run inside
`slide-generator/`, where `package.json` lives; the repository root has no package.
From the repository root you can also start it with:

```sh
npm --prefix slide-generator run dev
```

Windows: use `npm.cmd` if PowerShell blocks `npm.ps1`.
Open **http://localhost:3000/**, or the port printed by Next.js.

### AI settings

Set one provider in `slide-generator/.env.local`, then restart the server:

| `LLM_PROVIDER` | Required variables |
| --- | --- |
| `google` (default when omitted) | `GOOGLE_API_KEY`, `GOOGLE_MODEL` |
| `anthropic` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` |

Use a model available to that key. The page uses the shared provider in `lib/ai/`.
`LLM_PROVIDER` defaults to `google`; this app supports `google` and `anthropic`. The repository’s Python workflows also support `openai` with `OPENAI_API_KEY` and an optional `OPENAI_MODEL` override. Provider identifiers use vendor names; model IDs such as `gemini-*` and `claude-*` remain unchanged. `INGEST_TOKEN` is used by the upload API, not the report page.

### Use the report editor

1. Select an existing project and click **Load project**. **Refresh projects** preserves the draft.
2. Under **Report period**, drag the start left; the end stays at the latest loaded State. Scroll to see more versions and hover a node for its time and PR title. The default is the latest State only.
3. Expand **Project details** to inspect the selected States. Older content loads when opened; failed reads offer **Retry**.
4. Enter a brief and generate the report. Every State in the selected range, including both ends, is sent in order. A failed read prevents a partial request and preserves the draft.
5. Edit, preview or use synchronized split view, then **Download Markdown**. Reloading loses unsaved edits.

Changing the period preserves the draft but requires regeneration before creating
slides from a generated report. A report entered into an empty editor has no generated period to invalidate.
Loading another project or regenerating an existing report asks for confirmation.

### Slides (API only)

The slide API is not yet connected to the editor: its presentation controls still call the legacy routes below. Use the endpoints in [API.md](API.md#report-and-slides) directly, or `npm run test:api`.

`slide.json` holds the slides; see [the field guide](schemas/README.md#slidejson). Each slide uses one of 13 layouts, such as bullets, comparison, metrics, timeline or status. `POST /api/projects/{id}/slide/generate` makes them from the project's saved report: the model plans the deck, choosing a layout for each slide, then writes it. Two tools draw it:

| Format | Tool | Result |
| --- | --- | --- |
| Web slides (new tab, or ZIP) | [marp-core](https://github.com/marp-team/marp-core) with Marp's uncover theme | A page with the Noto Sans TC font files; arrow keys move between slides, F toggles full screen |
| PowerPoint | [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) | Editable text boxes and shapes |

They look the same because they share two sources:

- **Arrangement:** [`lib/deck/layout.ts`](lib/deck/layout.ts) places every box of every slide. Both renderers draw those boxes.
- **Style:** Marp's uncover theme, with the font set to Noto Sans TC ([`lib/deck/theme.ts`](lib/deck/theme.ts)). The PPTX reads uncover's colors, sizes and spacing from [`lib/deck/uncover-tokens.json`](lib/deck/uncover-tokens.json), which `npm run theme:tokens` measures from the theme in Chromium.

Line breaks can still differ slightly, because browsers and PowerPoint wrap text differently. The PPTX names Noto Sans TC; on a computer without it, PowerPoint substitutes another font. See [docs/slide-generation.md](../docs/slide-generation.md) for how it works.

Limits:

- The history API lists at most 200 States. If truncated, only the latest State is enabled, with a notice.
- Report input is capped at 1,000,000 UTF-8 bytes. Select fewer States if exceeded; model token limits still apply.
- Range reads share a 290-second deadline. Failure, timeout or excessive input cancels pending reads and preserves the draft.
- Reload the project to include newly submitted States.

### Presentation status

The old Slidev renderer and its nested packages have been removed, and so have the
legacy `/api/reports/*` endpoints. The editor's report, slide and export controls
call those removed endpoints until it is switched to the report and slide API above.
No Chromium installation is needed on the server.

### Checks and code

See [TESTING.md](TESTING.md) for unit tests, optional browser regressions and manual
acceptance. Injected responses do not prove live AI/database connectivity.
For local production mode, run `npm run build`, then `npm start` inside `slide-generator/`.

- `components/`: report editor, timeline and State details.
- `app/`: page entry, browser API adapter and workspace types/errors.
- `app/api/projects/[projectId]/report/`: generate, read and save the project's report.
- `app/api/projects/[projectId]/slide/`: make slides from the saved report, and export them.
- `lib/ai/`: shared Gemini/Claude calls; `lib/reports/prompt.ts`: report prompt.
- `lib/store/`: the saved report and slides in Firestore and Blob, and the States of a range.
- `lib/slides/`: the slide prompts and the two-step slide generation with checks and retries.
- `lib/deck/`: the slide schema, layouts, arrangement and the Marp, ZIP and PPTX renderers.
- `scripts/`: schema generation, theme measurement, the visual comparison, and copying the fonts to `public/fonts` (run by `npm run dev` and `npm run build`).
- `tests/`: tests and fixtures. Storage API contracts are in [API.md](API.md).
