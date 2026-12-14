import json
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import alerts  # noqa: E402

WEEK = {"week": 9, "dates": [], "teams": {"BOS": [
    {"date": "2026-12-14", "opp": "MIA", "home": True, "status": "complete", "time": None},
    {"date": "2026-12-16", "opp": "NYK", "home": False, "status": "pre_game", "time": "2026-12-17T00:30:00Z"},
]}}


def history(fpts):
    return {"name": "P", "team": "BOS", "season_avg": {"fpts": 30.0}, "games": [{"date": "2026-12-14", "fpts": fpts}]}


def slates(fpts):
    return {"2026-12-16": {"rows": [{"player_id": "7", "fpts": fpts}]}}


def test_lock_call_when_last_game_beats_what_is_left():
    call = alerts.lock_call(*alerts.player_games("7", history(55.0), WEEK, slates(30.0)), 55.0)
    assert call["date"] == "2026-12-14" and call["score"] == 55.0 and call["next"]["opp"] == "NYK"
    assert alerts.lock_call(*alerts.player_games("7", history(25.0), WEEK, slates(30.0)), 25.0) is None


def test_lock_call_waits_until_next_game_counts_down_and_skips_earlier_locks():
    done, ahead = alerts.player_games("7", history(55.0), WEEK, slates(30.0))
    assert alerts.lock_call(done, [{**ahead[0], "status": "in_progress"}], 55.0) is None
    earlier = [{"date": "2026-12-13", "actual": 40.0}, *done]
    assert alerts.lock_call(earlier, ahead, 40.0) is None


def test_player_out_projects_zero_and_unprojected_days_use_season_average():
    _, ahead = alerts.player_games("7", history(10.0), WEEK, {"2026-12-16": {"rows": []}})
    assert ahead[0]["proj"] == 0.0
    _, ahead = alerts.player_games("7", history(10.0), WEEK, {})
    assert ahead[0]["proj"] == 30.0


def test_injury_changes_and_messages():
    changes = alerts.injury_changes({"1": "Questionable", "2": "Out"}, {"1": "Out", "3": "Questionable"})
    assert changes == [("1", "Questionable", "Out"), ("2", "Out", None), ("3", None, "Questionable")]
    assert alerts.injury_message("A", "Questionable", "Out", "Ankle")["title"] == "A: Out (Ankle)"
    assert alerts.injury_message("B", "Out", None, None)["title"] == "B is off the injury report"


def test_lock_message_gives_local_tipoff():
    call = alerts.lock_call(*alerts.player_games("7", history(55.0), WEEK, slates(30.0)), 55.0)
    msg = alerts.lock_message("P", call, ZoneInfo("Asia/Bangkok"))
    assert msg["title"] == "Lock P: 55.0"
    assert "Thu 7:30 AM (@ NYK)" in msg["body"]


def test_main_announces_once_then_sends_only_changes(tmp_path, monkeypatch):
    (tmp_path / "weeks.json").write_text(json.dumps([WEEK]))
    players = {"7": {**history(55.0), "injury": "Questionable"}}
    (tmp_path / "players.json").write_text(json.dumps(players))
    (tmp_path / "slate-2026-12-16.json").write_text(json.dumps(slates(30.0)["2026-12-16"]))
    monkeypatch.setattr(alerts, "DATA", tmp_path)
    monkeypatch.setattr(alerts, "STATE", tmp_path / "state.json")
    for k, v in {"NTFY_TOPIC": "t", "SLEEPER_LEAGUE_ID": "1", "SLEEPER_USERNAME": "me"}.items():
        monkeypatch.setenv(k, v)
    team = {"players": ["7"], "starters": ["7"], "points": {"7": 55.0}}
    monkeypatch.setattr(alerts, "my_team", lambda *a: ({"name": "L", "settings": {"game_mode": 1}}, team))
    sent = []
    monkeypatch.setattr(alerts, "send", lambda topic, msg: sent.append(msg["title"]))

    alerts.main()
    assert sent == ["Courtside alerts are on"]
    alerts.main()
    assert sent == ["Courtside alerts are on"]

    players["7"]["injury"] = "Out"
    (tmp_path / "players.json").write_text(json.dumps(players))
    state = json.loads((tmp_path / "state.json").read_text())
    (tmp_path / "state.json").write_text(json.dumps({**state, "locks": []}))
    alerts.main()
    assert sent[1:] == ["P: Out", "Lock P: 55.0"]
