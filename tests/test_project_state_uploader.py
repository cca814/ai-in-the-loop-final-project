from contextlib import redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import project_state_uploader as uploader  # noqa: E402

try:
    import jsonschema
except ImportError:  # Schema check is skipped when jsonschema is not installed.
    jsonschema = None

API = "https://slide.example"
PROJECT = {"id": "demo-app", "name": "Demo App"}
ENV = {
    "SLIDE_API_URL": API,
    "EVENT_ID": "gh-run-555",
    "MERGE_SHA": "b" * 40,
    "PR_NUMBER": "30",
    "PR_TITLE": "Add `rm -rf /` $(whoami) title",
    "PR_URL": "https://github.com/org/repo/pull/30",
    "PR_MERGED_AT": "2026-11-29T08:00:00Z",
    "GITHUB_REPOSITORY": "org/repo",
    "GITHUB_SERVER_URL": "https://github.com",
}


class ProjectConfigTest(unittest.TestCase):
    def setUp(self):
        repo = tempfile.TemporaryDirectory()
        self.addCleanup(repo.cleanup)
        self.root = repo.name
        self.config = Path(self.root) / ".github" / "intent-supervisor.json"
        self.config.parent.mkdir()

    @mock.patch.dict(os.environ, ENV, clear=True)
    def test_dry_run_uses_project_from_selected_repository(self):
        project = {"id": "other-app", "name": "Other App"}
        config = {"project": project, "ai": {"provider": "google"}}
        self.config.write_text(json.dumps(config), encoding="utf-8")
        with (
            mock.patch.object(uploader, "get_current_state", return_value=None) as get_state,
            mock.patch.object(uploader, "merged_diff", return_value=""),
            mock.patch.object(uploader, "collect_context", return_value="[]"),
            mock.patch.object(uploader, "call_llm", return_value="# Other App") as llm,
            redirect_stdout(StringIO()) as output,
        ):
            self.assertEqual(uploader.main(["--repo-path", self.root, "--dry-run"]), 0)
        get_state.assert_called_once_with(API, project["id"])
        self.assertEqual(json.loads(llm.call_args.args[3])["project_name"], project["name"])
        snapshot = json.loads(output.getvalue())
        self.assertEqual(snapshot["project_id"], project["id"])
        self.assertEqual(snapshot["project_name"], project["name"])

    def test_rejects_missing_or_invalid_project_fields(self):
        for project in ({}, {"id": "demo"}, {"id": "bad/id", "name": "Demo"},
                        {"id": "demo", "name": "  "}, {"id": "demo", "name": "x" * 201}):
            with self.subTest(project=project):
                self.config.write_text(json.dumps({"project": project}), encoding="utf-8")
                with self.assertRaises(ValueError):
                    uploader.load_project_config(self.root)


class FakeApi:
    """Answers GET /state and POST /states from a scripted list of POST statuses."""

    def __init__(self, current_ids, post_statuses):
        self.current_ids = list(current_ids)  # current state id seen by each GET
        self.post_statuses = list(post_statuses)
        self.posts = []

    def __call__(self, method, url, body=None, token=None):
        if method == "GET":
            assert url == f"{API}/api/projects/{PROJECT['id']}/state"
            current = self.current_ids.pop(0)
            if current is None:
                return 404, {"error": "project_not_found"}
            return 200, {"event_id": current, "content": f"# state {current}\n"}
        assert url == f"{API}/api/projects/{PROJECT['id']}/states"
        assert token == "secret"
        self.posts.append(body)
        status = self.post_statuses.pop(0)
        if status == 409:
            return 409, {"error": "stale_base_state", "current_state_id": "gh-run-9"}
        return status, {"ok": True, "state_id": body["event_id"]}


@mock.patch.dict(os.environ, ENV)
class SubmitTest(unittest.TestCase):
    def run_submit(self, api):
        previous = []

        def generate(previous_content):
            previous.append(previous_content)
            return f"# {PROJECT['name']}\n", "fake-model"

        snapshot, body = uploader.submit(API, "secret", PROJECT, generate,
                                         http=api, log=lambda *_: None)
        return snapshot, body, previous

    def test_first_snapshot_has_null_base(self):
        api = FakeApi([None], [201])
        snapshot, body, previous = self.run_submit(api)
        self.assertEqual(api.posts[0]["project_id"], PROJECT["id"])
        self.assertEqual(api.posts[0]["project_name"], PROJECT["name"])
        self.assertIsNone(snapshot["base_state_id"])
        self.assertEqual(previous, [None])
        self.assertEqual(body["state_id"], "gh-run-555")

    def test_next_snapshot_uses_current_state(self):
        api = FakeApi(["gh-run-1"], [201])
        snapshot, _, previous = self.run_submit(api)
        self.assertEqual(snapshot["base_state_id"], "gh-run-1")
        self.assertEqual(previous, ["# state gh-run-1\n"])

    def test_conflict_regenerates_from_new_base(self):
        api = FakeApi(["gh-run-1", "gh-run-9"], [409, 201])
        snapshot, _, previous = self.run_submit(api)
        self.assertEqual(snapshot["base_state_id"], "gh-run-9")
        self.assertEqual(previous, ["# state gh-run-1\n", "# state gh-run-9\n"])
        self.assertEqual(len(api.posts), 2)

    def test_duplicate_is_success(self):
        api = FakeApi(["gh-run-1"], [200])
        _, body, _ = self.run_submit(api)
        self.assertTrue(body["ok"])

    def test_gives_up_after_repeated_conflicts(self):
        n = uploader.MAX_ATTEMPTS
        api = FakeApi([f"gh-run-{i}" for i in range(n)], [409] * n)
        with self.assertRaises(RuntimeError):
            self.run_submit(api)

    def test_other_errors_fail(self):
        api = FakeApi(["gh-run-1"], [401])
        with self.assertRaises(RuntimeError):
            self.run_submit(api)

    @unittest.skipIf(jsonschema is None, "jsonschema not installed")
    def test_snapshot_matches_schema(self):
        schema = json.loads(
            (ROOT / "slide-generator/schemas/project_state.schema.json").read_text()
        )
        schema.pop("$schema")  # Validate with the installed draft; keywords are compatible.
        for base in (None, "gh-run-1"):
            snapshot = uploader.build_snapshot(PROJECT, base, "# State\n", "fake-model")
            jsonschema.validate(snapshot, schema)
            self.assertEqual(snapshot["pull_request"]["number"], 30)
            self.assertEqual(snapshot["pull_request"]["title"], ENV["PR_TITLE"])
            self.assertRegex(snapshot["updated_at"], r"(Z|[+-]\d{2}:\d{2})$")


class CleanMarkdownTest(unittest.TestCase):
    def test_strips_code_fence(self):
        self.assertEqual(uploader.clean_markdown("```markdown\n# A\n```"), "# A\n")

    def test_rejects_empty(self):
        with self.assertRaises(ValueError):
            uploader.clean_markdown("  \n")


if __name__ == "__main__":
    unittest.main()
