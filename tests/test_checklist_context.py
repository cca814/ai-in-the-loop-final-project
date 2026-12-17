import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import checklist_generator as checklist  # noqa: E402


class MarkdownContextTest(unittest.TestCase):
    def collect(self, documents):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            subprocess.run(["git", "init", "-q", directory], check=True)
            for name, text in documents.items():
                (root / name).write_text(text, encoding="utf-8")
            subprocess.run(["git", "add", "."], cwd=root, check=True)
            tree = subprocess.check_output(["git", "write-tree"], cwd=root, text=True).strip()
            return json.loads(checklist.collect_context(root, revision=tree))

    def test_large_project_guides_are_read_in_full(self):
        documents = {f"{i}.md": "文件" * 22_500 for i in range(4)}
        context = self.collect(documents)
        self.assertEqual(context["skipped_files"], [])
        self.assertEqual({f["path"]: f["content"] for f in context["files"]}, documents)
        self.assertFalse(any(f["truncated"] for f in context["files"]))

    def test_per_file_and_total_limits_count_characters(self):
        context = self.collect({f"{i}.md": "界" * 64_001 for i in range(5)})
        self.assertEqual([len(f["content"]) for f in context["files"]],
                         [64_000, 64_000, 64_000, 48_000])
        self.assertTrue(all(f["truncated"] for f in context["files"]))
        self.assertEqual(context["skipped_files"], [{"path": "4.md", "reason": "context limit"}])
