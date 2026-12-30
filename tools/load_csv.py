"""Load an original bank CSV into the encrypted database.

Private details are redacted in memory, so no cleaned copy is left on disk.
Safe to run repeatedly. The CSV should contain whole days.

Example, from the project folder:
    python tools/load_csv.py statement.csv \
        --owner Me --name "Checking" --institution "Harbor Bank" --kind checking
"""

import argparse
import csv
from collections import defaultdict
from datetime import datetime
from decimal import Decimal

import store
from categories import classify

KINDS = ["checking", "savings", "credit card", "investment", "loan"]


def read_bank_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)
        missing = {"Posting Date", "Description", "Amount"} - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"CSV is missing columns: {sorted(missing)}")
        return [
            {
                "posted_on": datetime.strptime(row["Posting Date"], "%m/%d/%Y").date(),
                # Decimal keeps money exact; ordinary decimals can be off by a hair
                "cents": int(Decimal(row["Amount"].replace(",", "")) * 100),
                "description": row["Description"],
            }
            for row in reader
        ]


def summarize(transactions):
    totals = defaultdict(int)
    for item in transactions:
        totals[classify(item["category"], item["cents"])] += item["cents"]
        totals["net cash flow"] += item["cents"]
    return dict(totals)


def main():
    parser = argparse.ArgumentParser(description="Load a bank CSV into the database.")
    parser.add_argument("csv_file")
    parser.add_argument("--owner", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--institution", required=True)
    parser.add_argument("--kind", required=True, choices=KINDS)
    args = parser.parse_args()

    transactions = read_bank_csv(args.csv_file)
    # Saves everything, or nothing if any row fails
    with store.connect() as db:
        store.create_tables(db)
        account_id = store.save_account(db, args.owner, args.name, args.institution, args.kind)
        ids = store.csv_transaction_ids(account_id, transactions)
        added, updated = store.save_transactions(db, account_id, transactions, ids)
        saved = [t for t in store.load_transactions(db) if t["account_id"] == account_id]

    print(f"{added} added, {updated} already saved")
    for label, cents in sorted(summarize(saved).items()):
        print(f"  {label:14} {cents / 100:>12,.2f}")


if __name__ == "__main__":
    main()
