import json
from datetime import UTC, date, datetime, timedelta

import pytest

import psycopg

import check_services
import connect_bank
import simplefin
import store
import weekly_sync
from test_store import db, item, save  # noqa: F401 (db is a fixture)
from problems import PROBLEMS, database_problem
from transfers import find_transfers

TODAY = date(2026, 3, 1)


def stamp(day):
    return int(datetime.fromisoformat(day).replace(hour=12, tzinfo=UTC).timestamp())


def feed(account_id="1", name="Main Checking", balance="100.00", transactions=(), conn="C1"):
    return {
        "id": account_id, "conn_id": conn, "name": name, "currency": "USD",
        "balance": balance, "balance-date": stamp("2026-02-28"),
        "transactions": [
            {"id": str(n), "posted": stamp(day), "amount": amount, "description": text, **extra}
            for n, (day, amount, text, extra) in enumerate(transactions)
        ],
    }


@pytest.fixture
def bank(db, monkeypatch):  # noqa: F811
    """A pretend SimpleFIN. Set bank["Me"] to a reply or an error."""
    db.commit()
    replies = {}

    def fake(url, start, end):
        replies.setdefault("windows", []).append((start, end))
        reply = replies[url]
        if isinstance(reply, Exception):
            raise reply
        return {"errlist": [], "connections": [{"conn_id": "C1", "org_name": "Test Bank"}], **reply}

    monkeypatch.setattr(simplefin, "_fetch_window", fake)
    monkeypatch.setenv("SIMPLEFIN_CONNECTIONS", json.dumps({"Me": "Me"}))
    return replies


def rows(query):
    with store.connect() as connection:
        return connection.execute(query).fetchall()


def test_repeat_runs_add_nothing_and_pending_is_skipped(bank):
    bank["Me"] = {"accounts": [feed(transactions=[
        ("2026-02-20", "-12.34", "CORNER PANTRY", {}),
        ("2026-02-27", "-99.00", "HOLD", {"pending": True}),
    ])]}
    assert weekly_sync.run(TODAY) == "success"
    assert weekly_sync.run(TODAY) == "success"
    with store.connect() as connection:
        saved = store.load_transactions(connection)
    assert [(t["cents"], t["category"]) for t in saved] == [(-1234, "Groceries")]
    assert [(r["added"], r["updated"]) for r in rows("SELECT * FROM sync_runs ORDER BY run_id")] == [(1, 0), (0, 1)]


def test_an_account_added_later_gets_its_full_history(bank):
    earliest = TODAY - timedelta(days=weekly_sync.FIRST_RUN_DAYS)
    bank["Me"] = {"accounts": [feed("1")]}
    weekly_sync.run(TODAY)
    bank["windows"].clear()
    weekly_sync.run(TODAY)
    assert min(start for start, _ in bank["windows"]) > earliest  # normal weeks stay short
    bank["windows"].clear()
    bank["Me"] = {"accounts": [feed("1"), feed("2", "New Card")]}
    weekly_sync.run(TODAY)
    assert min(start for start, _ in bank["windows"]) == earliest


def test_failure_keeps_the_last_balance_and_flags_the_account(bank):
    bank["Me"] = {"accounts": [feed()]}
    weekly_sync.run(TODAY)
    before = rows("SELECT * FROM balances")
    bank["Me"] = simplefin.FeedError("simplefin.unreachable")
    assert weekly_sync.run(TODAY) == "failed"
    assert rows("SELECT * FROM balances") == before
    assert rows("SELECT last_error FROM accounts")[0]["last_error"] == "SimpleFIN could not be reached"


def test_missing_account_is_flagged_and_bank_text_is_not_saved(bank):
    bank["Me"] = {"accounts": [feed("1"), feed("2", "Old Savings")]}
    weekly_sync.run(TODAY)
    bank["Me"] = {
        "accounts": [feed("1")],
        "errlist": [{"code": "con.auth", "msg": "PRIVATE for Jane", "conn_id": "C1"}],
    }
    assert weekly_sync.run(TODAY) == "partial"
    assert {r["last_error"] for r in rows("SELECT last_error FROM accounts")} == {
        "The bank needs you to sign in again on SimpleFIN",
        "This account is missing from the bank feed",
    }


