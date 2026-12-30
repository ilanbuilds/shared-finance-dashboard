"""Connect one person's SimpleFIN feed. Run once per person.

Asks for the setup token with hidden typing, saves the lasting access URL to
.env, then asks what each account is.

Example, from the project folder:
    python tools/connect_bank.py --owner Me
"""

import argparse
import getpass
import json
from datetime import date, timedelta

from dotenv import dotenv_values, set_key

import settings
import simplefin
import store
from crypto import decrypt
from load_csv import KINDS
from weekly_sync import feed_key, guess_kind


def save_connection(owner, access_url, path=settings.ENV_PATH):
    saved = dotenv_values(path).get("SIMPLEFIN_CONNECTIONS") or "{}"
    connections = json.loads(saved)
    connections[owner] = access_url
    set_key(path, "SIMPLEFIN_CONNECTIONS", json.dumps(connections), quote_mode="always")
    path.chmod(0o600)


def link_account(db, account_id, key):
    """Continue an account loaded from a CSV, starting the day after it ends."""
    last = db.execute(
        "SELECT max(posted_on) AS day FROM transactions WHERE account_id = %s", (account_id,)
    ).fetchone()["day"]
    db.execute(
        "UPDATE accounts SET feed_key = %s, feed_from = %s WHERE account_id = %s",
        (key, last + timedelta(days=1) if last else None, account_id),
    )


def ask(prompt, options, default):
    while True:
        answer = input(f"  {prompt} [{default}]: ").strip().lower() or default
        if answer in options:
            return answer
        print(f"  Please type one of: {', '.join(options)}")


def main():
    parser = argparse.ArgumentParser(description="Connect a SimpleFIN bank feed.")
    parser.add_argument("--owner", required=True)
    owner = parser.parse_args().owner

    access_url = simplefin.claim(getpass.getpass("SimpleFIN setup token (hidden): "))
    # The token works only once, so save the result before anything can fail
    save_connection(owner, access_url)
    feeds, _ = simplefin.fetch(access_url, date.today() - timedelta(days=1))

    with store.connect() as db:
        store.create_tables(db)
        for feed in feeds:
            key = feed_key(owner, feed)
            print(f"\n{feed['institution']}: {feed['name']}")
            if db.execute("SELECT 1 FROM accounts WHERE feed_key = %s", (key,)).fetchone():
                print("  Already connected")
                continue
            existing = db.execute(
                "SELECT account_id, name_enc FROM accounts WHERE owner = %s AND feed_key IS NULL",
                (owner,),
            ).fetchall()
            for row in existing:
                name = decrypt(row["name_enc"], f"accounts.name:{row['account_id']}")
                if ask(f"Is this the same as your saved account '{name}'? yes/no", ["yes", "no"], "no") == "yes":
                    link_account(db, row["account_id"], key)
                    break
            else:
                kind = ask(f"What is it? {', '.join(KINDS)}", KINDS, guess_kind(feed))
                account_id = store.save_account(
                    db, owner, feed["name"], feed["institution"], kind,
                    store.private_id("feed-account", key),
                )
                db.execute("UPDATE accounts SET feed_key = %s WHERE account_id = %s", (key, account_id))
    print("\nConnected. Now run: python tools/weekly_sync.py")


if __name__ == "__main__":
    main()
