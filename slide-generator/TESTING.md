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

- **API client** (`tests/api-client.test.ts`, 20 tests): project and State validation, error codes sent by the server, a truncated history that keeps the newest States, inclusive ranges, read concurrency, failures in a later batch, cancellation, the shared read deadline and the UTF-8 input limit.
- **Slides** (`tests/deck.test.ts`, 19 tests):
  - the schema accepts the example and rejects broken decks;
  - `schemas/slide.schema.json` matches `lib/deck/schema.ts`;
  - every layout has a schema and an arrangement;
  - every example slide fits its page, and long text is set smaller or reported;
  - slide text cannot add markup or scripts to the web slides;
  - the PPTX keeps escaped text, links and the theme font and colors;
  - the ZIP holds `index.html` and every font it names, and a Chinese deck stays under Vercel's response limit;
  - the layout variety rules and the deck checks.
- **Slide generation** (`tests/slides.test.ts`, 11 tests): the outline and deck steps, sending problems back for retries, rejecting decks that still have hard problems, and keeping decks with only variety problems.

Expected result: `fail 0`. The browser suite (`tests/timeline-browser.test.ts`) is skipped unless `TIMELINE_TEST_URL` is set; see below.

`npm run test:api` (`tests/api-test.ts`, 19 tests) checks the local or deployed API end to end: submitting States (including a missing token, a resubmission, an out-of-date base and invalid ones), listing and reading them, saving and replacing the project's report, checking report generation's input before any model call, and exporting slides as PPTX, ZIP and web slides. It does not call the model: it writes `slide.json` to Firestore and Blob directly. It needs a running server and the values in `.env.local`; without the Firebase and Blob values, the two slide tests are skipped. It creates a project `api-test-<time>` and deletes it at the end; see the [API test instructions](README.md#tests).

## Optional browser regressions

`tests/timeline-browser.test.ts` drives the page in a browser, with every API call intercepted, including report generation. It checks range selection over 200 States with the keyboard, State details, a truncated history whose 200 States can all start the range, generating, editing and saving a report and turning it into slides, loading a saved project, and a failed generation.

To run it, start `npm run dev`, then on Windows with Edge, in PowerShell from `slide-generator/`:

```powershell
$timelineTools = Join-Path $env:TEMP 'report-timeline-tools'
npm.cmd install --prefix "$timelineTools" --no-save --package-lock=false playwright-core@1.65.2

$env:TIMELINE_TEST_URL = 'http://localhost:3000'
$env:TIMELINE_PLAYWRIGHT_PATH = Join-Path $timelineTools 'node_modules\playwright-core'
node --test tests/timeline-browser.test.ts
Remove-Item Env:TIMELINE_TEST_URL, Env:TIMELINE_PLAYWRIGHT_PATH
```

Use the server's printed port if it is not 3000. On macOS with Google Chrome, install
Playwright Core the same way and set `TIMELINE_BROWSER_CHANNEL=chrome`. Other platforms
need a separately installed Chromium that matches Playwright Core.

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

Set up the server as in [README.md](README.md#run-it-locally), add the example States, and open <http://localhost:3000/>. Steps 3 and 6 call the model.

1. Open **Project & range**. The project list loads by itself; the refresh button reloads it.
2. Choose `demo-app` and click **Load project**. **Report period** starts at the latest State. Drag the start left: the range includes both ends, and the end stays at the latest State. Hover a point to see its time and PR. **View state details** lists exactly the selected States, and clicking one shows its text.
3. Click **Generate Report**. The report appears in the editor. Reload the page and load the project again: the same report is shown, because it was saved on the server.
4. Switch between **Edit**, **Preview** and **Split**, and click **Download Markdown**.
5. Change the text and click **Continue to presentation**. Back in the editor after a reload, the change is still there.
6. Click **Generate slides**. The preview shows the deck. **Open web preview** opens it in a new tab, and **PowerPoint** and **Portable** download `slides.pptx` and `slides.zip`. Open both: they show the same slides, and the ZIP opens offline.
7. Go **Back to report**, change the text and continue again: the old slides are gone until you generate new ones.
8. Load the project again, or click **Generate Report** again: both ask for confirmation before replacing the report.

## Verification limits

- Unit tests use injected model answers, so they do not prove that a live model gives good reports or slides. That needs runs with a real model.
- The browser suite answers every API call itself, so it checks the page, not the server or the model behind it. It is optional and does not run in `npm test`.
- `npm run test:api` changes real data. Run it against your own Firebase project and Blob store, or use the team's only with care.
- Very long State ranges with a live model, Safari and mobile have not been checked.