def test_one_person_failing_does_not_stop_the_other(bank, monkeypatch):
    monkeypatch.setenv("SIMPLEFIN_CONNECTIONS", json.dumps({"Me": "Me", "Partner": "Partner"}))
    bank["Me"] = RuntimeError("surprise")
    bank["Partner"] = {"accounts": [feed()]}
    assert weekly_sync.run(TODAY) == "partial"
    assert [r["owner"] for r in rows("SELECT owner FROM accounts")] == ["Partner"]


def test_feed_continues_after_the_csv(bank):
    with store.connect() as connection:
        save(connection, [item(-500, day=10)])  # CSV ends January 10
        account_id = store.account_id_for("Me", "Checking")
        connect_bank.link_account(connection, account_id, weekly_sync.feed_key("Me", feed()))
    bank["Me"] = {"accounts": [feed(transactions=[
        ("2026-01-10", "-5.00", "SAME AS CSV", {}), ("2026-01-11", "-6.00", "NEW", {}),
    ])]}
    weekly_sync.run(TODAY)
    with store.connect() as connection:
        assert [t["cents"] for t in store.load_transactions(connection)] == [-500, -600]
    assert len(rows("SELECT * FROM accounts")) == 1


def test_investments_save_a_balance_but_no_spending(bank):
    bank["Me"] = {"accounts": [
        feed("1", "Roth IRA", "5000.00", [("2026-02-20", "-900.00", "BUY SHARES", {})]),
        feed("2", "Car Loan", "8000.00"),
    ]}
    weekly_sync.run(TODAY)
    assert rows("SELECT * FROM transactions") == []
    kinds = {r["kind"]: r for r in rows("SELECT * FROM accounts JOIN balances USING (account_id)")}
    loan = kinds["loan"]
    context = f"balances.balance:{loan['account_id']}:{loan['as_of']}"
    assert store.decrypt(loan["balance_enc"], context) == "-800000"
    assert "investment" in kinds


def test_long_gaps_are_fetched_in_allowed_pieces(bank):
    bank["url"] = {"accounts": []}
    simplefin.fetch("url", date(2025, 6, 1), TODAY)
    windows = bank["windows"]
    assert all((end - start).days <= simplefin.MAX_DAYS for start, end in windows)
    assert windows[0][0] == date(2025, 6, 1) and windows[-1][1] == date(2026, 3, 2)
    assert all(a[1] == b[0] for a, b in zip(windows, windows[1:]))


def move(name, account, cents, day, category, text=""):
    return {"transaction_id": name, "account_id": account, "cents": cents,
            "posted_on": date(2026, 1, day), "category": category, "description": text}


def test_transfers_are_paired_and_doubtful_ones_left_for_you():
    matched, unclear = find_transfers([
        move("card out", "checking", -5000, 5, "Credit Card Payments"),
        move("card in", "card", 5000, 7, "Credit Card Payments"),
        move("zelle out", "mine", -2000, 5, "Transfers", "ZELLE PAYMENT TO"),
        move("zelle in", "theirs", 2000, 5, "Transfers", "ZELLE PAYMENT FROM"),
        move("maybe out", "checking", -700, 5, "Transfers", "VENMO"),
        move("maybe in", "savings", 700, 6, "Uncategorized", "DEPOSIT"),
        move("too late", "savings", 5000, 20, "Transfers", "TRANSFER"),
        move("paycheck", "savings", 2000, 5, "Income", "PAYROLL"),
        move("purchase", "checking", -300, 5, "Shopping", "TARGET"),
        move("refund", "card", 300, 5, "Shopping", "GAP"),
    ])
    assert matched == {"card out", "card in", "zelle out", "zelle in"}
    assert unclear == {"maybe out", "maybe in"}


def test_errors_never_reveal_the_access_url(monkeypatch):
    def fail(*args, **kwargs):
        raise simplefin.requests.ConnectionError("https://user:secret@bank")
    monkeypatch.setattr(simplefin.requests, "request", fail)
    with pytest.raises(simplefin.FeedError) as error:
        simplefin.fetch("https://user:secret@example.com/simplefin", date(2026, 2, 1), TODAY)
    assert "secret" not in str(error.value) and error.value.__suppress_context__


def test_connections_are_saved_privately(tmp_path):
    path = tmp_path / ".env"
    path.write_text("DATA_KEY=keep\n")
    connect_bank.save_connection("Me", "https://u:p@x/a", path)
    connect_bank.save_connection("Partner", "https://u:p%40@y/b", path)
    values = connect_bank.dotenv_values(path)
    assert values["DATA_KEY"] == "keep"
    assert json.loads(values["SIMPLEFIN_CONNECTIONS"]) == {"Me": "https://u:p@x/a", "Partner": "https://u:p%40@y/b"}
    assert path.stat().st_mode & 0o777 == 0o600


