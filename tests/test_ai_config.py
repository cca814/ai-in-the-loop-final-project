import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import ai_config  # noqa: E402


def write_config(root, ai):
    path = Path(root) / ".github" / "intent-supervisor.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({"ai": ai}), encoding="utf-8")


class ResolveTimeoutTest(unittest.TestCase):
    def test_reads_configured_value(self):
        with tempfile.TemporaryDirectory() as root:
            write_config(root, {"timeout_seconds": 45})
            self.assertEqual(ai_config.resolve_timeout(root), 45)

    def test_defaults_when_unset_or_no_config(self):
        with tempfile.TemporaryDirectory() as root:
            self.assertEqual(ai_config.resolve_timeout(root), ai_config.DEFAULT_TIMEOUT_SECONDS)
            write_config(root, {})
            self.assertEqual(ai_config.resolve_timeout(root), ai_config.DEFAULT_TIMEOUT_SECONDS)

    def test_rejects_invalid_values(self):
        for value in (0, -5, "300", True, None):
            with self.subTest(value=value), tempfile.TemporaryDirectory() as root:
                write_config(root, {"timeout_seconds": value})
                with self.assertRaises(ValueError):
                    ai_config.resolve_timeout(root)


class GeminiTextsTest(unittest.TestCase):
    def test_returns_answer_parts_without_thoughts(self):
        data = {"candidates": [{"finishReason": "STOP", "content": {"parts": [
            {"text": "thinking", "thought": True}, {"text": "answer"}]}}]}
        self.assertEqual(ai_config.gemini_texts(data), ["answer"])

    def test_reports_finish_reason_and_token_usage(self):
        data = {"candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": []}}],
                "usageMetadata": {"thoughtsTokenCount": 6228, "candidatesTokenCount": 1969}}
        with self.assertRaisesRegex(ValueError, "MAX_TOKENS.*6228.*1969"):
            ai_config.gemini_texts(data)

    def test_reports_blocked_prompt_and_missing_candidates(self):
        with self.assertRaisesRegex(ValueError, "blocked the prompt: SAFETY"):
            ai_config.gemini_texts({"promptFeedback": {"blockReason": "SAFETY"}})
        with self.assertRaisesRegex(ValueError, "no candidates"):
            ai_config.gemini_texts({})


class ClaudeTextsTest(unittest.TestCase):
    def test_returns_text_blocks_without_thinking(self):
        data = {"stop_reason": "end_turn", "content": [
            {"type": "thinking", "thinking": ""}, {"type": "text", "text": "answer"}]}
        self.assertEqual(ai_config.claude_texts(data), ["answer"])

    def test_reports_stop_reason_and_output_tokens(self):
        data = {"stop_reason": "max_tokens", "content": [], "usage": {"output_tokens": 16384}}
        with self.assertRaisesRegex(ValueError, "stop_reason=max_tokens, output_tokens=16384"):
            ai_config.claude_texts(data)

    def test_reports_refusal_category(self):
        data = {"stop_reason": "refusal", "stop_details": {"type": "refusal", "category": "cyber"},
                "content": []}
        with self.assertRaisesRegex(ValueError, "stop_reason=refusal, category=cyber"):
            ai_config.claude_texts(data)


if __name__ == "__main__":
    unittest.main()
