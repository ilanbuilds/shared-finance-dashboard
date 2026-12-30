"""Create .env with new random keys. Never replaces an existing file.

Example:
    python tools/setup_env.py
"""

import base64
import getpass
import os
import secrets

from settings import ENV_PATH


def new_key():
    """32 random bytes, written as text."""
    return base64.b64encode(secrets.token_bytes(32)).decode()


def write_env(names, path=ENV_PATH):
    text = (
        "DATABASE_URL=postgresql:///finance_dashboard\n"
        f"DATA_KEY={new_key()}\n"
        f"INDEX_KEY={new_key()}\n"
        f'PERSONAL_NAMES="{names}"\n'
    )
    # "x" fails if the file exists: replacing the keys would lock you out
    # of everything already saved. 0o600 means only your Mac user can read it.
    with open(path, "x", opener=lambda p, flags: os.open(p, flags, 0o600)) as file:
        file.write(text)


if __name__ == "__main__":
    if ENV_PATH.exists():
        raise SystemExit(".env already exists, so nothing was changed.")
    write_env(getpass.getpass("Names to redact, separated by commas (hidden): "))
    print("Created .env. Save DATA_KEY and INDEX_KEY in your password manager.")
