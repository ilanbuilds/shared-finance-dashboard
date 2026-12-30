"""Finds money moved between your own accounts, so it isn't counted twice."""

from categories import CATEGORIES

MAX_DAYS_APART = 5
TRANSFER_WORDS = ("TRANSFER", "ZELLE", "VENMO", "PAYMENT", "XFER", "MONEYLINK")


def _looks_like_transfer(item):
    return (
        CATEGORIES[item["category"]] == "transfer"
        or item["category"] in ("Transfers", "Credit Card Payments")
        or any(word in item["description"] for word in TRANSFER_WORDS)
    )


def find_transfers(transactions):
    """Return (matched IDs, unclear IDs).

    A match is money leaving one account and the same amount arriving in
    another within a few days. If both sides look like a transfer it is
    counted as one. If only one side does, it is left for you to decide.
    """
    arriving = {}
    for item in transactions:
        if item["cents"] > 0 and item["category"] != "Income":
            arriving.setdefault(item["cents"], []).append(item)

    pairs = []
    for out in transactions:
        if out["cents"] >= 0:
            continue
        for into in arriving.get(-out["cents"], []):
            days = abs((into["posted_on"] - out["posted_on"]).days)
            if into["account_id"] != out["account_id"] and days <= MAX_DAYS_APART:
                signs = _looks_like_transfer(out) + _looks_like_transfer(into)
                if signs:
                    pairs.append((-signs, days, out["transaction_id"], into["transaction_id"]))

    matched, unclear, used = set(), set(), set()
    # Strongest and closest pairs first; each transaction is used only once
    for signs, _, out_id, into_id in sorted(pairs):
        if out_id in used or into_id in used:
            continue
        used |= {out_id, into_id}
        (matched if signs == -2 else unclear).update((out_id, into_id))
    return matched, unclear


def mark_transfers(db, transactions):
    matched, unclear = find_transfers(transactions)
    db.execute(
        """
        UPDATE transactions SET
            internal_transfer = transaction_id = ANY(%(matched)s),
            transfer_unclear = transaction_id = ANY(%(unclear)s)
        WHERE internal_transfer <> (transaction_id = ANY(%(matched)s))
           OR transfer_unclear <> (transaction_id = ANY(%(unclear)s))
        """,
        {"matched": list(matched), "unclear": list(unclear)},
    )
