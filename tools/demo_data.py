"""Fill a separate database with a made-up couple, for testing the lock.

It erases everything first, so it refuses to touch any database that isn't
named finance_demo. The public demo doesn't use this: see src/lib/sample.ts.
"""

import json
import os
import random
from datetime import date, timedelta

import psycopg

import store
from cleaning import merchant_text
from crypto import encrypt, private_id
from transfers import mark_transfers

DEMO_URL = "postgresql:///finance_demo"


def reset():
    if os.environ.get("DATABASE_URL") != DEMO_URL:
        raise SystemExit("Demo data only goes into finance_demo.")
    with psycopg.connect("postgresql:///postgres", autocommit=True) as admin:
        if not admin.execute("SELECT 1 FROM pg_database WHERE datname = 'finance_demo'").fetchone():
            admin.execute("CREATE DATABASE finance_demo")
    db = store.connect()
    assert db.info.dbname == "finance_demo"
    db.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
    store.create_tables(db)
    return db


def build(db, today, dice):
    accounts = {}
    for owner, name, bank, kind in [
        ("Alex", "Everyday Checking", "Harbor Bank", "checking"),
        ("Alex", "Rainy Day Savings", "Harbor Bank", "savings"),
        ("Alex", "Brokerage", "Northstar", "investment"),
        ("Alex", "Student Loan", "Ed Servicing", "loan"),
        ("Sam", "Checking", "Valley Credit Union", "checking"),
        ("Sam", "Travel Card", "Meridian", "credit card"),
        ("Sam", "Retirement 401(k)", "Fieldstone", "investment"),
    ]:
        account_id = store.save_account(db, owner, name, bank, kind)
        db.execute(
            "UPDATE accounts SET feed_key = %s, last_success_at = %s WHERE account_id = %s",
            (private_id("feed", account_id), today - timedelta(days=2), account_id),
        )
        accounts[name] = account_id
    db.execute(
        "UPDATE accounts SET last_success_at = %s, last_error = %s WHERE account_id = %s",
        (today - timedelta(days=16), "The bank needs you to sign in again on SimpleFIN", accounts["Brokerage"]),
    )
    db.execute("UPDATE accounts SET needs_review = TRUE WHERE account_id = %s", (accounts["Retirement 401(k)"],))

    entries = {name: [] for name in accounts}

    def add(name, day, dollars, description):
        if day <= today - timedelta(days=2):
            entries[name].append(
                {"posted_on": day, "cents": round(dollars * 100), "description": description}
            )

    first = (today.replace(day=1) - timedelta(days=400)).replace(day=1)
    month = first
    while month <= today:
        def on(day, month=month):
            return month + timedelta(days=day - 1)

        for day in (1, 15):
            add("Everyday Checking", on(day), 2450, "HARBORLIGHT DESIGN PAYROLL")
            add("Checking", on(day), 2180, "VALLEY HEALTH DIRECT DEP")
        add("Everyday Checking", on(2), -1150, "OAKRIDGE APARTMENTS")
        add("Checking", on(2), -600, "ZELLE PAYMENT TO ALEX")
        add("Everyday Checking", on(3), 600, "ZELLE PAYMENT FROM SAM")
        saving = dice.choice([200, 300, 300, 400])
        add("Everyday Checking", on(5), -saving, "ONLINE TRANSFER TO SAV")
        add("Rainy Day Savings", on(5), saving, "ONLINE TRANSFER FROM CHK")
        add("Everyday Checking", on(6), -250, "NORTHSTAR INVEST TRANSFER")
        add("Everyday Checking", on(9), -142.18, "SHIELD AUTO INSURANCE")
        add("Everyday Checking", on(12), -31, "FOUNDRY GYM")
        add("Everyday Checking", on(14), -210, "STUDENT LOAN PAYMENT")
        # The latest charge is higher, to show a price rise
        newest = on(4) + timedelta(days=31) > today - timedelta(days=2)
        add("Travel Card", on(4), -19.99 if newest else -17.99, "NETFLIX")
        add("Checking", on(18), -dice.uniform(62, 128), "CITY POWER AND LIGHT")
        add("Travel Card", on(4), -11.99, "SPOTIFY")
        for name, words, low, high, times in [
            ("Everyday Checking", ["GREENLEAF MARKET", "CORNER PANTRY"], 38, 120, 4),
            ("Checking", ["SUMMIT FUEL", "WAREHOUSE GAS"], 34, 58, 3),
            ("Travel Card", ["NOODLE EXPRESS", "TACO CART"], 14, 46, 5),
            ("Travel Card", ["AMAZON", "TARGET"], 16, 140, 4),
            ("Travel Card", ["LANTERN BISTRO"], 48, 110, 2),
        ]:
            for _ in range(times):
                add(name, on(dice.randint(1, 27)), -round(dice.uniform(low, high), 2), dice.choice(words))
        spent = -sum(t["cents"] for t in entries["Travel Card"]
                     if t["cents"] < 0 and t["posted_on"].replace(day=1) == month) / 100
        add("Checking", on(24), -round(spent, 2), "MERIDIAN E-PAYMENT")
        add("Travel Card", on(25), round(spent, 2), "PAYMENT THANK YOU")
        month = (month + timedelta(days=32)).replace(day=1)

    # A trip paid for out of savings, a tax refund, and things to sort out
    trip = (today - timedelta(days=150)).replace(day=10)
    add("Travel Card", trip, -1284.60, "BLUEBIRD AIR")
    add("Everyday Checking", trip + timedelta(days=1), 1500, "ONLINE TRANSFER FROM SAV")
    add("Rainy Day Savings", trip + timedelta(days=1), -1500, "ONLINE TRANSFER TO CHK")
    for years in (0, 1):
        add("Travel Card", today - timedelta(days=40 + 365 * years), -89, "TRAILHEAD MEMBERSHIP")
    add("Checking", (today - timedelta(days=260)), 812, "TREASURY TAX REF")
    add("Travel Card", today - timedelta(days=9), -64.20, "BLUE HERON POTTERY")
    add("Travel Card", today - timedelta(days=17), -38.75, "MAPLE ST HARDWARE")
    add("Checking", today - timedelta(days=20), -175, "VENMO PAYMENT")
    add("Rainy Day Savings", today - timedelta(days=19), 175, "MOBILE DEPOSIT")

    for name, items in entries.items():
        account_id = accounts[name]
        store.save_transactions(db, account_id, items, store.csv_transaction_ids(account_id, items))

    # As if Alex had already told the site what the rent is
    db.execute(
        """
        INSERT INTO merchant_fixes (merchant_key, category)
        SELECT DISTINCT merchant_key, 'Rent & Housing' FROM transactions WHERE merchant_key = %s
        """,
        (private_id("merchant", merchant_text("OAKRIDGE APARTMENTS")),),
    )

    latest = today - timedelta(days=2)
    ending = {"Everyday Checking": 6420, "Rainy Day Savings": 14250, "Checking": 4875,
              "Travel Card": -1130, "Brokerage": 23900, "Retirement 401(k)": 58200, "Student Loan": -11800}
    growth = {"Everyday Checking": 22, "Rainy Day Savings": 65, "Checking": 14, "Travel Card": 0,
              "Brokerage": 160, "Retirement 401(k)": 330, "Student Loan": 46}
    wobble = {"Brokerage": 450, "Retirement 401(k)": 800, "Everyday Checking": 380, "Checking": 260, "Travel Card": 300}
    for name, value in ending.items():
        for week in range(30):
            if name == "Brokerage" and week < 2:
                continue  # its connection is broken
            noise = dice.uniform(-1, 1) * wobble.get(name, 0) if week else 0
            store.save_balance(db, accounts[name], latest - timedelta(weeks=week),
                               round((value - growth[name] * week + noise) * 100))

    for number, (owner, name, kind, debt, value, age) in enumerate([
        (None, "Family car", "vehicle", False, 17500, 120),
        (None, "Car loan", "loan", True, 6900, 20),
        ("Sam", "Piano", "other", False, 3200, 60),
    ]):
        item_id = f"demo-{number}"
        as_of = today - timedelta(days=age)
        db.execute(
            "INSERT INTO manual_items (item_id, owner, name_enc, kind, is_debt) VALUES (%s, %s, %s, %s, %s)",
            (item_id, owner, encrypt(name, f"manual_items.name:{item_id}"), kind, debt),
        )
        db.execute(
            "INSERT INTO manual_values VALUES (%s, %s, %s)",
            (item_id, as_of, encrypt(value * 100, f"manual_values.value:{item_id}:{as_of}")),
        )
    for owner, category, dollars in [
        (None, "Groceries", 400), (None, "Restaurants", 150), (None, "Shopping", 350), (None, "Gas", 150),
        ("Alex", "Groceries", 400), ("Sam", "Take Out", 180),
    ]:
        budget_id = json.dumps([owner, category], separators=(",", ":"))
        db.execute(
            "INSERT INTO budgets VALUES (%s, %s, %s, %s)",
            (budget_id, owner, category, encrypt(dollars * 100, f"budgets.amount:{budget_id}")),
        )
    db.execute(
        "INSERT INTO manual_bills VALUES ('demo-bill', NULL, %s, %s, 28, FALSE)",
        (encrypt("Dog walker", "manual_bills.name:demo-bill"), encrypt(12000, "manual_bills.amount:demo-bill")),
    )
    for weeks, status, added, codes in [
        (3, "success", 14, []), (2, "failed", 0, ["simplefin.unreachable"]),
        (1, "success", 23, []), (0, "partial", 11, ["simplefin.bank_login"]),
    ]:
        when = latest - timedelta(weeks=weeks)
        db.execute(
            "INSERT INTO sync_runs (started_at, finished_at, status, added, problems) VALUES (%s, %s, %s, %s, %s)",
            (when, when, status, added, codes),
        )
    mark_transfers(db, store.load_transactions(db))


if __name__ == "__main__":
    with reset() as database:
        build(database, date.today(), random.Random(7))
        total = database.execute("SELECT count(*) AS n FROM transactions").fetchone()["n"]
    print(f"Demo ready: {total} made-up transactions")
