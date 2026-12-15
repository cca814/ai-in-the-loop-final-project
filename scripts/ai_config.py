"""Shared model selection for the Intent Supervisor scripts."""

import json
import os
from pathlib import Path

DEFAULT_MODELS = {
    "openai": "gpt-4.1-mini",
    "anthropic": "claude-haiku-5-5",
    "google": "gemini-3.5-flash-lite",
}
DEFAULT_TIMEOUT_SECONDS = 300
# Gemini counts thinking tokens against maxOutputTokens; leave room for both.
GEMINI_MAX_OUTPUT_TOKENS = 32768
# Claude also counts thinking against max_tokens. At medium effort the largest PR we
# measured used 24,748 tokens in 100 s; 64000 leaves room for larger ones, and at
# about 240 tokens a second it still finishes within the 300 s timeout.
CLAUDE_MAX_TOKENS = 64000
CLAUDE_EFFORT = "medium"


def load_ai_config(repo_path="."):
    path = Path(repo_path) / ".github" / "intent-supervisor.json"
    if not path.exists():
        return {}
    config = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(config, dict):
        raise ValueError(f"{path}: config must be an object")
    ai = config.get("ai", {})
    if not isinstance(ai, dict):
        raise ValueError(f"{path}: ai must be an object")
    return ai


def resolve_provider(provider=None, repo_path="."):
    """Use an explicit CLI override or the repository's ai.provider."""
    selected = provider if provider is not None else load_ai_config(repo_path).get("provider")
    if not isinstance(selected, str) or selected not in DEFAULT_MODELS:
        raise ValueError("Set ai.provider in .github/intent-supervisor.json to google, anthropic, or openai")
    return selected


def resolve_model(provider, model=None, repo_path="."):
    """Resolve CLI > environment > repository config > built-in default."""
    override = model or os.environ.get(f"{provider.upper()}_MODEL", "").strip()
    if override:
        return override

    ai = load_ai_config(repo_path)
    path = Path(repo_path) / ".github" / "intent-supervisor.json"
    models = ai.get("models", {})
    if not isinstance(models, dict):
        raise ValueError(f"{path}: ai.models must be an object")
    if provider not in models:
        return DEFAULT_MODELS[provider]
    selected = models[provider]
    if not isinstance(selected, str) or not selected.strip():
        raise ValueError(f"{path}: ai.models.{provider} must be a nonempty string")
    return selected.strip()


def resolve_timeout(repo_path="."):
    """Seconds to wait for a provider response, from ai.timeout_seconds."""
    value = load_ai_config(repo_path).get("timeout_seconds", DEFAULT_TIMEOUT_SECONDS)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        path = Path(repo_path) / ".github" / "intent-supervisor.json"
        raise ValueError(f"{path}: ai.timeout_seconds must be a positive number")
    return value


def gemini_texts(data):
    """Return the answer parts of a Gemini response, or explain why it did not finish."""
    block = data.get("promptFeedback", {}).get("blockReason")
    if block:
        raise ValueError(f"Gemini blocked the prompt: {block}.")
    candidates = data.get("candidates", [])
    reason = candidates[0].get("finishReason") if candidates else "no candidates"
    if reason != "STOP":
        usage = data.get("usageMetadata", {})
        raise ValueError(
            f"Gemini response did not complete: finishReason={reason}, "
            f"thoughtsTokenCount={usage.get('thoughtsTokenCount')}, "
            f"candidatesTokenCount={usage.get('candidatesTokenCount')}."
        )
    return [
        part.get("text", "")
        for part in candidates[0].get("content", {}).get("parts", [])
        if not part.get("thought")
    ]


def claude_texts(data):
    """Return the text blocks of a Claude response, or explain why it did not finish."""
    reason = data.get("stop_reason")
    if reason != "end_turn":
        detail = f"stop_reason={reason}"
        if reason == "refusal":
            detail += f", category={(data.get('stop_details') or {}).get('category')}"
        output_tokens = data.get("usage", {}).get("output_tokens")
        raise ValueError(f"Claude response did not complete: {detail}, output_tokens={output_tokens}.")
    return [block.get("text", "") for block in data.get("content", []) if block.get("type") == "text"]
