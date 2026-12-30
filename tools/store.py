"""The only file that reads and writes the database from Python."""

from collections import Counter
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

import settings
from categories import CATEGORIES, categorize
from cleaning import merchant_text, sanitize_description
from crypto import decrypt, encrypt, private_id

SCHEMA = Path(__file__).with_name("schema.sql")


def connect(timeout=30):
    return psycopg.connect(settings.get("DATABASE_URL"), row_factory=dict_row, connect_timeout=timeout)


def current_problems(db):
    """Problem codes from problems.json that apply right now."""
    limit = int(settings.optional("DATABASE_LIMIT_MB") or 1024)  # Neon's free plan
    rows = db.execute("SELECT code FROM current_problems(%s) ORDER BY code", (limit,)).fetchall()
    return [row["code"] for row in rows]


def create_tables(db):
    db.execute(SCHEMA.read_text())
    with db.cursor() as cursor:
        cursor.executemany(
            """
            INSERT INTO categories (category, kind) VALUES (%s, %s)
            ON CONFLICT (category) DO UPDATE SET kind = excluded.kind
            """,
            list(CATEGORIES.items()),
        )


def account_id_for(owner, name):
    return private_id("account", owner.strip().lower(), name.strip().lower())


def save_account(db, owner, name, institution, kind, account_id=None):
    """Add or update an account and return its ID."""
    account_id = account_id or account_id_for(owner, name)
    db.execute(
        """
        INSERT INTO accounts (account_id, owner, name_enc, institution_enc, kind)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (account_id) DO UPDATE SET
            owner = excluded.owner,
            name_enc = excluded.name_enc,
            institution_enc = excluded.institution_enc,
            kind = excluded.kind
        """,
        (
            account_id,
            owner,
            encrypt(name, f"accounts.name:{account_id}"),
            encrypt(institution, f"accounts.institution:{account_id}"),
            kind,
        ),
    )
    return account_id


def csv_transaction_ids(account_id, transactions):
    """Make IDs for transactions that have no ID from the bank.

    Uses the date, the amount and a counter, so two identical purchases on
    one day stay separate and re-importing the same days adds nothing.
    """
    seen = Counter()
    ids = []
    for transaction in transactions:
        key = (transaction["posted_on"].isoformat(), transaction["cents"])
        seen[key] += 1
        ids.append(private_id("transaction", account_id, *key, seen[key]))
    return ids


def save_transactions(db, account_id, transactions, ids):
    """Redact, categorize, encrypt and save. Returns (added, updated).

    Each transaction needs posted_on (a date), cents and the original
    description. The original is used here in memory and never saved.
    """
    names = settings.personal_names()
    added = 0
    for transaction_id, transaction in zip(ids, transactions, strict=True):
        description = sanitize_description(transaction["description"], names)
        result = db.execute(
            """
            INSERT INTO transactions
                (transaction_id, account_id, posted_on, amount_enc,
                 description_enc, merchant_key, category)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (transaction_id) DO UPDATE SET
                posted_on = excluded.posted_on,
                amount_enc = excluded.amount_enc,
                description_enc = excluded.description_enc,
                merchant_key = excluded.merchant_key,
                category = excluded.category,
                updated_at = now()
            -- xmax is 0 only for a newly added row
            RETURNING (xmax = 0) AS is_new
            """,
            (
                transaction_id,
                account_id,
                transaction["posted_on"],
                encrypt(transaction["cents"], f"transactions.amount:{transaction_id}"),
                encrypt(description, f"transactions.description:{transaction_id}"),
                private_id("merchant", merchant_text(transaction["description"])),
                categorize(description),
            ),
        ).fetchone()
        added += result["is_new"]
    return added, len(ids) - added


def save_balance(db, account_id, as_of, cents):
    db.execute(
        """
        INSERT INTO balances (account_id, as_of, balance_enc) VALUES (%s, %s, %s)
        ON CONFLICT (account_id, as_of) DO UPDATE SET balance_enc = excluded.balance_enc
        """,
        (account_id, as_of, encrypt(cents, f"balances.balance:{account_id}:{as_of}")),
    )


def load_transactions(db):
    """Return decrypted transactions with any category fixes applied."""
    rows = db.execute(
        """
        SELECT t.transaction_id, t.account_id, a.owner, a.kind AS account_kind, t.posted_on,
               t.amount_enc, t.description_enc, t.merchant_key, t.internal_transfer,
               COALESCE(t.category_override, f.category, t.category) AS category
        FROM transactions t
        JOIN accounts a USING (account_id)
        LEFT JOIN merchant_fixes f USING (merchant_key)
        ORDER BY t.posted_on, t.transaction_id
        """
    ).fetchall()
    for row in rows:
        transaction_id = row["transaction_id"]
        row["cents"] = int(decrypt(row.pop("amount_enc"), f"transactions.amount:{transaction_id}"))
        row["description"] = decrypt(
            row.pop("description_enc"), f"transactions.description:{transaction_id}"
        )
    return rows
