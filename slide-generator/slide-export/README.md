# Slide export

Confirmed report -> read-only Slidev source -> local web / PPTX / portable ZIP.

## Local setup

From `slide-generator`, install the separate rendering package once:

```sh
npm ci --prefix slide-export
npm run dev
```

Open http://localhost:3000/reports. PPTX export requires the Chromium installed by
`playwright-chromium`; if installation skipped browser downloads, run:

```sh
cd slide-export
npx playwright install chromium
```

An existing browser can also be selected with the server-side
`BROWSER_EXECUTABLE_PATH` environment variable. No change to the shared Next.js
configuration or root package dependencies is required for this local setup.

For standalone conversion, run from `slide-generator`:

```sh
node slide-export/cli.js report.md slides.md --transition fade
node --env-file=.env.local slide-export/cli.js report.md slides.md --ai
```

The CLI checks the output location and report format before calling Gemini.
It refuses to overwrite an existing output file.

## Outputs

| Output | Behavior |
| --- | --- |
| Web | Local Slidev playback with transitions; link expires after two hours and needs the Next.js server |
| PPTX | Slide images; text is not editable and browser animations are not preserved |
| Portable ZIP | Unzip; run `node serve.mjs` inside `presentation` on macOS/Linux, or `start.cmd` on Windows |

Web presentations use the original local location:
`slide-export/node_modules/.report-presentations/<id>/`.
Expired folders are cleaned when another web presentation is built.
No shared cloud file storage is used. Both `npm run dev` and `npm run build` followed
by `npm start` are supported locally. Rendering and playback return 403 on Vercel
(`VERCEL=1`); Vercel deployment is outside this phase.

## API

| POST route | Input | Result |
| --- | --- | --- |
| `/api/reports/slides` | `{report, automaticEffects}` | `{slides}` |
| `/api/reports/web` | `{slides}` | `{url, expiresAt}` |
| `/api/reports/export` | `{slides}` | PPTX |
| `/api/reports/portable` | `{slides}` | ZIP |

Each report page requires a title and Speaker Notes. Sources are optional.
Automatic effects choose validated settings without rewriting confirmed text.
Generation and rendering use the same source validator. Unsupported input is rejected before requesting automatic effects; arbitrary HTML/Vue, images, imports and custom themes are not supported.

Rendering uses isolated temporary jobs, one active job per process, and an
environment allowlist that excludes API keys. Temporary jobs are removed after
success or failure. Jobs live under `slide-export/node_modules/.report-jobs/`
so Windows builds stay on the same drive as the packages. Export files are limited to 50 MB.

## Checks

From `slide-generator`:

```sh
node --test tests/conversion.test.mjs tests/presentation-plan.test.mjs tests/render.test.mjs tests/render-slots.test.mjs tests/slides.test.mjs
```

Tests inject provider/subprocess responses; they do not need paid model calls.
Inspect exported fonts and layout manually.

[Official Slidev skill](https://github.com/slidevjs/slidev/blob/main/skills/slidev/SKILL.md) ·
[Slidev export](https://sli.dev/guide/exporting)
