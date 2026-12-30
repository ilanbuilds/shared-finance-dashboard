"""Save the site's Google sign-in settings to .env. Safe to run again.

Example, from the project folder:
    python tools/setup_sign_in.py
"""

import getpass

from dotenv import dotenv_values, set_key

from settings import ENV_PATH
from setup_env import new_key

LOCAL_URL = "http://localhost:3000"


def save(emails, client_id, client_secret, path=ENV_PATH):
    emails = [email.strip().lower() for email in emails if email.strip()]
    if not emails or not all("@" in email for email in emails):
        raise SystemExit("Enter full email addresses. Nothing was changed.")
    if not client_id.strip().endswith(".apps.googleusercontent.com"):
        raise SystemExit("The client ID should end in .apps.googleusercontent.com. Nothing was changed.")
    client_secret = client_secret.strip()
    if not client_secret:
        raise SystemExit("The client secret was empty. Nothing was changed.")
    # Hidden typing shows nothing, so it's easy to paste twice
    half = len(client_secret) // 2
    if client_secret[:half] == client_secret[half:]:
        client_secret = client_secret[:half]

    values = {
        "ALLOWED_EMAILS": ",".join(emails),
        "GOOGLE_CLIENT_ID": client_id.strip(),
        "GOOGLE_CLIENT_SECRET": client_secret,
        "BETTER_AUTH_URL": LOCAL_URL,
        # Signs the sign-in cookies. Kept if it already exists.
        "BETTER_AUTH_SECRET": dotenv_values(path).get("BETTER_AUTH_SECRET") or new_key(),
    }
    for name, value in values.items():
        set_key(path, name, value, quote_mode="always")
    path.chmod(0o600)


if __name__ == "__main__":
    if not ENV_PATH.exists():
        raise SystemExit("Run python tools/setup_env.py first.")
    first = input("Your Google email: ")
    second = input("Your partner's Google email (Enter to add it later): ")
    client_id = input("Google client ID: ")
    save([first, second], client_id, getpass.getpass("Google client secret (stays blank as you paste): "))
    print("Saved to .env. Only these addresses can sign in.")
