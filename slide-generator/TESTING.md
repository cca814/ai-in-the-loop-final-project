# Testing

Run commands inside `slide-generator/`, after `npm ci`.
From the repository root, first run `cd slide-generator`.

## Automated checks

```sh
node --test tests/*.test.ts tests/*.test.mjs
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
```

The default suite currently runs 22 unit tests and skips the optional browser
suite. These include the PPTX deck tests from main. Unit tests use schema examples
and injected responses; they need no Firebase,
Blob or AI credentials. They cover project/State validation, inclusive ranges,
read concurrency, later-batch failures, cancellation, the shared range deadline
and UTF-8 input limits.

Run `next typegen` before TypeScript on a fresh checkout. `npm run build` also
checks the production build, but needs the server environment from
[README.md](README.md#run-it-locally).

## Optional browser regressions

Start `npm run dev` in another terminal. On Windows with Edge installed, run the
following in PowerShell from `slide-generator/`. Install the checked Playwright
Core version outside the repository; this leaves project dependencies unchanged.

```powershell
$timelineTools = Join-Path $env:TEMP 'report-timeline-tools'
npm.cmd install --prefix "$timelineTools" --no-save --package-lock=false playwright-core@1.65.2

$env:TIMELINE_TEST_URL = 'http://localhost:3000'
$env:TIMELINE_PLAYWRIGHT_PATH = Join-Path $timelineTools 'node_modules\playwright-core'
node --test tests/timeline-browser.test.ts
Remove-Item Env:TIMELINE_TEST_URL, Env:TIMELINE_PLAYWRIGHT_PATH
```

Use the server's printed port if it is not 3000. Other platforms need a separately
installed Chromium matching Playwright Core; this setup has not been verified.

Every API call is intercepted, including report generation. This checks manual
drafts, 200 distinct nodes, keyboard selection, ordered range payloads, State
details/retry, oversized input and latest-only fallback for truncated histories.

## Manual acceptance

Configure Firebase, Blob and one AI provider using [README.md](README.md), start
`npm run dev`, and open <http://localhost:3000/>.

1. Projects load automatically. **Refresh projects** preserves the draft.
2. Load a project. **Report period** defaults to its latest State. Drag the start left: the highlighted range includes both ends, with the right end fixed. Scroll long timelines; hover nodes for the time and PR title.
3. **Project details** lists exactly the selected States. Expand an older State to load its content. Reopening reuses it while the entry remains mounted; **Retry** recovers from a failed read without changing the draft or range.
4. Generate a report, edit it in edit/preview/split modes, and download Markdown. A range change preserves the draft and requires regeneration. A report entered into an empty editor must not report a range change.
5. In browser Network tools, check the generation request contains every selected State in order. If any read fails, no partial range is submitted and the draft remains intact.
6. With more than 200 States, the notice must explain that only the latest State is available. With input over 1,000,000 UTF-8 bytes, generation must stop and preserve the draft.
7. Selecting another project disables generation until it is loaded. A failed load preserves existing content; a successful load clears it after confirmation. Reload the project to include newly submitted States.

Storage API integration tests are separate: `npm run test:api` needs a running
server and valid Firebase/Blob/ingest settings. It creates and deletes test data;
see the [API test instructions](README.md#run-the-api-tests).

## Verification limits

Windows/Edge timeline regressions, unit tests, TypeScript, ESLint and the production
build have passed. Injected-response tests do not prove live AI/database correctness.
Live AI generation with a large State range and macOS/Safari remain unverified.
The input byte cap is not a model token budget. Mobile is outside the agreed scope.

The old Slidev tests and renderer have been removed. Legacy slide generation,
playback and export APIs return `501 not_implemented`. The separate
`GET /api/reports/render` API supports saved `slide.json` to PPTX; see [API.md](API.md#get-apireportsrender).
The report editor is not connected to this rendering API yet.
