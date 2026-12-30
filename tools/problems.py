"""Works out why a service failed.

problems.json lists every cause and its fix. Only the short code is saved,
because a service's own message could contain private details.
"""

import json
import re
from pathlib import Path

import psycopg

PROBLEMS = json.loads(Path(__file__).with_name("problems.json").read_text())


def cause(code):
    return PROBLEMS[code]["cause"]


def database_problem(error):
    """Keep in step with databaseProblem() in src/lib/problems.ts."""
    state, text = getattr(error, "sqlstate", None) or "", str(error).lower()
    if state == "53100" or "size limit" in text:
        return "database.storage"
    if state == "53300" or "too many" in text or "connection slots" in text:
        return "database.connections"
    if state == "53000" or re.search(r"quota|exceeded", text):
        return "database.quota"
    if state in ("28P01", "28000") or "password authentication" in text:
        return "database.password"
    if isinstance(error, psycopg.OperationalError) and (not state or state.startswith(("08", "57"))):
        return "database.unreachable"
    return "database.other"
