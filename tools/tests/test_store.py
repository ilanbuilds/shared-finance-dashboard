"""Uses a separate database, finance_dashboard_test, that is wiped each time."""

from datetime import date

import pytest

import store


@pytest.fixture
def db():
    with store.connect() as connection:
        assert connection.info.dbname == "finance_dashboard_test"
        connection.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
        store.create_tables(connection)
        yield connection
        connection.rollback()


def item(cents, description="CORNER PANTRY #1", day=1):
    return {"posted_on": date(2026, 1, day), "cents": cents, "description": description}


def save(db, items):
    account = store.save_account(db, "Me", "Checking", "Bank", "checking")
    return store.save_transactions(db, account, items, store.csv_transaction_ids(account, items))


def test_repeat_and_overlapping_imports_add_nothing_extra(db):
    items = [item(-500), item(-500), item(-900, day=2)]
    assert save(db, items) == (3, 0)
    assert save(db, items) == (0, 3)
    assert save(db, [*items[2:], item(-100, day=3)]) == (1, 1)
    assert len(store.load_transactions(db)) == 4


def test_nothing_private_is_readable_in_the_database(db):
    save(db, [item(-123456, "ZELLE PAYMENT TO SAM EXAMPLE REF99abc1234")])
    tables = db.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
    ).fetchall()
    everything = " ".join(
        str(db.execute(f'SELECT * FROM "{t["table_name"]}"').fetchall()) for t in tables
    )
    for private in ["SAM", "ZELLE", "123456", "Checking", "Bank"]:
        assert private not in everything.replace("'checking'", "")


def test_fixes_win_in_the_right_order_and_survive_updates(db):
    items = [item(-500), item(-900, day=2)]
    save(db, items)
    first, second = store.load_transactions(db)
    assert first["category"] == "Groceries"

    db.execute("INSERT INTO merchant_fixes VALUES (%s, 'Travel')", (first["merchant_key"],))
    db.execute(
        "UPDATE transactions SET category_override = 'Gas' WHERE transaction_id = %s",
        (second["transaction_id"],),
    )
    save(db, [*items, item(-100, day=3)])
    assert [t["category"] for t in store.load_transactions(db)] == ["Travel", "Gas", "Travel"]


def test_unknown_category_is_refused(db):
    save(db, [item(-500)])
    with pytest.raises(store.psycopg.errors.ForeignKeyViolation):
        db.execute("UPDATE transactions SET category_override = 'Typo'")
