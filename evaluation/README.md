# Evaluation

The evidence for the evaluation section of the CP3 report, measured against the plan in [evaluation_plan.md](../evaluation_plan.md).

| Folder | Question | Who does what | Status |
| --- | --- | --- | --- |
| [intent-supervisor/](intent-supervisor/) | Does the Intent Supervisor ask for a reviewer when one is needed, and does it give the same answer twice? (CP1 criterion 1) | One or more teammates label 35 PRs `yes` or `no`, about 30 minutes each; then run `analyze.py` | Consistency measured: 31 of 35 PRs got the same reviewer decision twice. Labels not filled in yet. |
| [user-test/](user-test/) | Does the Slide Generator cut the time to write a progress update? (CP1 criterion 2) | A facilitator runs three outside people through two short tasks, about 25 minutes each | Not run yet |
| [prompt-tests/](prompt-tests/) | Do the final prompts behave on typical, edge and adversarial inputs? (required for CP3) | Someone with the API keys runs two commands | Not run yet |

The Python tests for `intent-supervisor/analyze.py` are in [tests/test_evaluation.py](../tests/test_evaluation.py) and run with the other Python tests.
