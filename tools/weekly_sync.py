"""The weekly update: fetch, redact, categorize, encrypt and save.

Safe to run at any time, as often as SimpleFIN's daily limit allows.

Example, from the project folder:
    python tools/weekly_sync.py
"""

import json
from datetime import date, timedelta

import psycopg

import settings
import simplefin
import store
from crypto import private_id
from problems import cause, database_problem
from transfers import mark_transfers

OVERLAP_DAYS = 7  # re-read the last week, in case something posted late
FIRST_RUN_DAYS = 89  # how far back to look for a newly connected account

# These hold money rather than spend it. Only their balance is saved, so
# buying a stock or paying interest doesn't show up as spending.
BALANCE_ONLY = ("investment", "loan")


def feed_key(owner, account):
    return private_id("feed", owner, account["conn_id"], account["id"])


def guess_kind(account):
    """SimpleFIN doesn't say what type an account is, so guess from its name."""
    name = account["name"].upper()
    for kind, words in {
        "loan": ("LOAN", "MORTGAGE"),
        "investment": ("BROKERAGE", "INVEST", "IRA", "401", "ROTH"),
        "credit card": ("CARD", "VISA", "MASTERCARD"),
        "savings": ("SAVING",),
    }.items():
        if any(word in name for word in words):
            return kind
    return "checking"


def start_date(db, owner, today):
    """Go back to the least recently updated account, plus the overlap."""
    rows = db.execute(
        """
        SELECT last_success_at::date AS last, feed_from FROM accounts
        WHERE owner = %s AND active AND feed_key IS NOT NULL
        """,
        (owner,),
    ).fetchall()
    earliest = today - timedelta(days=FIRST_RUN_DAYS)
    starts = [
        row["last"] - timedelta(days=OVERLAP_DAYS) if row["last"]
        else row["feed_from"] or earliest
        for row in rows
    ]
    # Always re-read at least the last week, even if a clock was wrong
    return min([*starts, today - timedelta(days=OVERLAP_DAYS)]) if starts else earliest


def find_or_add_account(db, owner, feed):
    key = feed_key(owner, feed)
    row = db.execute("SELECT * FROM accounts WHERE feed_key = %s", (key,)).fetchone()
    if row:
        return row
    # Including the key keeps two accounts with the same name separate
    account_id = private_id("feed-account", key)
    store.save_account(db, owner, feed["name"], feed["institution"], guess_kind(feed), account_id)
    return db.execute(
        "UPDATE accounts SET feed_key = %s, needs_review = TRUE WHERE account_id = %s RETURNING *",
        (key, account_id),
    ).fetchone()


def save_feed_account(db, account, feed):
    account_id = account["account_id"]
    if feed["currency"] != "USD":
        raise simplefin.FeedError("simplefin.currency")

    # Banks usually report debt as negative, but some loans come as positive
    balance = -abs(feed["balance"]) if account["kind"] == "loan" else feed["balance"]
    store.save_balance(db, account_id, feed["balance_on"], balance)

    wanted = [
        t for t in feed["transactions"]
        if account["kind"] not in BALANCE_ONLY
        and (account["feed_from"] is None or t["posted_on"] >= account["feed_from"])
    ]
    ids = [private_id("feed-transaction", account_id, t["feed_id"]) for t in wanted]
    return store.save_transactions(db, account_id, wanted, ids)


def error_code(error):
    """Match SimpleFIN's error to a code in problems.json, or None if harmless.

    Its message may be private, so it is read here but never saved or printed.
    """
    code, message = str(error.get("code", "")), str(error.get("msg", "")).lower()
    if code.startswith("con.auth"):
        return "simplefin.bank_login"
    if code.startswith("con"):
        return "simplefin.bank"
    if code.startswith("act"):
        return "simplefin.account"
    if code.startswith("gen.auth"):
        return "simplefin.access"
    if "date range" in message:
        return None  # advice about request size, nothing failed
    if "request" in message and any(word in message for word in ("limit", "quota", "too many", "exceed")):
        return "simplefin.limit"
    return "simplefin.other"


