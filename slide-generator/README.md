# Slide Generator

The Slide Generator stores the Project States that the [Intent Supervisor](../docs/intent-supervisor.md) submits after each merged PR. In its web page, a user picks a range of States, generates a progress report with AI, edits it, and turns it into slides to view in the browser or download as offline web slides or a PowerPoint file. Each project keeps one saved report and the slides made from it.

It is a Next.js app. Markdown and JSON files are kept in Vercel Blob, and everything else in Firestore. The API is described in [API.md](API.md).

- **Production:** <https://slide-generator-delta.vercel.app/>
- **Health check:** <https://slide-generator-delta.vercel.app/api/health> returns `{"ok":true,"firestore":true}` when the server can reach Firestore.

## Run it locally

Run every npm command inside `slide-generator/`; the repository root has no `package.json`.

### What you need

- **Node.js 24** with npm. The deploy workflow builds with Node.js 22, which also works.
- **A Firebase project** with Firestore, for the records (step 1). The free Spark plan is enough.
- **A Vercel Blob store** with private access, for the files (step 2). The free Hobby plan is enough.
- **An API key** for Gemini or Claude, to generate reports and slides (step 3).

Steps 1 and 2 give you your own empty database and store, so nothing you do touches the team's production data. Team members can instead use the production values from the repository owner; anything written with them appears on the deployed site, so use the example project `demo-app` for tests.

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
cp .env.example .env.local
```

Use the [environment variable table](../README.md#slide-generator) to fill in `.env.local`. Keep `FIREBASE_PRIVATE_KEY` in double quotes on one line with the literal `\n` sequences. Add `BLOB_READ_WRITE_TOKEN` from step 2 and the key and model from step 3. The default provider is `google`.

`.env.local` is ignored by git. Never commit it, and never paste its values into an issue, a PR or a chat.

### 5. Start the server

```bash
npm run dev
```

Open <http://localhost:3000/api/health>. It should show `{"ok":true,"firestore":true}`. If it shows an error, check the three Firebase values. This checks Firestore only.

To use Docker instead of a local Node.js, run `docker compose up` from the repository root. It uses the same `slide-generator/.env.local` and serves the app at <http://localhost:3000/>.

`npm run dev` adds a block of instructions for AI coding tools to `slide-generator/AGENTS.md`. Do not commit it; undo it with `git checkout -- slide-generator/AGENTS.md`.

After you change `.env.local` or any file in `schemas/`, stop the server with Ctrl+C and start it again.

### 6. Add example Project States

A new database is empty. With the server running, submit three example States as the Intent Supervisor does after each merged PR. In a second terminal, from `slide-generator/`:

```bash
TOKEN=$(grep '^INGEST_TOKEN=' .env.local | cut -d= -f2- | tr -d '"')
P=http://localhost:3000/api/projects/demo-app
for n in 1001 1002 1003; do
  curl -s -X POST "$P/states" -H "Authorization: Bearer $TOKEN" --data-binary @schemas/examples/gh-run-$n.json; echo
done
```

Each line should show `"ok":true`. If the States were stored before, it shows `"duplicate":true`, which is also fine. Check them with:

```bash
curl -s "$P/states"; echo   # one line per merged PR, oldest first
curl -s "$P/state"; echo    # the latest State, with its Markdown content
```

Then open <http://localhost:3000/> and follow [Use the web page](#use-the-web-page).

## Use the web page

1. Click **Project & range** to open the settings. Choose `demo-app` under **Available projects**, then click **Load project**. The refresh button next to the list loads newly added projects.
2. Under **Report period**, drag the start to the left to include older States; the end is always the latest State. Hover a point to see its time and PR. **View state details** shows the selected States, and clicking one shows its full text.
3. Edit the brief if you want, for example to name the audience or the length, then click **Generate Report**. The server reads every State in the range, asks the model for the report and saves it.
4. Edit the report in **Edit**, **Preview** or **Split** view. **Download Markdown** saves `report.md`.
5. Click **Continue to presentation**. If you changed the report, it is saved now, and any slides made from the old text are deleted.
6. Click **Generate slides**. The model plans the deck, then writes it, and the preview shows it. **Open web preview** opens the slides in a new tab. **PowerPoint** downloads `slides.pptx`, and **Portable** downloads `slides.zip`, which opens offline in a browser. **Back to report** returns to the editor.

Loading a project again, or generating a new report over an existing one, asks for confirmation first, because it replaces the current report.

### Limits

- A project's history shows at most 200 States, the most recent ones.
- A report can use at most 200 States and 1,000,000 bytes of State text. Choose a shorter range if generation fails.
- The model's own limits still apply, so a very long range can fail even under these caps.

## How the slides are made

The app renders one [slide deck](schemas/README.md#slidejson) as web slides and editable PowerPoint shapes. Line breaks may differ between formats. See the [generation and rendering design](../docs/slide-generator.md#6-slide-generation) for details.

## Tests

Run `npm test` for offline unit tests. See [TESTING.md](TESTING.md) for coverage, linting, builds and manual checks. Read [API tests and cleanup](TESTING.md#automated-checks) before running `npm run test:api` against real storage.

### Other commands

| Command | What it does |
| --- | --- |
| `npm start` | Serves the production build from `npm run build` |
| `npm run schema` | Generates `schemas/slide.schema.json` from `lib/deck/schema.ts` |
| `npm run theme:tokens` | Measures Marp's uncover theme in Chromium for the PPTX renderer |
| `npm run visual:diff` | Compares the web slides with the PPTX, slide by slide |
| `npm run fonts` | Copies the Noto Sans TC files to `public/fonts`; `npm run dev` and `npm run build` run it first |

## Deployment

Every push to `main` that changes `slide-generator/` is deployed to Vercel production by [`.github/workflows/deploy-slide-generator.yaml`](../.github/workflows/deploy-slide-generator.yaml), which then calls `/api/health`. To deploy without a new commit, open **Actions → Deploy Slide Generator → Run workflow**.

- The Firebase values, `INGEST_TOKEN` and the AI settings for production are stored in the Vercel project settings.
- The Blob store is connected to the Vercel project, which sets `BLOB_STORE_ID`. Deployed functions reach it with Vercel's OIDC token, so production does not need `BLOB_READ_WRITE_TOKEN`.
- The functions run in Tokyo (`hnd1`), where the Gemini, Claude and OpenAI APIs are available.
- The workflow uses the repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, and the variable `SLIDE_API_URL`. Only the repository owner can change them.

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
