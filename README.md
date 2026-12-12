# Bridging Code and Intent

An AI collaboration layer for software teams. It detects significant changes and design drift across pull requests, issues, and commits, then turns them into the right updates for the right people: technical context for engineers, progress and risk reports for managers.

## Components

| Component | What it does | Guide |
| --- | --- | --- |
| Intent Supervisor | GitHub Actions that analyse each pull request and submit the project's state after it is merged | [docs/intent-supervisor.md](docs/intent-supervisor.md) |
| Slide Generator | Stores Project State snapshots, and turns them into reports and slides that users can edit | [slide-generator/README.md](slide-generator/README.md) |

## Quick start

### Intent Supervisor

To run Intent Supervisor in your GitHub repository, install the workflows and scripts, configure an AI provider and review routing, and connect the Slide Generator for Project State updates after PRs are merged.

1. Copy these workflow files into `.github/workflows/`:

   - `significant-change-checklist-generator.yaml`
   - `significant-change-detector.yaml`
   - `impact-router.yaml`
   - `project-state-uploader.yaml`

2. Copy these Python scripts into `scripts/`:

   - `checklist_generator.py`
   - `significant_change_detector.py`
   - `impact_router.py`
   - `project_state_uploader.py`
   - `ai_config.py` (shared model configuration)

3. Copy `.github/intent-supervisor.json` into your repository. Update `default_owners`, `path_owners`, and `dimension_owners` with your team's GitHub usernames and repository paths. By default, Level 4 changes request owner reviews, and Level 5 changes require an owner to approve the current PR revision before the impact check passes.

4. Under **Settings → Secrets and variables → Actions**, configure:

   | Type | Name | Value |
   | --- | --- | --- |
   | Secret | `GOOGLE_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` | Provide the API key matching `ai.provider` in `.github/intent-supervisor.json` (`google`, `anthropic`, or `openai`). Python reads the provider and `ai.models` directly; workflows do not select a provider. |
   | Variable | `SLIDE_API_URL` | The deployed Slide Generator's base URL, such as `https://slide-generator-delta.vercel.app`. |
   | Secret | `INGEST_TOKEN` | The same ingest token configured on the target Slide Generator deployment. |

5. In `project-state-uploader.yaml`, replace `PROJECT_ID` (`ai-in-the-loop-final`) and `PROJECT_NAME` (`Bridging Code and Intent`) with your project's values. Update `concurrency.group` to `project-state-<your-project-id>` as well. The workflows use `main` as the baseline and target branch; update their branch references if your repository uses another name.

6. Commit these files to `main`, then open a PR targeting `main` from a branch within the same repository. Intent Supervisor generates or restores a checklist, posts an AI assessment on the PR, and requests owner reviews when the configured thresholds are met. Add `intent-supervisor/impact` as a required status check in branch protection for `main` to enforce the merge gate.

7. Merge the PR to trigger the Project State Uploader. It uses AI to update the project snapshot and submits it to the Slide Generator through `POST /api/projects/{projectId}/states`. Check the **Project State Uploader** run in Actions for the result and snapshot artifact.

PR analysis, impact routing, and Project State uploads run only for PR branches within the same repository; fork PRs are skipped. For review routing details, see the [Intent Supervisor guide](docs/intent-supervisor.md). For the upload contract, see the [Slide Generator API](slide-generator/API.md).

### Slide Generator

Production: <https://ai-in-the-loop-final.aronchiang.com/reports>

To run it locally, you need Node.js 24.12 or later and the Firebase/Blob settings in the [setup guide](slide-generator/README.md#run-it-locally). Run npm inside `slide-generator/`; the repository root has no `package.json`.

```bash
cd slide-generator
npm ci
cp .env.example .env.local   # first setup only; keep an existing .env.local
npm run dev
```

Then open <http://localhost:3000/api/health>. To check the whole flow, run `npm run test:api` in a second terminal, or follow [Try the main flow](slide-generator/README.md#try-the-main-flow).

## Documentation

- [Slide Generator API](slide-generator/API.md)
- [Project State schema](slide-generator/schemas/README.md)
- Design: [Slide Generator](docs/slide-generator.md), [Intent Supervisor](docs/intent-supervisor.md)
- [Decisions log](DECISIONS.md)
- [AI usage guidelines](ai_usage_guidelines.md)

## Report workflow

See [setup, usage and checks](slide-generator/README.md#report-workflow) to select a State range, generate and edit a report, and download Markdown. Slides (web slides, an offline ZIP or PowerPoint) can be made from a saved report through the API; the editor is not yet connected to it.
