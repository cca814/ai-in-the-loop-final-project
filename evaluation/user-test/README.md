# User test: writing a progress update with and without the Slide Generator

**Question.** Does the Slide Generator cut the time it takes to tell a supervisor what changed, without losing facts? This is the second criterion in [evaluation_plan.md](../../evaluation_plan.md): report time, for example 60 minutes down to 10.

**Who.** At least 3 people who did not build this project, such as classmates from another group. About 25 minutes each.

**Task.** "Your supervisor asks what changed in this project in these PRs. Write a short update (5 to 10 lines) they can read in two minutes." Each person does it twice, once per method, on two different PR ranges, so they cannot reuse what they learned:

| | Range A: PRs #56–#63 (8 merged) | Range B: PRs #64–#71 (7 merged) |
| --- | --- | --- |
| Participants 1 and 3 | By hand: GitHub only | With the Slide Generator |
| Participant 2 | With the Slide Generator | By hand: GitHub only |

Participant 2 starts with the Slide Generator, so the order does not favour one method.

## Steps (the facilitator reads them out)

1. **Before.** Ask their role and whether they have used GitHub PRs. Fill in the first columns of [record.csv](record.csv). Say: "We are testing the tool, not you. Think aloud; I will not help unless you are stuck for a minute."
2. **By hand.** Open <https://github.com/cca814/ai-in-the-loop-final-project/pulls?q=is%3Amerged> and give them the range. Start a timer. Stop it when they say they are done, or at 15 minutes.
3. **With the tool.** Open <https://ai-in-the-loop-final.aronchiang.com/>, load the project, and give them the range. Start a timer. They pick the range on the timeline, generate the report, and edit it into the update. Stop the timer the same way.
   - Generating a report replaces the project's saved report on the shared site. Tell the team before the session.
   - The site has no State for #57, #58 and #65, so the tool's report cannot mention them. Count `prs_covered` against the full list anyway, and say so in the report: it is a real gap of the tool.
4. **After each update.** Count it against the PR list:
   - `prs_covered`: how many PRs in the range the update mentions correctly.
   - `errors`: how many statements are wrong, or are not in any PR.
   - Ask: "How sure are you that this update is correct, from 1 to 5?"
5. **At the end, three questions.**
   - Where did you get stuck, or what did you have to guess?
   - What did the tool get wrong, or leave out?
   - Would you send its report to your supervisor? Why, or why not?
6. **Write down** each place they got stuck, word for word, in `notes`.

## After all sessions

- Compare `minutes`, `prs_covered` and `errors` between the two methods, per person and on average. With 3 people, report the numbers, not percentages, and name this as a limit.
- From the notes, pick the problem most participants hit and change the design, or write down why not. Record the change in [DECISIONS.md](../../DECISIONS.md). The report's design section needs this.
- No names in the repository: use P1, P2, P3.

## Record sheet

[record.csv](record.csv) has one row per person per method:

| Column | Meaning |
| --- | --- |
| `participant` | P1, P2, P3 … |
| `role` | Student, TA, engineer … |
| `used_prs_before` | yes or no |
| `order` | 1 for the first task, 2 for the second |
| `method` | `manual` or `tool` |
| `range` | `A` or `B` |
| `minutes` | Time to a finished update, to one decimal; 15 if they ran out of time |
| `prs_covered` | PRs in the range mentioned correctly (A has 8, B has 7) |
| `errors` | Wrong or unsupported statements |
| `confidence` | Their answer, 1 to 5 |
| `notes` | Where they got stuck, and their answers to the questions in step 5 |
