import pytest
from vercel.schedules import get_registered_schedules

import scheduled


def test_runs_every_monday_morning():
    [entry] = [s for s in get_registered_schedules() if s.name == "weekly-update"]
    assert str(entry.cron) == "0 6 * * 1"
    assert entry.timezone == "UTC"


def test_a_failed_update_is_reported_as_failed(monkeypatch):
    monkeypatch.setattr(scheduled.weekly_sync, "main", lambda: True)
    with pytest.raises(RuntimeError, match="Service status"):
        scheduled.weekly_update()
    monkeypatch.setattr(scheduled.weekly_sync, "main", lambda: False)
    scheduled.weekly_update()
