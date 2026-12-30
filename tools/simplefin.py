"""Talks to SimpleFIN, the read-only bank feed.

An access URL contains a username and password, so it must never be printed
or included in an error message.
"""

import base64
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from urllib.parse import unquote, urlsplit

import requests

from problems import cause

MAX_DAYS = 45  # the most SimpleFIN recommends asking for at once


class FeedError(Exception):
    """A problem that is safe to show, with no private details."""

    def __init__(self, code, message=None):
        super().__init__(message or cause(code))
        self.code = code


def _send(method, url, **options):
    try:
        response = requests.request(method, url, timeout=60, **options)
    except requests.RequestException:
        # "from None" hides the original error, which can contain the address
        raise FeedError("simplefin.unreachable") from None
    if response.status_code == 403:
        raise FeedError("simplefin.access")
    if response.status_code == 402:
        raise FeedError("simplefin.payment")
    if response.status_code == 429:
        raise FeedError("simplefin.limit")
    if response.status_code >= 500:
        raise FeedError("simplefin.unreachable")
    if not response.ok:
        raise FeedError("simplefin.other")
    return response


def claim(setup_token):
    """Exchange a one-time setup token for a lasting access URL."""
    try:
        url = base64.b64decode(setup_token.strip(), validate=True).decode()
    except ValueError:
        raise FeedError("simplefin.access", "That is not a valid setup token") from None
    if urlsplit(url).scheme != "https":
        raise FeedError("simplefin.access", "That is not a valid setup token")
    return _send("POST", url).text.strip()


def _cents(text):
    return int((Decimal(text) * 100).to_integral_value())


def _day(timestamp):
    return datetime.fromtimestamp(timestamp, UTC).date()


def _timestamp(day):
    return int(datetime.combine(day, time.min, UTC).timestamp())


def _fetch_window(access_url, start, end):
    parts = urlsplit(access_url)
    if parts.scheme != "https" or not parts.hostname:
        raise FeedError("simplefin.access", "The saved bank feed address is not valid")
    host = parts.hostname + (f":{parts.port}" if parts.port else "")
    response = _send(
        "GET",
        f"https://{host}{parts.path}/accounts",
        auth=(unquote(parts.username or ""), unquote(parts.password or "")),
        params={"version": "2", "start-date": _timestamp(start), "end-date": _timestamp(end)},
    )
    try:
        return response.json()
    except ValueError:
        raise FeedError("simplefin.other") from None


def fetch(access_url, start, today=None):
    """Return (accounts, errors) with everything posted since start."""
    end = (today or date.today()) + timedelta(days=1)
    accounts, errors = {}, []

    # Long gaps are fetched in pieces that fit SimpleFIN's limit
    while start < end:
        stop = min(start + timedelta(days=MAX_DAYS), end)
        reply = _fetch_window(access_url, start, stop)
        errors += [e for e in reply.get("errlist", []) if e not in errors]

        for item in reply.get("accounts", []):
            key = (item.get("conn_id", ""), item["id"])
            account = accounts.setdefault(key, {"conn_id": key[0], "id": key[1], "transactions": {}})
            account["name"] = item["name"]
            account["balance"] = _cents(item["balance"])
            account["balance_on"] = _day(item["balance-date"])
            account["currency"] = item.get("currency", "USD")
            account["institution"] = next(
                (c.get("org_name") or c.get("name") for c in reply.get("connections", [])
                 if c.get("conn_id") == key[0]),
                "Unknown",
            )
            for t in item.get("transactions", []):
                # Pending transactions can change or vanish, so wait for them
                if t.get("pending") or not t.get("posted"):
                    continue
                account["transactions"][t["id"]] = {
                    "feed_id": t["id"],
                    "posted_on": _day(t["posted"]),
                    "cents": _cents(t["amount"]),
                    "description": t.get("description") or t.get("payee") or "No description",
                }
        start = stop

    for account in accounts.values():
        account["transactions"] = list(account["transactions"].values())
    return list(accounts.values()), errors
