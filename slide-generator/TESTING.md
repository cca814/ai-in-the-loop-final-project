# Testing

Run commands inside `slide-generator/`, after `npm ci`.
From the repository root, first run `cd slide-generator`.

## Automated checks

```sh
npm test
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
```

`npm test` runs every `tests/*.test.ts` and skips the optional browser suite. Unit
tests use schema examples and injected responses; they need no Firebase, Blob or AI
credentials, and no paid model is called. Run `next typegen` before TypeScript on a
fresh checkout. `npm run build` also checks the production build, but needs the
server environment from [README.md](README.md#run-it-locally).

Coverage:

- **Project API client and State ranges:** project/State validation, inclusive ranges, read concurrency, later-batch failures, cancellation, the shared range deadline and UTF-8 input limits.
- **Slides** (`tests/deck.test.ts`):
  - the schema accepts the example and rejects broken decks;
  - `schemas/slide.schema.json` matches `lib/deck/schema.ts`;
  - every layout has a schema and an arrangement;
  - every example slide fits its page, and long text is set smaller or reported;
  - slide text cannot add markup or scripts to the web slides;
  - the PPTX keeps escaped text, links and the theme font and colors;
  - the ZIP holds `index.html` and every font it names;
  - the layout variety rules and the deck checks.
- **Slide generation** (`tests/slides.test.ts`): the outline and deck steps, sending problems back for retries, rejecting decks that still have hard problems, and keeping decks with only variety problems.

`npm run test:api` checks the deployed or local API end to end, including saving and replacing a project's report, checking report generation's input, and exporting its slides as PPTX, ZIP and web slides; see [the API tests](tests/api-test.ts). It does not call the model: it writes `slide.json` to Firestore and Blob directly, so it needs a running server and the Firebase and Blob values as well as `INGEST_TOKEN`. It creates and deletes test data; see the [API test instructions](README.md#run-the-api-tests).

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

## Comparing the two slide formats

The web slides and the PPTX should look the same. To compare them:

```sh
npx playwright install chromium   # once
npm run visual:diff               # or: npm run visual:diff -- my-deck.json out-folder --max 0.05
```

The script draws each slide of [`schemas/examples/slide.json`](schemas/examples/slide.json) twice:

- the web slides, with Chromium;
- the PPTX, with LibreOffice (`soffice`) and `pdftoppm`.

For each slide it writes the web image, the PPTX image and their difference side by side to `.visual-diff/`, and prints the share of pixels that differ. It needs Noto Sans TC or Noto Sans CJK TC installed for LibreOffice (on Ubuntu: `fonts-noto-cjk`).

Expect a few percent per slide. Most of it is a shift of a pixel or two, plus LibreOffice's extra space between Chinese and Latin text, which PowerPoint does not add. Open the PPTX in PowerPoint as well after changes to `lib/deck/`.

After changing [`lib/deck/theme.ts`](lib/deck/theme.ts) or upgrading `@marp-team/marp-core`, run `npm run theme:tokens` to measure the theme again for the PPTX.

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

The slide API is not yet connected to the editor, so its presentation controls are
not part of this checklist. Check the slide endpoints with `npm run test:api` and the
requests in [API.md](API.md#report-and-slides).

## Verification limits

Windows/Edge timeline regressions, unit tests, TypeScript, ESLint and the production
build have passed. Injected-response tests do not prove live AI/database correctness.
Live AI generation with a large State range and macOS/Safari remain unverified.
The input byte cap is not a model token budget. Mobile is outside the agreed scope.

The old Slidev tests and renderer have been removed, and so have the legacy
`/api/reports/*` endpoints. Until the editor is switched to the report and slide
API, its generate, slide and export controls fail.
