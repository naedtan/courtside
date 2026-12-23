import json
from datetime import datetime, timezone

import pandas as pd

from pipeline import build, record  # noqa: F401

WEIGHTS = {"pts": 1.0}
TIPS = {("2026-12-23", "BOS"): "2026-12-24T00:30:00Z", ("2026-12-23", "LAL"): "2026-12-24T03:00:00Z"}


def at(iso):
    return datetime.fromisoformat(iso).astimezone(timezone.utc)


def row(pid, game, team, ours, sleeper=20.0, **extra):
    return {"player_id": pid, "name": f"P{pid}", "game_id": game, "team": team, "fpts": ours, "sleeper_fpts": sleeper, **extra}


def slate(ours, status="pre_game"):
    return {"date": "2026-12-23",
            "games": [{"game_id": "g1", "home": "BOS", "away": "WAS", "status": status},
                      {"game_id": "g2", "home": "LAL", "away": "PHX", "status": "pre_game"}],
            "rows": [row("1", "g1", "WAS", ours), row("2", "g2", "LAL", ours),
                     row("3", "g2", "LAL", 0.0, None, out=True), row("4", "g2", "LAL", ours, 0.0)]}


def saved(root):
    return json.loads(record.day_path(root, "2026-12-23").read_text())["games"]


def test_projections_update_until_each_game_tips_off_then_freeze(tmp_path):
    assert record.save_projections(tmp_path, slate(10.0), TIPS, WEIGHTS, at("2026-12-23T20:00:00Z")) == 2
    assert record.save_projections(tmp_path, slate(12.0), TIPS, WEIGHTS, at("2026-12-24T00:30:00Z")) == 1
    assert record.save_projections(tmp_path, slate(99.0), TIPS, WEIGHTS, at("2026-12-24T03:00:00Z")) == 0
    games = saved(tmp_path)
    assert games["g1"]["players"][0]["ours"] == 10.0 and games["g1"]["made_at"] == "2026-12-23T20:00:00Z"
    assert games["g2"]["players"][0]["ours"] == 12.0


def test_games_that_started_early_or_have_no_tip_time_are_not_saved(tmp_path):
    before = at("2026-12-23T20:00:00Z")
    assert record.save_projections(tmp_path, slate(10.0, "in_game"), TIPS, WEIGHTS, before) == 1
    assert list(saved(tmp_path)) == ["g2"]
    assert record.save_projections(tmp_path / "none", slate(10.0), {}, WEIGHTS, before) == 0
    assert not (tmp_path / "none").exists()


def test_only_players_both_projected_are_saved(tmp_path):
    record.save_projections(tmp_path, slate(10.0), TIPS, WEIGHTS, at("2026-12-23T20:00:00Z"))
    assert [p["id"] for p in saved(tmp_path)["g2"]["players"]] == ["2"]


def results(*rows):
    return pd.DataFrame([{"player_id": p, "game_id": g, "date": pd.Timestamp(d), "played": played, "pts": pts}
                         for p, g, d, played, pts in rows])


def test_publish_scores_players_who_played_on_the_saved_date(tmp_path):
    record.save_projections(tmp_path, slate(10.0), TIPS, WEIGHTS, at("2026-12-23T20:00:00Z"))
    out = tmp_path / "out"
    summary = record.publish(tmp_path, out, results(("1", "g1", "2026-12-23", 1, 14.0), ("2", "g2", "2026-12-25", 1, 50.0)), "Test")
    assert summary["total"] == {"players": 1, "ours": 4.0, "sleeper": 6.0, "ours_closer": 1, "sleeper_closer": 0}
    assert summary["nights"][0]["games"] == 1 and summary["verdict"] == "early"
    night = json.loads((out / "record" / "2026-12-23.json").read_text())
    assert night["players"] == [{"id": "1", "name": "P1", "team": "WAS", "ours": 10.0, "sleeper": 20.0, "opp": "BOS", "home": False, "actual": 14.0}]


def test_publish_without_results_has_no_nights(tmp_path):
    record.save_projections(tmp_path, slate(10.0), TIPS, WEIGHTS, at("2026-12-23T20:00:00Z"))
    summary = record.publish(tmp_path, tmp_path / "out", results(("1", "g1", "2026-12-23", 0, 0.0)), "Test")
    assert summary["nights"] == [] and summary["total"] is None


def nights(leads):
    return [[{"ours": 10.0, "sleeper": 10.0 + lead, "actual": 10.0}] * 20 for lead in leads]


def test_verdict_needs_enough_nights_and_a_clear_lead():
    assert record.verdict(nights([1.0] * 9)) == "early"
    assert record.verdict(nights([1.0, 1.2] * 5)) == "ours"
    swapped = [[p | {"ours": p["sleeper"], "sleeper": p["ours"]} for p in n] for n in nights([1.0, 1.2] * 5)]
    assert record.verdict(swapped) == "sleeper"
    mixed = nights([1.0] * 5) + [[p | {"ours": p["sleeper"], "sleeper": p["ours"]} for p in n] for n in nights([1.0] * 5)]
    assert record.verdict(mixed) == "close"
