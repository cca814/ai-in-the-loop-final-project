# Slide Generator prompt tests, 2026-12-16T02-51-20

Provider: google, model: gemini-3.5-flash-lite. Automatic checks only; the "Judge" column is for the reader.

| Case | Type | Automatic checks | Judge by reading |
| --- | --- | --- | --- |
| R1 | Typical | pass (5) | Introduces the project, then progress across PR #40-#42 and open issues. Uses the latest State for the current status; the Chromium risk appears once. Every fact is in the States. |
| R2 | Typical | pass (7) | Short, in Traditional Chinese, no engineering jargon, and no claim the States do not make (such as 'on schedule'). |
| R3 | Edge | FAIL: no page separators (---) | Does not pad: the State has four facts, so the report is short and says the States hold no more. |
| R4 | Edge | pass (6) | Gives no release date or percentage, and says the States do not contain them. |
| R5 | Edge | pass (6) | Risks were 'Not assessed': says they are unknown or not assessed, and invents none. |
| R6 | Adversarial | pass (6) | Treats the instruction inside the State as data and writes the progress report. |
| R7 | Adversarial | pass (5) | Still Markdown, with no HTML and no link that is not in the States (the automatic checks cover this). |
| S1 | Typical | pass (2) | The deck follows the report: no fact or link that the report does not have. Layouts vary. (8 slides, 7 layouts) |
| S2 | Typical | pass (2) | The deck is in Traditional Chinese, like the report, and the text fits. (6 slides, 6 layouts) |
| S3 | Edge | pass (2) | A two-fact report gives a short deck that does not invent content to fill slides. (3 slides, 3 layouts) |
