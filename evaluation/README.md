# Evaluation

The evidence for the evaluation section of the CP3 report, measured against the plan in [evaluation_plan.md](../evaluation_plan.md).

| Folder | Question | How | Result |
| --- | --- | --- | --- |
| [intent-supervisor/](intent-supervisor/) | Does the Intent Supervisor ask for a reviewer when one is needed, and does it give the same answer twice? (CP1 criterion 1) | Four teammates labelled 35 PRs `yes` or `no`; `analyze.py` compares them with the AI | It asked for a reviewer on all 15 PRs that needed one, with 4 false alarms; 31 of 35 PRs got the same decision twice. See [results.md](intent-supervisor/results.md). |
| [user-feedback/](user-feedback/) | Can people outside the team use it for a real task, and where do they get stuck? | Each person uses the tool as a project manager or an engineer and writes what helped and what did not | See the sessions listed in its README. |
| [prompt-tests/](prompt-tests/) | Do the final prompts behave on typical, edge and adversarial inputs? (required for CP3) | 15 cases on the final version, checked by code and by reading | 13 of 15 pass. See its README. |

The Python tests for `intent-supervisor/analyze.py` are in [tests/test_evaluation.py](../tests/test_evaluation.py) and run with the other Python tests.
