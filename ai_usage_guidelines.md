# AI Usage Guidelines

These are the rules our team follows when we use AI to write code, review code and write documents. Each rule says why we have it; most come from something that went wrong in this project.

## 1. The tools we use, and for what

| Member | Tool | Used for |
| --- | --- | --- |
| Eddy | Claude Code (Claude Opus 5.5) | Backend code, tests, documentation, and checking pull requests before reviewing them |
| Brian | Claude Code (Claude Opus 5.5) | Intent Supervisor fixes, slide generation, and diagnosing workflow failures |
| Aron | Codex | Small generated parts: the AI provider layer, Tailwind font variables, ESLint fixes |
| Ray | Codex | The State timeline, its API adapter, tests and documentation |

Each pull request names the tool in its **AI assistance** section, so this table can be checked against the PRs.

AI never pushes to the remote repository, merges a pull request or approves one. A person does each of these.

## 2. Rules

### Writing code

1. **The author can explain every line.** Before asking for review, the author ticks "I read every line of this change myself and can explain it without the AI" in the [PR template](.github/PULL_REQUEST_TEMPLATE.md), and fills in what the AI generated, the instruction given, and what the author changed afterwards.
2. **Changed behavior comes with tests and their results.** The PR lists the commands run and the results, for example `python3 -m unittest discover -s tests` or `npm test`.
3. **A prompt or model change is tested before and after.** Run the cases in the prompt test suite on the old and new version and put both results in the PR. A model change counts as a prompt change.
   - *Why:* in the CP2 prompt test suite, the report prompt filled a 10-page request with repeated and invented facts (case T07); only running the cases before and after the fix showed it. In [#64](https://github.com/cca814/ai-in-the-loop-final-project/pull/64) the model was changed without a run, and the Checklist Generator then stopped working: the new model's thinking used 6,228 of its 8,192 output tokens. [#66](https://github.com/cca814/ai-in-the-loop-final-project/pull/66) fixed it.
4. **AI does not read or copy secrets.** Do not let an AI tool open, print or copy `.env.local`, the Firebase service account file or any API key, and never paste them into a prompt.
   - *Why:* while preparing to review [#58](https://github.com/cca814/ai-in-the-loop-final-project/pull/58), Claude Code tried to copy `.env.local` into a temporary folder to run the branch. The permission prompt stopped it, and the review was run without keys.
5. **Setup changes update the README in the same PR,** and the reviewer follows the new steps.

### Reviewing with AI

6. **Review the latest commit of the PR.** Fetch the branch before asking an AI tool to check it, and say which commit you checked.
   - *Why:* during the #58 review, Claude Code reported that `--timeline-thumb-size` was not defined anywhere. It had read an old local copy of the branch; Aron had already moved the timeline styles to Tailwind in a newer commit. Aron pointed this out in the PR.
7. **Check each AI finding in the code before posting it.** Trace the claim to the line that causes it, or reproduce it. An error message or a comment is not evidence of what the code does.
   - *Why:* in the same review, Claude Code said that a brief over 4,000 characters makes the server return `invalid_request`. It had read that only from an error message's text; the route does not check the brief's length. In the [#59](https://github.com/cca814/ai-in-the-loop-final-project/pull/59) review it first said the ZIP export would fail on Vercel because the fonts would be missing. A test build showed that Next.js includes them. Both claims turned out wrong once they were checked against the code or a build.
8. **An approval says what the reviewer checked.** Every approval has a comment that explains the change in the reviewer's words, names one risk, and says what was run or tried. An approval with an empty body does not count as a review.
   - *Why:* in CP2, about 25 approvals had an empty body, and the course staff could not see any review. See "How we follow these rules" below for Phase 3.

### Documenting AI decisions

9. **Architecture that an AI suggested goes into [DECISIONS.md](DECISIONS.md)** with what was rejected, and all four members agree to it in the PR that adds the entry.

## 3. Disagreements about AI output

If two members disagree about the quality of AI-generated code, the reviewer writes down the concern in the PR and the author answers it there. If they still disagree, Aron decides and explains the revision he wants. If the change is to a prompt, the prompt test suite results decide: the version that passes more cases is kept.

## 4. How we follow these rules

In Phase 3, reviews of the large pull requests led to changes: [#52](https://github.com/cca814/ai-in-the-loop-final-project/pull/52), [#57](https://github.com/cca814/ai-in-the-loop-final-project/pull/57) and [#58](https://github.com/cca814/ai-in-the-loop-final-project/pull/58) went through "changes requested", and [#59](https://github.com/cca814/ai-in-the-loop-final-project/pull/59) was changed after review comments; [#50](https://github.com/cca814/ai-in-the-loop-final-project/pull/50), [#62](https://github.com/cca814/ai-in-the-loop-final-project/pull/62) and [#65](https://github.com/cca814/ai-in-the-loop-final-project/pull/65) had review comments before approval. Rule 8 is still not always followed: small pull requests such as #37–#41, #46, #48, #49, #56, #60, #61, #63, #64 and #66 were approved with an empty body.
