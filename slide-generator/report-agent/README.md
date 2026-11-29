# Report Agent

Current Project State snapshots -> Gemini JSON -> Markdown report.

- Reads the shared schema and free-form `content`; no legacy feature/risk arrays.
- Accepts one State or an inclusive selection of up to 100 States (200,000 input characters).
- Every report page has a title, bullets and Speaker Notes. Sources are optional and resolve to supplied PR links.
- One output correction is allowed. Formatting and citations are checked; factual accuracy still needs review.
- No repository reads, Mock storage or State writes in this path. Only Gemini is supported for now.

## Review order

1. [index.js](index.js): main flow, output validation and Markdown rendering.
2. [state.js](state.js) and [prompt.js](prompt.js): schema validation and writing rules.
3. [llm.js](llm.js): Gemini transport; [http.js](http.js): API validation/error mapping.
4. [operation.js](operation.js): time/call/input limits; [cli.js](cli.js): standalone entry.

Output correction and HTTP retry are separate: one correction is allowed; each Gemini call retries at most twice for HTTP 500/502/503/504. HTTP 429, network failures and timeouts are not retried.

## Run

Node.js 24.12+. Install shared dependencies from `slide-generator` with `npm ci`.
Set these locally in `slide-generator/.env.local` (Git-ignored):

```dotenv
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-local-key
GEMINI_MODEL=your-available-model-id
```

From `slide-generator/report-agent`:

```sh
node --env-file=../.env.local cli.js ../schemas/examples/gh-run-1003.json report.md
```

The CLI also accepts a JSON array of States. It checks the output location before calling Gemini and refuses to overwrite an existing file.
Next.js loads `.env.local` automatically. Never share keys or commit this file.

## API and tests

`POST /api/reports/generate`: `{ states: ProjectState[], brief: string }` -> `{ report: string }`.
Request size, operation time and retry counts are bounded. Errors contain fixed codes, not provider responses.

From `slide-generator`:

```sh
node --test tests/report-agent.test.mjs tests/gemini.test.mjs
```

Tests use the official schema examples and injected Gemini responses; no API key, network or Firestore write is needed.
Source: [Gemini generateContent API](https://ai.google.dev/api/generate-content).
