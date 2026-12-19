# Slide Generator

The Slide Generator stores the Project States that the [Intent Supervisor](../docs/intent-supervisor.md) submits for same-repository PRs merged into `main`. In its web page, a user picks a range of States, generates a progress report with AI, edits it, and turns it into slides to view in the browser or download as offline web slides or a PowerPoint file. Each project keeps one saved report and the slides made from it.

It is a Next.js app. Markdown and JSON files are kept in Vercel Blob, and everything else in Firestore. The API is described in [API.md](API.md).

- **Production:** <https://slide-generator-delta.vercel.app/>
- **Health check:** <https://slide-generator-delta.vercel.app/api/health> returns `{"ok":true,"firestore":true}` when the server can reach Firestore.

## Run it locally

Run every npm command inside `slide-generator/`; the repository root has no `package.json`.

### What you need

- **Node.js 24.12 or later** with npm. The GitHub Actions runner uses Node.js 22 for the Vercel CLI.
- **A Firebase project** with Firestore, for the records (step 1). The free Spark plan is enough.
- **A Vercel Blob store** with private access, for the files (step 2). The free Hobby plan is enough.
- **An API key** for Gemini or Claude, to generate reports and slides (step 3).

Use your own database and store for local development. Writes using the team's production values appear on the deployed site.

### 1. Create the Firebase project