def update_owner(db, owner, access_url, today):
    """Update one person's accounts. Returns (added, updated, problem codes)."""
    start, earliest = start_date(db, owner, today), today - timedelta(days=FIRST_RUN_DAYS)
    feeds, errors = simplefin.fetch(access_url, start, today)
    if start > earliest:
        known = {row["feed_key"] for row in db.execute("SELECT feed_key FROM accounts WHERE owner = %s", (owner,))}
        if any(feed_key(owner, feed) not in known for feed in feeds):
            # A newly added account needs its history, not just the last week
            feeds, errors = simplefin.fetch(access_url, earliest, today)
    errors = [{**e, "problem": error_code(e)} for e in errors if error_code(e)]
    added = updated = 0
    seen, problems = set(), {}

    for feed in feeds:
        account = find_or_add_account(db, owner, feed)
        account_id = account["account_id"]
        seen.add(account_id)
        if not account["active"]:
            continue
        related = [
            e for e in errors
            if e.get("account_id") == feed["id"]
            or (not e.get("account_id") and e.get("conn_id") == feed["conn_id"])
        ]
        if related:
            problems[account_id] = related[0]["problem"]
        try:
            with db.transaction():  # one bad account doesn't undo the others
                new, old = save_feed_account(db, account, feed)
            added, updated = added + new, updated + old
        except simplefin.FeedError as error:
            problems[account_id] = error.code
        if account_id not in problems:
            db.execute(
                "UPDATE accounts SET last_success_at = now(), last_error = NULL WHERE account_id = %s",
                (account_id,),
            )

    # An account that vanished from the feed keeps its last balance and is flagged
    for row in db.execute(
        "SELECT account_id FROM accounts WHERE owner = %s AND active AND feed_key IS NOT NULL",
        (owner,),
    ).fetchall():
        if row["account_id"] not in seen:
            problems[row["account_id"]] = "simplefin.missing"

    for account_id, code in problems.items():
        db.execute("UPDATE accounts SET last_error = %s WHERE account_id = %s", (cause(code), account_id))
    return added, updated, {*problems.values(), *(e["problem"] for e in errors)}


def run(today=None):
    """Update everyone. Returns the overall status."""
    today = today or date.today()
    connections = json.loads(settings.get("SIMPLEFIN_CONNECTIONS"))
    settings.personal_names()  # stop before fetching if names can't be redacted

    with store.connect() as db:
        run_id = db.execute("INSERT INTO sync_runs DEFAULT VALUES RETURNING run_id").fetchone()["run_id"]
        db.commit()

        added = updated = 0
        results, problems = [], set()
        for owner, access_url in connections.items():
            # Each person is saved separately, so one failure doesn't affect the other
            try:
                with db.transaction():
                    new, old, found = update_owner(db, owner, access_url, today)
                added, updated = added + new, updated + old
                problems |= found
                results.append("partial" if found else "success")
            except Exception as error:
                if isinstance(error, simplefin.FeedError):
                    code = error.code
                elif isinstance(error, psycopg.Error):
                    code = database_problem(error)
                else:
                    code = "update.other"
                problems.add(code)
                # Only the type is printed: the details could contain bank data
                print(f"Update failed for one person: {code} ({type(error).__name__})")
                db.execute(
                    "UPDATE accounts SET last_error = %s WHERE owner = %s AND active AND feed_key IS NOT NULL",
                    (cause(code), owner),
                )
                db.commit()
                results.append("failed")

        mark_transfers(db, store.load_transactions(db))
        if len(set(results)) == 1:
            status = results[0]
        else:
            status = "partial"
        db.execute(
            """
            UPDATE sync_runs SET finished_at = now(), status = %s, added = %s, updated = %s,
                problems = %s
            WHERE run_id = %s
            """,
            (status, added, updated, sorted(problems), run_id),
        )

    print(f"{status}: {added} added, {updated} already saved")
    return status


def main():
    try:
        return run() == "failed"
    except psycopg.Error as error:
        # The database can't record its own failure, so the log has to. The
        # site and check_services.py notice it separately.
        print(f"failed: {cause(database_problem(error))}")
        return True


if __name__ == "__main__":
    raise SystemExit(main())
