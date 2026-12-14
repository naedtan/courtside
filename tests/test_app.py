import sys
import time
import types

import pytest
from fastapi.testclient import TestClient

from app import config, data, slates
from app.main import app

client = TestClient(app)
ROWS = [{"player_id": "1", "name": "A", "team": "BOS", "opp": "WAS", "fpts": 30.0, "floor": 20, "ceiling": 40}]


@pytest.fixture
def fake_model(tmp_path, monkeypatch):
    """Stub project_slate and the data version so no Sleeper data is needed."""
    calls = []

    def project_slate(date, scoring):
        calls.append((date, scoring))
        return ROWS

    monkeypatch.setitem(sys.modules, "project", types.SimpleNamespace(project_slate=project_slate))
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(data, "has_data", lambda: True)
    version = {"v": 1.0}
    monkeypatch.setattr(data, "version", lambda: version["v"])
    return calls, version


def wait_ready(date, weights):
    for _ in range(100):
        r = slates.get(date, weights)
        if r["status"] == "ready" and not r.get("updating"):
            return r
        time.sleep(0.02)
    raise AssertionError(r)


def test_first_request_computes_in_background(fake_model):
    calls, _ = fake_model
    assert slates.get("2026-12-14", {"pts": 1})["status"] == "computing"
    r = wait_ready("2026-12-14", {"pts": 1})
    assert r["rows"] == ROWS and not r["stale"]
    slates.get("2026-12-14", {"pts": 1})
    assert len(calls) == 1  # cached, not recomputed


def test_new_data_serves_stale_then_refreshes(fake_model):
    calls, version = fake_model
    wait_ready("2026-12-15", {"pts": 1})
    version["v"] = 2.0
    r = slates.get("2026-12-15", {"pts": 1})
    assert r["status"] == "ready" and r["stale"] and r["rows"] == ROWS
    assert not wait_ready("2026-12-15", {"pts": 1})["stale"]
    assert len(calls) == 2


def test_scoring_changes_the_cache_key():
    assert slates.scoring_key({"pts": 1, "reb": 1}) == slates.scoring_key({"reb": 1, "pts": 1})
    assert slates.scoring_key({"pts": 1}) != slates.scoring_key({"pts": 0.5})


def test_unsupported_scoring_keys_are_dropped(fake_model):
    from app.main import parse_scoring
    assert parse_scoring('{"pts": 1, "made_up": 5}') == {"pts": 1.0}
    assert client.get("/api/slate?date=2026-12-14&scoring=notjson").status_code == 400


def test_no_data_yet(monkeypatch):
    monkeypatch.setattr(data, "has_data", lambda: False)
    assert slates.get("2026-12-14", {"pts": 1})["status"] == "no_data"
    assert client.get("/api/state").json()["has_data"] is False


def test_league_id_must_be_numeric():
    assert client.get("/api/sleeper/league/abc").status_code == 400