Follow the [Firebase setup in the root README](../README.md#slide-generator) through the service account download. Keep the JSON outside the repository.

### 2. Create the Blob store

In [Vercel](https://vercel.com/), open **Storage → Create → Blob** and select **Private**. Copy `BLOB_READ_WRITE_TOKEN` from the store's `.env.local` tab. For a store connected to a Vercel project, follow [step 3 of the Docker setup](../README.md#local-development-with-docker) to obtain a development token.

### 3. Get an AI key

Use one of:

- **Gemini:** create a key in [Google AI Studio](https://aistudio.google.com/apikey), and choose a model your key can use, such as `gemini-4-hydrogen`.
- **Claude:** create a key in the [Claude Console](https://console.anthropic.com/), and choose a model such as `claude-haiku-5-5`.

Report and slide generation call the model and cost money on a paid key. Nothing else does.

### 4. Install and configure

```bash
cd slide-generator
npm ci
[ -f .env.local ] || cp .env.example .env.local
```

Use the [environment variable table](../README.md#slide-generator) to fill in `.env.local`. Keep `FIREBASE_PRIVATE_KEY` in double quotes on one line with the literal `\n` sequences. Add `BLOB_READ_WRITE_TOKEN` from step 2 and the key and model from step 3. The default provider is `google`.

`.env.local` is ignored by git. Never commit it, and never paste its values into an issue, a PR or a chat.

### 5. Start the server

```bash
npm run dev
```

Open <http://localhost:3000/api/health>. It should show `{"ok":true,"firestore":true}`. If it shows an error, check the three Firebase values. This checks Firestore only.

To use Docker instead of a local Node.js, run `docker compose up` from the repository root. It uses the same `slide-generator/.env.local` and serves the app at <http://localhost:3000/>.

After you change `.env.local` or any file in `schemas/`, stop the server with Ctrl+C and start it again.

### 6. Add example Project States

A new database is empty. With the server running, submit three example States in the same order as the example chain. In a second terminal, from `slide-generator/`:

```bash
TOKEN=$(grep '^INGEST_TOKEN=' .env.local | cut -d= -f2- | tr -d '"')
P=http://localhost:3000/api/projects/demo-app
for n in 1001 1002 1003; do
  curl -s -X POST "$P/states" -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" --data-binary @schemas/examples/gh-run-$n.json; echo
done
```

Each line should show `"ok":true`. If the States were stored before, it shows `"duplicate":true`, which is also fine. Check them with:

```bash
curl -s "$P/states"; echo   # snapshot summaries, oldest first
curl -s "$P/state"; echo    # the latest State, with its Markdown content
```

Then open <http://localhost:3000/> and follow [Use the web page](#use-the-web-page).

## Use the web page

1. Click **Project & range**. Choose **Demo App** (ID `demo-app`) under **Available projects**, then click **Load project**. Refresh reloads the list.
2. Under **Report period**, drag the start to the left to include older States; the end is always the latest State. Hover a point to see its time and PR. **View state details** shows the selected States, and clicking one shows its full text.
3. Keep the default brief or enter your own. The web client rejects an empty string. Click **Generate Report**. The server reads every State in the range, asks the model for the report and saves it.
4. Write in **Edit** or **Split** and check the rendered report in **Preview**. **Download Markdown** saves `report.md`.
5. Click **Continue to presentation**. If you changed the report, it is saved now, and any slides made from the old text are deleted.
6. Click **Generate slides**. The model plans the deck, then writes it, and the preview shows it. **Open web preview** opens the slides in a new tab. **PowerPoint** downloads `slides.pptx`, and **Portable** downloads `slides.zip`, which you can extract and open offline via `presentation/index.html`. **Back to report** returns to the editor.

When a report is open, loading a project or generating a new report asks for confirmation before replacing it.

### Limits

- A project's history shows at most 200 States, the most recent ones.
- The [report input limits](API.md#post-apiprojectsprojectidreportgenerate) apply to the complete State JSON, including metadata. Choose a shorter range if the input is too large.
- The model's own limits still apply, so a very long range can fail even under these caps.

## How the slides are made

The app renders one [slide deck](schemas/README.md#slidejson) as web slides and editable PowerPoint shapes. Line breaks may differ between formats. See the [generation and rendering design](../docs/slide-generator.md#6-slide-generation) for details.

## Tests

Run `npm test` for offline unit tests. See [TESTING.md](TESTING.md) for coverage, linting, builds and manual checks. Read [API tests and cleanup](TESTING.md#api-tests-and-cleanup) before running `npm run test:api` against real storage.

### Other commands

| Command | What it does |
| --- | --- |
| `npm start` | Serves the production build from `npm run build` |
| `npm run schema` | Generates `schemas/slide.schema.json` from `lib/deck/schema.ts` |
| `npm run theme:tokens` | Measures Marp's uncover theme in Chromium for the PPTX renderer |
| `npm run visual:diff` | Compares the web slides with the PPTX, slide by slide |
| `npm run prompt:test` | Runs the prompt test suite against the model in `.env.local`; see [evaluation/prompt-tests](../evaluation/prompt-tests/README.md). It calls the paid model |
| `npm run fonts` | Copies the Noto Sans TC files to `public/fonts`; `npm run dev` and `npm run build` run it first |

## Deployment

The [deployment workflow](../.github/workflows/deploy-slide-generator.yaml) runs on pushes to `main` that change `slide-generator/**` or the workflow file itself. You can also select **Actions → Deploy Slide Generator → Run workflow**. The workflow deploys to production and calls `/api/health` only if `SLIDE_API_URL` is set.

Configure `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` as Actions secrets for this workflow. Follow the [production setup](../README.md#slide-generator) for the app settings and private Blob connection. The team selected [Tokyo](../DECISIONS.md#2026-12-02--vercel-functions-run-in-tokyo) in Vercel. Check the project settings for the active region.

## Where things are

| Path | Contents |
| --- | --- |
| `app/page.tsx` | The web page |
| `app/api-client.ts` | The page's calls to the API |
| `app/contexts/` | The project context shared by the components |
| `app/api/` | The API routes |
| `components/` | `ProjectDetails` (project, range and brief), `ReportEditor`, `Presentation`, `StateTimeline`, `SnapshotDetail` and the Markdown editor |
| `lib/ai/` | Calls to Gemini or Claude |
| `lib/reports/prompt.ts` | The report prompt |
| `lib/slides/` | The slide prompts, and the two-step slide generation with checks and retries |
| `lib/deck/` | The slide schema, layouts, arrangement, and the Marp, ZIP and PPTX renderers |
| `lib/store/` | The saved report and slides, and reading the States of a range |
| `schemas/` | The Project State and slide JSON Schemas, their [field guide](schemas/README.md) and examples |
| `scripts/` | Schema generation, theme measurement, the visual comparison and font copying |
| `tests/` | Unit tests, the API tests and their fixtures |
