"""Checks the evaluation arithmetic on small made-up inputs, not on real labels."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "evaluation" / "intent-supervisor"))
import analyze  # noqa: E402

HEADER = "pr,title,files_url,needs_reviewer,note\n"


def ai(pr, result, level=0):
    return {"pr": str(pr), "result": result, "highest_level": str(level), "matched": "",
            "provider": "p", "model": "m"}


class KappaTest(unittest.TestCase):
    def test_cohen_kappa(self):
        # observed 0.75, expected 0.5 -> 0.5
        self.assertAlmostEqual(analyze.cohen_kappa([True, True, False, False],
                                                   [True, False, False, False]), 0.5)
        self.assertIsNone(analyze.cohen_kappa([True, True], [True, True]))
        self.assertIsNone(analyze.cohen_kappa([], []))


class LabelsTest(unittest.TestCase):
    def test_reads_yes_no_and_skips_blank(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "a.csv").write_text(HEADER + "1,t,u,Yes,\n2,t,u, n ,\n3,t,u,,\n")
            Path(folder, "b.csv").write_text(HEADER + "1,t,u,,\n")
            self.assertEqual(analyze.load_labels(folder), {"a": {1: True, 2: False}})

    def test_rejects_other_answers(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "a.csv").write_text(HEADER + "1,t,u,4,\n")
            with self.assertRaisesRegex(ValueError, "write yes or no"):
                analyze.load_labels(folder)

    def test_majority_and_ties(self):
        ref, split = analyze.reference({"a": {1: True, 2: True, 3: False},
                                        "b": {1: True, 2: False, 3: False},
                                        "c": {1: False, 3: False}})
        self.assertEqual(ref, {1: True, 3: False})
        self.assertEqual(split, [2])


class AnalyzeTest(unittest.TestCase):
    def test_detection_rate_counts_inconclusive_as_asking(self):
        rows = [ai(1, "Yes", 5), ai(2, "Inconclusive"), ai(3, "No"), ai(4, "Yes", 4), ai(5, "No")]
        raters = {"a": {1: True, 2: True, 3: True, 4: False, 5: False}}
        report = analyze.analyze(rows, raters)
        self.assertIn("| **Detection rate**: PRs that need a reviewer and got one | 2/3 (67%) |", report)
        self.assertIn("| Of those, judged Yes (not only Inconclusive) | 1/3 (33%) |", report)
        self.assertIn("| False alarms: PRs that do not need a reviewer but got one | 1/2 (50%) |", report)
        self.assertIn("Missed: #3. False alarms: #4.", report)
        self.assertIn("Needs two raters or more", report)
        self.assertNotIn("## 4.", report)

    def test_rater_agreement(self):
        report = analyze.analyze([ai(1, "No")], {"a": {1: True, 2: False}, "b": {1: True, 2: True}})
        self.assertIn("| a / b | 2 | 1/2 (50%) |", report)

    def test_rerun_consistency(self):
        reruns = [{**ai(1, "Yes", 5), "run": "1", "error": ""}, {**ai(1, "Inconclusive"), "run": "2", "error": ""},
                  {**ai(2, "Yes", 4), "run": "1", "error": ""}, {**ai(2, "No"), "run": "2", "error": ""},
                  {**ai(3, "No"), "run": "1", "error": ""}, {"pr": "3", "run": "2", "error": "Error: timeout"}]
        report = analyze.analyze([ai(1, "Yes")], {}, reruns)
        self.assertIn("PRs with both runs: 2; failed calls: 1.", report)
        self.assertIn("| **Same reviewer decision** (asked for a reviewer or not) | 1/2 (50%) |", report)
        self.assertIn("| Same block decision (Yes at Level 5) | 1/2 (50%) |", report)
        self.assertIn("| Yes in one run and No in the other | 1 |", report)
        self.assertIn("Reviewer decision differs on: #2.", report)


if __name__ == "__main__":
    unittest.main()
