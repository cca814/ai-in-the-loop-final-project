# Slide Generator

Requires Node.js 24.12+ for the shared dependencies. From the repository root:

```sh
cd slide-generator
npm ci
npm run dev
```

Windows: use `npm.cmd` if PowerShell blocks `npm.ps1`. Open **http://localhost:3000/reports** (or the printed port).

Keep the terminal running; Ctrl+C stops the server. The `/` homepage is still the original scaffold. No `.env.local`, Firebase credentials, LLM key or separate Slidev install is needed for this frontend check.

## Quick walkthrough

1. Open `/reports` and paste the following into **Edit Markdown**:

   ```markdown
   # Project Overview

   | Feature | Status |
   | --- | --- |
   | Report editor | Ready |

   - [x] Review the report
   - [ ] Connect the backend

   ## Speaker Notes

   Explain the current frontend and the planned backend integration.
   ```

2. Select **Preview**: expect a heading, table and two read-only task checkboxes. Raw HTML is not rendered.
3. Select **Split**: expect the source and preview together. Repeat the sample until both panes scroll; scrolling either pane should move the other by the same percentage. Preview height is capped at 560px, or 420px on mobile where the panes stack.
4. Switch back to **Edit**: the source must be unchanged. Click **Download Markdown**: `report.md` must contain that source.
5. Expect Project ID, Report brief, generation and export controls to be disabled. Slide source is empty and read-only until backend integration. Refreshing clears the report; accept the browser's leave-page confirmation if shown.

Public repo loading and repo reading are not exposed. After integration, the browser will remember up to 10 successful project IDs, and generated slides will be downloadable as `slides.md`.

## Frontend integration

`app/reports/workspace-types.ts` reuses the shared `ProjectState` type. A client-side adapter supplies `WorkspaceActions`: load all full States for a project, generate a report from the selected State/range and brief, generate slides, and deliver exports. The adapter owns validation, pagination and request timeouts. Ordinary callbacks cannot be passed from a server page.

Known failures reject with `WorkspaceActionError` and a defined code; the UI supplies its message. Other errors show a generic message, never the raw error text.

## Check

From `slide-generator`:

```sh
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js app/reports
```

Use the walkthrough above for manual checks. Project IDs accept 2–63 lowercase letters, digits or hyphens, beginning with a letter or digit: `ab` and `demo-app` pass; empty, `a`, `INVALID/ID`, `bad_id`, `-ab`, spaces and 64 characters fail.

Callback checks passed with a temporary fixture adapter. Repeat these checks after connecting an adapter, using two validated States A and B for the same project:

| Operation | Expected result |
| --- | --- |
| Generate from B, edit, select A | Preserve edits, warn about source, block slides; selecting B clears the warning. |
| Generate from inclusive range A–B | Receive both States in order; record that range as the report source. |
| Reject load/generation, or return empty output | Keep existing content; unknown error details stay hidden. |
| Edit a confirmed report | Clear confirmation and block export until reviewed and slides regenerated. |
| Generate slides, change the report or effects | Block export until regenerated; export the new source. |
| Submit twice while the first call is pending | Start only one operation. |

These are frontend acceptance cases, not a committed automated suite. No browser-testing dependency, fixture adapter or runner is included. Firebase, Gemini and Slidev integration remain unverified.

The existing `/api/projects` and `/api/health` endpoints retain their Firebase requirements; this PR does not change them. A full production build may still need the environment described in [API.md](API.md).

The Slide Generator stores the Project State snapshots that the Intent Supervisor submits after each merged PR, and the `report.md` and `slides.md` files that users save. The data is kept in Firestore and served by a Next.js API, described in [API.md](API.md).

- **Production:** <https://slide-generator-delta.vercel.app>
- **Health check:** <https://slide-generator-delta.vercel.app/api/health> returns `{"ok":true,"firestore":true}` when the server can reach Firestore.

## Run it locally

### Before you start

- Node.js 22 or later, with npm.
- The three Firebase values for `.env.local`. Ask Eddy for them in a private message. Never commit them, or paste them into an issue, a PR or a group chat.

Local development connects to **the same Firestore database as production**. Anything you write locally also appears on the deployed site, so use the example project `demo-app` for tests.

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
| `FIREBASE_PROJECT_ID` | From Eddy |
| `FIREBASE_CLIENT_EMAIL` | From Eddy |
| `FIREBASE_PRIVATE_KEY` | From Eddy. Keep the surrounding double quotes and the `\n` sequences on one line. |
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
curl -s -X POST "$P/reports" -d '{"name":"Test report","type":"report","content":"# Hello"}'; echo
curl -s "$P/reports"; echo
```

The first command returns the new report's `id`. Open it with `curl -s "$P/reports/<id>"`.

### Run the API tests

With the server running, in a second terminal:

```bash
cd slide-generator
npm run test:api
```

[`scripts/api-test.mjs`](scripts/api-test.mjs) runs 17 checks through the whole flow: submitting snapshots (including a resubmission, an out-of-order snapshot and invalid ones), listing and reading them, and saving, listing, overwriting and opening a report. Each run uses a new project, `api-test-<time>`, and deletes it from Firestore when it finishes. Expected result: `pass 17`, `fail 0`.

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
- The workflow uses the repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, and the variable `SLIDE_API_URL`. Only the repository owner can change them.

## Where things are

| Path | Contents |
| --- | --- |
| `app/api/` | The API routes |
| `lib/` | Firestore connection and request validation |
| `scripts/api-test.mjs` | The API tests |
| `schemas/` | The Project State JSON Schema, its field guide and example snapshots |
| `API.md` | Input and output of every endpoint |
