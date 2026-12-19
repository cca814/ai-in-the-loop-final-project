# Feedback on the Report and Presentation Workflow

**December 19, 2026** · Slide Generator only, both roles · [Demo repository](https://github.com/cca814/ai-final-demo-repo), history up to PR #8

I tried the application with the URL Shortener project from two perspectives: preparing a stakeholder update as a project manager and putting together a technical handoff as an engineer. The available history covered PR #8. My feedback focuses on using the application and reviewing its output, without examining its implementation code.

## Preparing a Stakeholder Update

My goal was to create a short presentation explaining what had been delivered, why it mattered, whether the project was ready for release, and what needed attention next. I asked for a five-minute update with three main risks and clear follow-up actions.

The report gave me a workable structure. It included release readiness, risks, and next steps, and it was clear about testing information that was unavailable. I appreciated being able to review the text before turning it into slides. The presentation preview also loaded successfully.

The main thing I would change is the level of technical detail. Even after asking for plain English, I still received API paths, database table names, and transaction terminology. Those details would need another editing pass before I could share the report with a nontechnical audience.

I also wanted the business-value section to explain more clearly what the changes meant for users. It mostly described what had been implemented. For a stakeholder meeting, I would want stronger answers to questions such as: What can users do now? What still prevents a release? What decision do we need from this meeting?

Only PR #8 was available to select, which limited the update I could prepare. I could review that change, but I could not use this session to compare progress over a longer period.

I would use this workflow to get a first draft started. Before presenting it, I would simplify the language and make the required decisions more explicit.

## Preparing an Engineering Handoff

For the engineering task, I asked for API changes, compatibility considerations, database migration details, operational risks, and a prioritized verification checklist. I then edited the report, generated a presentation, and downloaded an 11-slide PowerPoint file.

This output was closer to what I needed. The API behavior and migration information gave the handoff a useful structure, and the checklist helped identify where to begin validation. The report also acknowledged missing CI results and unknown test coverage, which helped me understand the limits of the available evidence.

Editing the draft worked well. I added a note saying that release approval was still pending, and that note appeared in the exported slides. Being able to carry a review comment through to the presentation is useful for keeping the final message under my control.

I would still want clearer separation between confirmed behavior and potential concerns. I explicitly asked for that distinction, but the report did not consistently make it. Some technical statements referred to the pull request as a whole, leaving me to locate the supporting evidence myself.

The verification checklist also needed more detail before I could use it directly. It identified migration, rate limiting, and analytics as areas to check, but some expected outcomes were broad. Specific counts, timing conditions, and pass criteria would make the checklist more actionable.

I would use the engineering report to prepare a review or handoff discussion, while checking its claims before making a release decision.

## Changes That Would Improve My Experience

### Keep Earlier Presentations Available

After I generated the engineering report in another browser session, I returned to the earlier PM presentation and tried to export it. The application showed only `not_found`. Exporting the new engineering presentation worked.

I could not tell what had happened to the earlier deck or how to recover it. I would expect a presentation that is still visible to remain downloadable. If it is no longer available, I need a clear explanation and an action that lets me recover or regenerate it. I did not confirm the cause of this failure.

### Make the Report's Evidence Easier to Understand

The reports said that the merge date for PR #8 was unavailable, even though that information was available on GitHub. This left me unsure whether the report lacked access to the information or whether the information itself was missing.

I would like to see a clear indication of what material was used to produce the report. Statements based directly on that material should be distinguishable from interpretations and possible risks. This would make it easier to judge which parts I can rely on and which parts need checking.

### Explain the Available History

The history panel showed `1 states`, but another instruction referred to browsing `200 states`. With only PR #8 selectable, I was unsure whether more history was supposed to be available.

The counts and instructions should agree. If the project has only one available state, the interface should explain what kind of report I can generate from it and why I cannot select a wider range.

### Show When Projects Are Still Loading

At first, the project selector said `No projects available`. The URL Shortener project appeared after a delay. That initial message made me think something was missing from the setup.

A loading message would have made the wait easier to understand. I would also prefer a direct action on the empty report screen that takes me to project selection, instead of having to locate the setup control separately.

### Offer a Starting Point for Each Audience

Changing the brief did affect the report, but I needed fairly detailed instructions to describe the audience and expected content. The stakeholder version still required substantial simplification.

A project manager preset and an engineer preset would make the first attempt easier. For a PM update, I would expect user value, readiness, decisions, and next actions. For an engineering handoff, I would expect behavior changes, compatibility, supporting evidence, and concrete verification steps.

### Clarify What Is Saved

I appreciated the warning about unsaved drafts and the confirmation before replacing a report. However, loading the project brought up an existing report, and a separate session later showed the PM report I had generated.

That made the saving behavior difficult to understand. I would like the interface to distinguish the generated report from my manual edits and tell me which parts remain available after refreshing the page or opening another session.

## Follow-up question (2026-12-19, asked by Eddy)

Asked afterwards, in Mandarin: how long would the same update take by hand, and how long did it take with the tool? Their answer, translated by Eddy: by hand it could take several hours to make an update that looks good enough to present; with the tool it was generated in one or two minutes.

This is the tester's own estimate, not a measured time. The one or two minutes is the generation time. It does not include the editing the tester said the PM report still needed before sharing.
