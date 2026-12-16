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

`npm test` runs every `tests/*.test.ts` and skips the optional browser suite by default. Unit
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

## API tests and cleanup

[`tests/api-test.ts`](tests/api-test.ts) covers snapshot ingestion and retrieval, report validation and replacement, and slide exports. It seeds slides directly and makes no model calls. **It writes real data** under a new `api-test-<time>` project each run. Prefer a dedicated test environment.

1. Start the [local server](README.md#run-it-locally) or choose a deployment you can test.
2. Check that `.env.local` targets the same environment as the server. HTTP requests use the server's `INGEST_TOKEN`. Slide setup and cleanup use the test runner's Firebase credentials and `BLOB_READ_WRITE_TOKEN` directly. Changing `BASE_URL` alone does not redirect those operations.
3. Run `npm run test:api` for localhost or `BASE_URL=https://your-app.vercel.app npm run test:api` for a deployment. Check for failures, skipped tests and cleanup warnings.

The two tests that seed slides skip when the Firebase private key or Blob token is absent. The teardown hook attempts each cleanup with the credentials available to the runner.

| Required access | What to remove manually if cleanup fails or is skipped |
| --- | --- |
| Blob read-write token for the server's store | Files under `states/api-test-<time>/` and `reports/api-test-<time>/` |
| Firebase Admin credentials for the server's database | The `projects/api-test-<time>` document and its subcollections |

Use the exact project ID from that run. If credentials are invalid, point to another environment, or the process stops early, check both stores on the target server for leftover data.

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

## Prompt tests

`npm run prompt:test` sends the report and slide prompts a fixed set of typical, edge and adversarial inputs, with the model in `.env.local`, and checks what it can automatically. It calls the paid model, about 15 times. The cases, the pass criteria and the results are in [evaluation/prompt-tests](../evaluation/prompt-tests/README.md).

## Manual acceptance

Follow the [web page walkthrough](README.md#use-the-web-page) with the example States. Generating a report or slides calls the model. Verify these outcomes as you go.

- [ ] Refresh picks up newly added projects. Loading starts the range at the newest State.
- [ ] The end stays fixed. Hover shows the time and PR, and details match the selected range including both endpoints.
- [ ] Reloading and loading the project restores the generated report.
- [ ] Edit, Preview and Split show the same content. The Markdown download contains the edits.
- [ ] Continuing to the presentation saves edits that survive a reload.
- [ ] The embedded preview, new tab, PowerPoint file and offline ZIP show the same deck.
- [ ] Continuing after another edit clears the old slides.
- [ ] With a report open, loading a project or regenerating prompts for confirmation.

## Verification limits

- Unit tests use injected model answers, so they do not prove that a live model gives good reports or slides. That needs runs with a real model.
- The browser suite answers every API call itself, so it checks the page, not the server or the model behind it. It runs under `npm test` when `TIMELINE_TEST_URL` is set.
- Very long State ranges with a live model, Safari and mobile have not been checked.
