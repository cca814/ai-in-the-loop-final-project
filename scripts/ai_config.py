"""Shared model selection for the Intent Supervisor scripts."""

import json
import os
from pathlib import Path

DEFAULT_MODELS = {
    "openai": "gpt-4.1-mini",
    "anthropic": "claude-haiku-5-5",
    "google": "gemini-3.5-flash-lite",
}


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
