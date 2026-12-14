import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import build  # noqa: E402


def test_slate_days_groups_home_rows_by_date():
    sched = pd.DataFrame([
        {"game_id": "g1", "date": pd.Timestamp("2026-12-14"), "status": "pre_game", "team": "BOS", "opp": "WAS", "home": 1, "team_pts": None, "opp_pts": None},
        {"game_id": "g1", "date": pd.Timestamp("2026-12-14"), "status": "pre_game", "team": "WAS", "opp": "BOS", "home": 0, "team_pts": None, "opp_pts": None},
        {"game_id": "g0", "date": pd.Timestamp("2026-12-13"), "status": "complete", "team": "LAL", "opp": "PHX", "home": 1, "team_pts": 110, "opp_pts": 101},
        {"game_id": "g9", "date": pd.Timestamp("2026-12-30"), "status": "pre_game", "team": "MIA", "opp": "CHI", "home": 1, "team_pts": None, "opp_pts": None},
    ])
    days = build.slate_days(sched, "2026-12-13")
    assert [d["date"] for d in days] == ["2026-12-13", "2026-12-14"]
    assert days[0]["games"][0] == {"game_id": "g0", "home": "LAL", "away": "PHX", "status": "complete", "home_pts": 110, "away_pts": 101}
    assert days[1]["games"][0]["away"] == "WAS"


def test_player_history_scores_recent_games():
    rows = []
    for i in range(12):
        rows.append({"player_id": "7", "season": build.SEASON, "date": pd.Timestamp("2026-11-01") + pd.Timedelta(days=i),
                     "opp": "BOS", "home": 1, "name": "P", "team": "LAL", "pos": "G", "played": int(i != 3), "min": 30.0, "pts": 20.0, "reb": 5.0, "ast": 5.0,
                     "stl": 1.0, "blk": 0.0, "to": 2.0, "tpm": 2.0, "dd": 0.0, "td": 0.0})
    hist = build.player_history(pd.DataFrame(rows), {"pts": 1, "reb": 1, "ast": 1})
    assert hist["7"]["name"] == "P"
    p = hist["7"]
    assert p["games_played"] == 11 and p["games_missed"] == 1
    assert len(p["games"]) == build.RECENT and p["games"][0]["date"] == "2026-11-12"
    assert p["games"][0]["fpts"] == 30.0 and p["season_avg"]["fpts"] == 30.0


def test_weeks_lays_out_monday_to_sunday_with_tipoffs():
    sched = [
        {"week": 9, "date": "2026-12-15", "status": "pre_game", "home": {"team": "CLE"}, "away": {"team": "SAS"}},
        {"week": 9, "date": "2026-12-20", "status": "pre_game", "home": {"team": "MIA"}, "away": {"team": "CLE"}},
        {"week": 8, "date": "2026-12-10", "status": "complete", "home": {"team": "MIA"}, "away": {"team": "NYK"}},
    ]
    out = build.weeks(sched, "2026-12-14", times_for=lambda dates: {("2026-12-15", "CLE"): "2026-12-16T00:00:00Z"})
    assert [w["week"] for w in out] == [9]
    assert out[0]["dates"][0] == "2026-12-14" and out[0]["dates"][-1] == "2026-12-20"
    assert out[0]["teams"]["SAS"] == [{"date": "2026-12-15", "opp": "CLE", "home": False, "status": "pre_game", "time": "2026-12-16T00:00:00Z"}]
    assert [g["opp"] for g in out[0]["teams"]["CLE"]] == ["SAS", "MIA"]
    assert out[0]["teams"]["CLE"][1]["time"] is None


def test_write_players_writes_one_file_per_player(tmp_path, monkeypatch):
    monkeypatch.setattr(build, "OUT", tmp_path)
    (tmp_path / "players").mkdir()
    (tmp_path / "players" / "old.json").write_text("{}")
    build.write_players({"7": {"name": "P"}, "9": {"name": "Q"}})
    assert sorted(f.name for f in (tmp_path / "players").iterdir()) == ["7.json", "9.json"]
    assert (tmp_path / "players" / "7.json").read_text() == '{"name":"P"}'
