# Bridging Code and Intent

Bridging Code and Intent helps engineers review pull requests against project decisions and helps managers turn merged work into progress reports. The workflows assess same-repository PRs targeting `main`. They do not monitor standalone issues or individual commits as separate review events.

## Components

| Component         | What it does                                                                                    | Guide                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Intent Supervisor | Scores PRs, routes reviews and uploads a Project State after an eligible merge | [docs/intent-supervisor.md](docs/intent-supervisor.md) |
| Slide Generator | Stores Project States, generates editable reports and exports slides | [slide-generator/README.md](slide-generator/README.md) |

## Quick start

Clone this project to get the Slide Generator, workflows and scripts.

```bash
git clone https://github.com/cca814/ai-in-the-loop-final-project.git
cd ai-in-the-loop-final-project
```

Deploy the Slide Generator to Vercel first. Intent Supervisor needs its production URL and `INGEST_TOKEN` for snapshot uploads. If you already have both, skip to [Intent Supervisor](#intent-supervisor).

> [!WARNING]
> Only snapshot submission requires `INGEST_TOKEN`. Anyone who can reach the [other endpoints](slide-generator/API.md#endpoints) can read project data, replace reports and start potentially billable model calls. Restrict access to trusted users before connecting private data or paid keys.

### Slide Generator

1. Get your [Firebase credentials](https://firebase.google.com/docs/admin/setup).
   1. Open your project in the [Firebase console](https://console.firebase.google.com/). If needed, [create the default database](https://firebase.google.com/docs/firestore/quickstart) under **Firestore Database → Create database**.
   2. Go to **Project settings → Service accounts → Firebase Admin SDK**.
   3. Click **Generate new private key → Generate key**. Save the downloaded JSON file outside your repository.

2. Generate an `INGEST_TOKEN` and save it securely. You'll use the same value in Vercel and GitHub Actions.

   ```bash
   openssl rand -hex 32
   ```

3. Go to [Vercel → New Project](https://vercel.com/new) and import this GitHub repository or your fork. Set the [Root Directory](https://vercel.com/docs/deployments/configure-a-build#root-directory) to `slide-generator` and select **Next.js** as the framework.

4. Before clicking **Deploy**, expand **Environment Variables** and add these values for **Production**.

   | Variable                                  | Value                                                                                                 |
   | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
   | `FIREBASE_PROJECT_ID`                     | `project_id` from the Firebase JSON file.                                                             |
   | `FIREBASE_CLIENT_EMAIL`                   | `client_email` from the same file.                                                                    |
   | `FIREBASE_PRIVATE_KEY`                    | The full `private_key` value, including the BEGIN and END lines, without the surrounding JSON quotes. |
   | `INGEST_TOKEN`                            | The token you generated in step 2.                                                                    |
   | `LLM_PROVIDER`                            | `google` or `anthropic`.                                                                              |
   | `GOOGLE_API_KEY` and `GOOGLE_MODEL`       | Your Google API key and model ID if you selected `google`.                                            |
   | `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` | Your Anthropic API key and model ID if you selected `anthropic`.                                      |

5. Click **Deploy**, then connect a [private Vercel Blob store](https://vercel.com/docs/vercel-blob/using-blob-sdk).
   1. In the Vercel project, go to **Storage → Create Storage → Blob**, choose **Private** and click **Create**. If you already have a private store, open its **Projects** tab and select **Connect to Project**.
   2. Make sure the store is connected to **Production**. Vercel supplies the credentials through [OIDC](https://vercel.com/docs/vercel-blob/security).
   3. Go to **Deployments**, open the **⋯** menu for the production deployment and select [**Redeploy**](https://vercel.com/docs/deployments/managing-deployments) to apply the new connection.

6. Copy the production URL from your Vercel project. Append `/api/health` and open it in your browser. You should see `{"ok":true,"firestore":true}` if the app can reach Firestore.

> [!NOTE]
> If the health check URL is `https://your-app.vercel.app/api/health`, use `https://your-app.vercel.app` as `SLIDE_API_URL` in GitHub Actions.

### Intent Supervisor

1. From the root of the cloned project, set `repo` to the repository you want to review. Copy the configuration, workflows and scripts into it.

   ```bash
   repo=/path/to/your/repository
   mkdir -p "$repo/.github/workflows" "$repo/scripts"
   cp .github/intent-supervisor.json "$repo/.github/"
   cp .github/workflows/{impact-router,project-state-uploader,significant-change-*}.yaml "$repo/.github/workflows/"
   cp scripts/*.py "$repo/scripts/"
   ```

2. Open `.github/intent-supervisor.json` in your repository and update these settings.

   | Setting                                             | What to enter                                                                                   |
   | --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
   | `project.id`                                        | A unique ID such as `demo-app`. Keep this ID when renaming the project to preserve its history. |
   | `project.name`                                      | The name you want to see in the Slide Generator.                                                |
   | `ai.provider`                                       | `google`, `openai` or `anthropic`.                                                              |
   | `ai.models`                                         | A model ID your account can use, under the selected provider's name.                            |
   | `default_owners`, `path_owners`, `dimension_owners` | Replace the example usernames and paths with your team's GitHub usernames and repository paths. |

3. In the repository you want to review, go to **Settings → Secrets and variables → Actions**. Add your AI key and the two values from the [Slide Generator](#slide-generator) setup.

   | Type     | Name                                                      | Value                                                                                               |
   | -------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
   | Secret   | `GOOGLE_API_KEY`, `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` | Add only the key for the provider you selected.                                                     |
   | Secret   | `INGEST_TOKEN`                                            | The same token used by your deployed Slide Generator.                                               |
   | Variable | `SLIDE_API_URL`                                           | The deployed base URL, e.g. `https://your-app.vercel.app`. Leave off `/api` and the trailing slash. |

4. Commit the copied files to `main`. Make sure `main` contains at least one nonempty Markdown file, such as `README.md`. Open a PR against `main` from a branch in the same repository.

   Check the PR for the AI assessment and the `intent-supervisor/impact` status. By default, Level 4 changes request a review. Level 5 changes require an owner to approve the latest revision. To enforce this before merging, make `intent-supervisor/impact` a required status check on `main`.

> [!NOTE]
> If your target branch has a different name, update the `main` references in the copied workflows. Fork PRs can start the checklist job, but the detector, router and uploader skip them. See [workflow triggers](docs/intent-supervisor.md#2-pipeline).

5. Merge the PR. Go to **Actions → Project State Uploader** and check that the run for your PR succeeded. Download `project-state-pr-<number>` to inspect `snapshot.json`.

   Open the Slide Generator at your production URL. Click **Project & range**, select the project by name and click **Load project**. Under **View state details**, check the merged PR. If a newer PR is selected, move the start of the report period back to include yours.

For more details, see the [Intent Supervisor guide](docs/intent-supervisor.md) and the [Slide Generator API](slide-generator/API.md).

### Local development with Docker

Docker Compose runs the Next.js frontend and API together on port 3000. You can skip this section if you only use the deployed app.

1. Install Docker with Docker Compose. From the root of the cloned project, create `slide-generator/.env.local` if it doesn't already exist.

   ```bash
   [ -f slide-generator/.env.local ] || cp slide-generator/.env.example slide-generator/.env.local
   ```

2. Fill in the Firebase, `INGEST_TOKEN` and AI settings in `slide-generator/.env.local` using the [Slide Generator](#slide-generator) table above. Keep `FIREBASE_PRIVATE_KEY` in double quotes on one line, including the `\n` sequences.

> [!NOTE]
> If you use the production Firestore database and Blob store, changes you make locally also appear on the deployed site.

3. [Create or connect a private Vercel Blob store](#slide-generator) if needed, then get a [Blob read-write token](https://vercel.com/docs/vercel-blob/using-blob-sdk) for local development.
   1. Open the Blob store's **Projects** tab and select **⋯ → Update Project Connection**.
   2. Include **Development**, select **Add a read-write token env var to this connection** and save.
   3. In the Vercel project's **Settings → Environment Variables**, copy the Development value of `BLOB_READ_WRITE_TOKEN` into `.env.local`.

4. Start the development server from the repository root.

   ```bash
   docker compose up --build
   ```

   - Open <http://localhost:3000> to use the editor.
   - Open <http://localhost:3000/api/health> to check Firestore.
   - [Submit and read a sample snapshot](slide-generator/README.md#6-add-example-project-states) to check Blob storage.

   Press Ctrl+C to stop the server. If you change `.env.local`, run `docker compose up --build` again to load the new values.

> [!NOTE]
> To run the app directly with Node.js 24.12 or later, follow the [npm setup](slide-generator/README.md#run-it-locally).

## Tests

| Part | Command | Needs |
| --- | --- | --- |
| Intent Supervisor | `python3 -m unittest discover -s tests`, from the repository root | `git` on the `PATH`. See [optional schema validation](docs/intent-supervisor.md#tests). |
| Slide Generator | `npm test`, in `slide-generator/` | Nothing; no keys |
| Slide Generator API | `npm run test:api`, in `slide-generator/` | Writes real data. Check [credentials and cleanup](slide-generator/TESTING.md#api-tests-and-cleanup) first. |

All of them should end with no failures. See [TESTING.md](slide-generator/TESTING.md) for details.

## Documentation

- [Intent Supervisor guide](docs/intent-supervisor.md): how the checklist, scoring, routing and Project State upload work
- [Slide Generator guide](slide-generator/README.md): setup, the web page and tests
- [Slide Generator API](slide-generator/API.md) and [Project State and slide schemas](slide-generator/schemas/README.md)
- Design: [Slide Generator](docs/slide-generator.md)
- [Testing](slide-generator/TESTING.md)
- [Evaluation](evaluation/README.md): how we measure the Intent Supervisor, the user test and the prompt tests
- [Decisions log](DECISIONS.md)
- [AI usage guidelines](ai_usage_guidelines.md) and [CLAUDE.md](CLAUDE.md), the instructions for AI coding tools
- [Contributors](CONTRIBUTORS.md)
- Phase 1 and 2 records: [evaluation plan](evaluation_plan.md), [walking skeleton](docs/walking_skeleton.md), [merge day](docs/merge_day.md)
