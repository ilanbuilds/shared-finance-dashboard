"""Reads private settings from .env (on your Mac) or from Vercel (online)."""

import os
from pathlib import Path

from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"

# Settings already present in the environment win over the file
load_dotenv(ENV_PATH)


def get(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing setting: {name}. Run: python tools/setup_env.py")
    return value


def optional(name):
    return os.environ.get(name, "").strip()


def personal_names():
    """Names to redact. Raises if empty, so nothing is saved unredacted."""
    return [name.strip() for name in get("PERSONAL_NAMES").split(",") if name.strip()]