def problems_now(limit_mb="1024"):
    import os
    os.environ["DATABASE_LIMIT_MB"] = limit_mb
    try:
        return check_services.check_database()
    finally:
        del os.environ["DATABASE_LIMIT_MB"]


@pytest.mark.parametrize("status, code", [
    (402, "simplefin.payment"), (403, "simplefin.access"), (429, "simplefin.limit"), (503, "simplefin.unreachable"),
])
def test_simplefin_failures_are_recorded_with_a_cause(db, monkeypatch, status, code):  # noqa: F811
    db.commit()
    response = simplefin.requests.Response()
    response.status_code = status
    monkeypatch.setattr(simplefin.requests, "request", lambda *a, **k: response)
    monkeypatch.setenv("SIMPLEFIN_CONNECTIONS", json.dumps({"Me": "https://u:p@example.com/x"}))
    assert weekly_sync.run(TODAY) == "failed"
    assert problems_now() == [code]


def test_simplefin_warnings_are_understood(bank):
    bank["Me"] = {"accounts": [feed()], "errlist": [
        {"code": "gen.api", "msg": "Requested date range exceeds recommended range"}]}
    assert weekly_sync.run(TODAY) == "success"
    bank["Me"]["errlist"] = [{"code": "gen.api", "msg": "You have exceeded the request limit"}]
    assert weekly_sync.run(TODAY) == "partial"
    assert problems_now() == ["simplefin.limit"]


@pytest.mark.parametrize("state, message, code", [
    ("53000", "any text", "database.quota"),
    ("53100", "disk full", "database.storage"),
    ("XX000", "could not extend file because project size limit (1024 MB) has been exceeded", "database.storage"),
    ("53300", "remaining connection slots are reserved", "database.connections"),
    ("42P01", "missing table", "database.other"),
])
def test_database_failures_are_recognized(db, state, message, code):  # noqa: F811
    with pytest.raises(psycopg.Error) as error:
        db.execute(f"DO $$ BEGIN RAISE EXCEPTION '{message}' USING ERRCODE = '{state}'; END $$")
    assert database_problem(error.value) == code


def test_storage_warnings_and_stuck_or_missed_updates(bank):
    bank["Me"] = {"accounts": [feed()]}
    weekly_sync.run(TODAY)
    assert problems_now() == []
    size = rows("SELECT pg_database_size(current_database()) / 1048576.0 AS mb")[0]["mb"]
    assert problems_now(str(int(float(size) / 0.9))) == ["database.storage_soon"]
    assert problems_now("1") == ["database.storage"]
    with store.connect() as connection:
        connection.execute("UPDATE sync_runs SET started_at = now() - INTERVAL '11 days'")
    assert problems_now() == ["update.missed"]
    with store.connect() as connection:
        connection.execute("INSERT INTO sync_runs (started_at) VALUES (now() - INTERVAL '1 hour')")
    assert problems_now() == ["update.stopped"]


def test_an_unreachable_database_is_reported_not_crashed(monkeypatch, capsys):
    monkeypatch.setenv("DATABASE_URL", "postgresql://127.0.0.1:1/none")
    assert check_services.check_database() == []  # this Mac's own, just switched off
    monkeypatch.setenv("DATABASE_URL", "postgresql://0.0.0.0:1/none")
    monkeypatch.setenv("SIMPLEFIN_CONNECTIONS", "{}")
    assert check_services.check_database() == ["database.unreachable"]
    assert weekly_sync.main() is True
    assert "could not be reached" in capsys.readouterr().out


@pytest.mark.parametrize("status, header, code", [
    (200, "", []), (402, "DEPLOYMENT_DISABLED", ["site.paused"]), (500, "", ["site.down"]),
])
def test_site_check(monkeypatch, status, header, code):
    response = simplefin.requests.Response()
    response.status_code = status
    response.headers["x-vercel-error"] = header
    monkeypatch.setattr(check_services.requests, "get", lambda *a, **k: response)
    assert check_services.check_site("https://example.com") == code
    assert check_services.check_site("http://localhost:3000") == []


def test_every_problem_has_a_cause_and_a_fix():
    assert all(p["service"] and p["cause"] and p["fix"] for p in PROBLEMS.values())
