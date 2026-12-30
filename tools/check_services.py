"""Checks each service from outside and says what's wrong and what to do.

The site can't warn you when it's down itself, so this runs separately.

    python tools/check_services.py            show the results
    python tools/check_services.py --notify   also show a Mac notification
"""

import argparse
import subprocess
from datetime import datetime

import psycopg
import requests
from psycopg.conninfo import conninfo_to_dict

import settings
import store
from problems import PROBLEMS, database_problem


def check_database():
    """Is it reachable, nearly full, or did the weekly update have a problem?"""
    try:
        with store.connect(timeout=30) as db:
            return store.current_problems(db)
    except psycopg.Error as error:
        code = database_problem(error)
        host = conninfo_to_dict(settings.get("DATABASE_URL")).get("host") or "localhost"
        if code == "database.unreachable" and host in ("localhost", "127.0.0.1"):
            # Before going live the database is on this Mac, where being
            # switched off is normal and has nothing to do with Neon
            print("The database on this Mac is off. Start it with: brew services run postgresql@17")
            return []
        return [code]


def check_site(url):
    if not url.startswith("https://"):
        return []  # not online yet
    try:
        response = requests.get(f"{url}/sign-in", timeout=30)
    except requests.RequestException:
        return ["site.down"]
    if response.status_code == 402 or "DISABLED" in response.headers.get("x-vercel-error", ""):
        return ["site.paused"]
    return [] if response.ok else ["site.down"]


def notify(code):
    problem = PROBLEMS[code]
    # Passed as arguments, so the text can't be run as a command
    script = "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run"
    text = f"{problem['cause']}. {problem['fix']}"
    subprocess.run(["osascript", "-e", script, problem["service"], text], check=False)


def main():
    parser = argparse.ArgumentParser(description="Check each service.")
    parser.add_argument("--notify", action="store_true")
    send = parser.parse_args().notify

    print(f"Checked {datetime.now():%Y-%m-%d %H:%M}")
    codes = check_database() + check_site(settings.optional("BETTER_AUTH_URL"))
    for code in codes:
        problem = PROBLEMS[code]
        print(f"{problem['service']}: {problem['cause']}.\n  What to do: {problem['fix']}")
        if send:
            notify(code)
    if not codes:
        print("No problems found.")
    return bool(codes)


if __name__ == "__main__":
    raise SystemExit(main())
