# Slide Generator

Report editor: [setup and workflow](#report-workflow).

The Slide Generator stores the Project State snapshots that the Intent Supervisor submits after each merged PR, and the reports that users save, each a `report.md` with its `slide.json`. The Markdown and JSON files are kept in Vercel Blob and the other data in Firestore, served by a Next.js API described in [API.md](API.md).

- **Production:** <https://ai-in-the-loop-final.aronchiang.com/reports>
- **Health check:** <https://ai-in-the-loop-final.aronchiang.com/api/health> returns `{"ok":true,"firestore":true}` when the server can reach Firestore.

## Run it locally

### Before you start

- Node.js 24.12 or later, with npm.
- The three Firebase values and the Blob token for `.env.local`. Ask the Firebase maintainer for them in a private message. Never commit them, or paste them into an issue, a PR or a group chat.

Local development connects to **the same Firestore database and Blob store as production**. Anything you write locally also appears on the deployed site, so use the example project `demo-app` for tests.

### Steps

From the repository root:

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

Open <http://localhost:3000/api/health>. It should show `{"ok":true,"firestore":true}`. If it shows an error, check the three Firebase values.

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

**3. Save a report and open it again:**

```bash
curl -s -X POST "$P/reports" -d '{"name":"Test report","report":"# Hello","slide":{"pages":[]}}'; echo
curl -s "$P/reports"; echo
```

The first command returns the new report's `id`. Open it, with both files, using `curl -s "$P/reports/<id>"`.

### Run the API tests

With the server running, in a second terminal:

```bash
cd slide-generator
npm run test:api
```

[`tests/api-test.mjs`](tests/api-test.mjs) runs 18 checks through the whole flow: submitting snapshots (including a resubmission, an out-of-order snapshot and invalid ones), listing and reading them, and saving, listing, overwriting and opening a report. Each run uses a new project, `api-test-<time>`, and deletes it from Firestore and its files from Blob when it finishes. Expected result: `pass 18`, `fail 0`.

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
| `lib/` | Firestore and Blob access, and request validation |
| `tests/api-test.mjs` | The API tests |
| `schemas/` | The Project State JSON Schema, its field guide and example snapshots |
| `API.md` | Input and output of every endpoint |

## Report workflow

Requires Node.js 24.12+. Follow the Firebase setup above, then install the rendering package from `slide-generator`:

```sh
npm ci --prefix slide-export
```

Add the selected provider settings to the existing `slide-generator/.env.local` (Git-ignored):

```dotenv
LLM_PROVIDER=google
GOOGLE_API_KEY=your-google-api-key
GOOGLE_MODEL=your-available-model-id

# Alternatively, set LLM_PROVIDER=anthropic and configure:
# ANTHROPIC_API_KEY=your-anthropic-api-key
# ANTHROPIC_MODEL=your-available-model-id
```

`LLM_PROVIDER` defaults to `google`; this app supports `google` and `anthropic`. The repository’s Python workflows also support `openai` with `OPENAI_API_KEY` and an optional `OPENAI_MODEL` override. Provider identifiers use vendor names; model IDs such as `gemini-*` and `claude-*` remain unchanged. `INGEST_TOKEN` is used by the upload API, not the report page.

Projects must already have a current State submitted by the Intent Supervisor; the page does not create States.

Start or restart `npm run dev` and open **http://localhost:3000** (or the printed port). Windows: use `npm.cmd` if PowerShell blocks `npm.ps1`. See [Slide export](slide-export/README.md#local-setup) if Chromium installation needs attention.

### Use the report editor

1. Projects load when the page opens. Select one and click **Load project**. **Refresh projects** updates the list without clearing the draft.
2. Only the project's current State is fetched. **Project details** shows the source; there are no history or range controls. Switching projects requires loading the new project before generation or export.
3. Enter a brief and generate the report. Edit, preview or use synchronized split view; download Markdown before refreshing.
4. Review and confirm the report, then generate read-only `slides.md`. Automatic effects let the selected model choose validated transitions and layout settings without rewriting the report.
5. Download `slides.md`, open the local web presentation, or download PPTX/portable ZIP. Local rendering/playback supports `npm run dev` and `npm start`; Vercel rendering/playback is disabled.

Reports and slides stay in this page only. Download their Markdown before refreshing; save/open controls are not included.
Loading a project over existing content or regenerating requires confirmation; failed requests preserve existing content.
Changing the report or effects invalidates the corresponding presentation confirmation/output.

### Report checks

From `slide-generator`:

```sh
node --test tests/*.test.mjs
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js app report-agent slide-export tests
```

Tests use official schema examples and injected responses, not a Mock runtime API or a paid model.
They do not establish live Firebase/Gemini correctness or presentation layout quality.
See [Report Agent](report-agent/README.md) for CLI usage and [API.md](API.md) for existing storage endpoints.
For local production mode, run `npm run build`, then `npm start`. The build retains the existing Firebase environment requirements. Install `slide-export` dependencies on the same machine; presentation files still use local storage.

### Report code layout

- `app/`: English workspace and adapters for the existing project APIs.
- `app/api/reports/`: report generation, slide generation and local rendering routes.
- `report-agent/`: State preparation, Gemini transport, prompts and report validation.
- `slide-export/`: Slidev conversion, effects and local web/PPTX/ZIP rendering.
- `tests/`: automated tests and fixtures. No Mock Firebase or historical reconstruction runtime is included.
