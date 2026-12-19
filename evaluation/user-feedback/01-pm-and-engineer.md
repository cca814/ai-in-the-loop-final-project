# Bridging Code and Intent — User feedback

**December 18, 2026** · [Production slide generator](https://slide-generator-self.vercel.app/) · [Demo repository](https://github.com/cca814/ai-final-demo-repo)

The most useful moment came when the automated review caught a feature that the original project plan explicitly excluded. The biggest obstacle came when I tried to turn that engineering work into a stakeholder update. The production site showed no projects, even though GitHub reported a successful upload.

I used the production site in Chrome and reviewed an existing pull request, its automated comments and its GitHub Actions summaries. I did not inspect implementation code, submit a new PR or trigger a new review.

## Project manager — Preparing a stakeholder update

I wanted to explain what changed in the URL shortener, especially link expiration and click limits, and identify decisions that still needed attention.

The three-step instructions made the workflow easy to understand. I liked having a report brief to tailor the update to my audience. The option to edit a draft before creating slides would give me a chance to check the wording before presenting.

### Where I got stuck

1. I opened **Project & range** and selected **Refresh projects**.
2. The loading indicator appeared, then the dropdown returned to **Choose a project…** with no selectable projects.
3. I reloaded the page and tried a fresh tab. **Load project** and **Generate Report** remained disabled.

I couldn't tell whether the repository needed setup, synchronization had failed, or the site had no data. **I couldn't generate a report or slides, so their quality remains unverified.**

### What would help

- Open the project picker automatically when no project is loaded.
- Explain why the list is empty and give me a next step. Show the last successful sync and flag missing merged PRs.
- Label history entries with dates and PR titles. Let me choose both ends of the range so I can recreate a previous sprint's update.
- Offer editable briefs for weekly updates, executive summaries and sprint reviews.

## Engineer — Reviewing a feature for merge

I reviewed [PR #2, which added link expiration, click limits and homepage management](https://github.com/cca814/ai-final-demo-repo/pull/2). My goal was to decide what needed human review before merging.

### What earned my trust

The review explained that the original plan excluded link expiration. That gave me a specific question to take to the project owner. It also flagged compatibility with existing SQLite databases, new API error codes and a subtle timestamp format change. These findings gave me concrete things to verify.

### What slowed me down

| Observation | Impact on my review | Suggested change |
| --- | --- | --- |
| The report showed 9 of 23 matches, a 100/100 significance score and a 32.5% weighted match. | I had to read the scoring explanation before deciding what mattered. | Lead with the required decision and the three highest-priority findings. Keep scores and the full checklist expandable. |
| Of 24 dependency matches, 20 were for `status` in automation scripts and two were for `expired` in workflow files. | Most matches looked unrelated to the URL shortener feature. | Group generic keyword matches separately and show likely product dependencies first. |
| The [routing comment](https://github.com/cca814/ai-final-demo-repo/pull/2#issuecomment-7768031879) said the merge was blocked because no eligible owner was configured. GitHub showed the PR merged with three of four checks passing. | I couldn't tell whether the check was enforced, advisory or bypassed, or who could resolve it. | Distinguish the review recommendation from GitHub's merge status. Explain how to assign an eligible owner and retry. |

### The summary I wanted to see first

> **Human review required**
>
> - Confirm that the project owner approved adding link expiration to scope.
> - Verify that existing short links and click counts survive migration.
> - Check that API clients handle the new error codes.
>
> **Next step** — No eligible owner is configured. Ask the repository maintainer to assign one.

## Can the PM trust the project history?

The [feature PR upload](https://github.com/cca814/ai-final-demo-repo/actions/runs/49779438729) failed. The [later maintenance PR upload](https://github.com/cca814/ai-final-demo-repo/actions/runs/49784618691) reported success and returned state ID `gh-run-49784618691`. The production picker was still empty. These observations don't establish why the project was missing or whether the later upload recovered the earlier feature work.

The successful upload summary also led with *Bridging Code and Intent* and its automation tooling. The [demo README](https://github.com/cca814/ai-final-demo-repo#readme) introduces a URL shortener. Before presenting, I'd want to preview which product and merged changes the report covers.

## Recommended priorities

1. **P0 — Make the demo project discoverable.** Show sync status, missing history and a recovery action when loading fails.
2. **P0 — Clarify merge enforcement.** Explain what currently prevents a merge and who can resolve a missing owner.
3. **P1 — Shorten the engineering review.** Put decisions first and separate likely dependencies from keyword matches.
4. **P1 — Let PMs verify report coverage.** Preview the product, included PRs and gaps before generation.
5. **P2 — Simplify recurring reports.** Add audience presets and flexible date ranges.
