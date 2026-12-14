# CLAUDE.md

Instructions for AI coding tools working in this repository. People should start with [README.md](README.md). The team's rules for using AI are in [ai_usage_guidelines.md](ai_usage_guidelines.md); this file applies them.

## The project

Bridging Code and Intent has two parts:

- **Intent Supervisor**: GitHub Actions in `.github/workflows/` that run the Python scripts in `scripts/`, configured by `.github/intent-supervisor.json`. See [docs/intent-supervisor.md](docs/intent-supervisor.md).
- **Slide Generator**: a Next.js app in `slide-generator/`, with Firestore, Vercel Blob and Gemini or Claude. See [slide-generator/README.md](slide-generator/README.md) and [API.md](slide-generator/API.md).

The two parts share one contract: the Project State JSON in [`slide-generator/schemas/`](slide-generator/schemas/README.md). A change to it affects both parts.

## Commands

| What | Where | Command |
| --- | --- | --- |
| Python tests | repository root | `python3 -m unittest discover -s tests` |
| Install | `slide-generator/` | `npm ci` |
| Unit tests | `slide-generator/` | `npm test` |
| Types | `slide-generator/` | `node node_modules/next/dist/bin/next typegen && node node_modules/typescript/bin/tsc --noEmit --incremental false` |
| Lint | `slide-generator/` | `npm run lint` |
| Slide JSON Schema | `slide-generator/` | `npm run schema` after changing `lib/deck/schema.ts` |

Run the tests for the part you changed before saying a change is done, and report the result. There is no `package.json` at the repository root.

Read [slide-generator/AGENTS.md](slide-generator/AGENTS.md) before writing Next.js code: this Next.js version differs from older ones.

## Rules

- **Never read, print, copy or commit secrets.** That includes `slide-generator/.env.local`, any Firebase service account JSON file and any API key. To check which variables are set, list their names only.
- **Do not call paid models or change shared data without asking.** Report and slide generation call the model. `npm run test:api` and `npm run dev` with the team's values write to the production Firestore and Blob store; use your own project or the example project `demo-app`.
- **Never push, merge, or approve a pull request.** People do this.
- **Review the latest commit.** Before checking a pull request, fetch it and name the commit you checked.
- **Check every finding in the code.** Trace a claim about behavior to the line that causes it, or reproduce it, before reporting it. An error message or comment is not evidence.
- **Update the docs in the same change.** When behavior, setup or an endpoint changes, update the README, `API.md`, `TESTING.md` or the guide that describes it.
- **Record decisions.** An architecture or dependency change gets an entry in [DECISIONS.md](DECISIONS.md) with what, outcome, who and why, including what was rejected.
- **A prompt or model change needs before-and-after results** from the prompt test suite, in the pull request.

## Writing style

- Code, comments, docs, commit messages and pull requests are in English.
- Commit messages: a summary line of at most 50 characters in the imperative mood ("Add", not "Added"), a blank line, then a body wrapped at 72 characters that says why.
- Pull requests use [the template](.github/PULL_REQUEST_TEMPLATE.md), including the **AI assistance** section.
