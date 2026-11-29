# Testing

Run from `slide-generator` after `npm ci` and the
[local rendering setup](slide-export/README.md#local-setup).

## Automated checks

```sh
node --test tests/*.test.mjs
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js app/reports report-agent slide-export tests
```

The default suite runs 52 tests in `tests/` and skips one optional HTTP integration test, with official State examples under
`tests/fixtures/`. Provider, HTTP and rendering responses are injected for tests;
no paid LLM or live Firebase calls are made. No Mock runtime API is needed.

Run `next typegen` before TypeScript on a fresh checkout; it creates route types such as `LayoutProps` without starting the server.

Coverage: current State schema/ranges, bounded Gemini retries, source validation,
project listing, current-State reads/errors, local playback/expiry,
export cleanup, binary downloads and portable ZIP structure.

With `npm run dev` or a local `npm run build` followed by `npm start` running, check the real Next.js render routes without Gemini/Firebase (PowerShell):

```powershell
$env:REPORT_TEST_BASE_URL = 'http://localhost:3000'
node --test tests/render.test.mjs
Remove-Item Env:REPORT_TEST_BASE_URL
```

This builds a one-page web presentation, PPTX and portable ZIP through HTTP,
checks playback and archive contents, rejects untransformed browser imports,
and catches Next.js bundling errors.

## Manual acceptance

1. Configure server Firebase/Gemini settings using [README.md](README.md) and [API.md](API.md). Never share the environment file.
2. Start `npm run dev`; open http://localhost:3000/reports.
3. Confirm projects load automatically, then select one and click **Load project**. **Refresh projects** must preserve the draft. **Project details** shows the current State; there are no manual ID, history/range or save/open controls.
4. Generate a report and edit in edit/preview/split modes. Download Markdown and check it contains the edits.
5. Confirm the report and generate slides. Expand **Slidev source** and verify it is read-only.
6. Change the report or effects; export must remain disabled until the source is regenerated and the report is reviewed.
7. Open the web presentation, download PPTX, and unzip the portable folder. Check layout and speaker notes. Run `node serve.mjs` in the portable `presentation` folder.
8. Test a failed project load or report generation; existing content must remain intact.
9. Select a different project without loading it: generation/export must be disabled and the draft retained. A failed load must retain the draft; a successful load clears it and uses the new project's current State.
10. Duplicate project names must include their IDs in the selector. At narrower desktop widths, the project header and expanded details must stay inside the card.

Do not treat injected-response tests as proof of live Firebase/Gemini connectivity.
Vercel rendering is outside this phase. Fresh macOS installation and live Gemini end-to-end
acceptance still require a separate run.

## Current verification

Windows: both packages installed from their lockfiles in a fresh directory using Node.js 24.12, without copying environment files or existing packages. The default tests, route type generation, TypeScript and scoped ESLint pass.

The optional HTTP render suite passes all 11 tests against local Next.js, including real web/PPTX/ZIP generation in local `next start` production mode. Browser checks cover editing, project switching, failed-load preservation, read-only slides, downloads and export confirmation. Web and extracted portable presentations show visible content and navigation.

Read-only checks reached the existing project list and current-State APIs. Live Gemini end-to-end acceptance and fresh macOS playback remain unverified.
