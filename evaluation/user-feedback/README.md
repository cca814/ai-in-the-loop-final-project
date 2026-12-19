# User feedback

People outside the team use the tool for a real task and write down, in their own words, what helped, where they got stuck and what they would change. Each session is one file here.

## How to run a session (about 30 minutes)

1. Give the person one or both roles:
   - **Project manager:** prepare a short update for a supervisor from a range of merged PRs, with the Slide Generator.
   - **Engineer:** decide what in one PR needs a person's review before merging, from the Intent Supervisor's comments on the PR.
2. Give them the links and nothing else: the Slide Generator, the repository and, for the engineer, one PR. Do not explain the tool unless they are stuck for more than two minutes; if you help, note it.
3. Watch without answering. Note every place they stop, guess or give up.
4. Afterwards they write the feedback, or you write it with them, in this order:
   - What they tried to do, and which parts they used.
   - What helped, with a concrete example.
   - Where they got stuck: the steps, what they saw, and what they could not tell.
   - What would help, as suggested changes.
5. Save it as `NN-<roles>.md`, for example `02-supervisor.md`. Do not edit their words afterwards, except to remove private details.

Generating a report replaces the project's saved report on the shared site. Tell the team before the session.

## Sessions

| File | Date | Roles | Main problem found |
| --- | --- | --- | --- |
| [01-pm-and-engineer.md](01-pm-and-engineer.md) | 2026-12-18 | Project manager, engineer | The project picker was empty, so no report could be made; the review comment leads with scores instead of the decision |
| [02-pm-and-engineer.md](02-pm-and-engineer.md) | 2026-12-19 | Project manager, engineer | Both tasks finished, with an exported 11-slide PPTX; the PM report stayed too technical after asking for plain English, and an earlier deck could not be exported (`not_found`) |

## Limits

- We record what people say and do, not a measured time. The only time figure is the session 02 tester's own estimate (several hours by hand, one or two minutes to generate with the tool), which does not count the editing still needed, so it does not measure CP1 criterion 2.
- Two sessions, each with one person in both roles, show problems, not how common they are.
- Session 02 used only the Slide Generator, and the demo project had one State (PR #8), so it did not test a report over a range of PRs.
