import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "model"))
import project  # noqa: E402
from dataset import SLEEPER_COLS, STAT_COLS, with_sleeper_projections  # noqa: E402
from features import add_features  # noqa: E402


def proj_row(player_id, game_id, gp, minutes):
    return {**dict.fromkeys(STAT_COLS, 0.0), "player_id": player_id, "game_id": game_id, "proj_gp": gp, "min": minutes, "pts": minutes / 2}


def season_of_games(games=6):
    rows = []
    for g in range(games):
        for team, opp, home in (("BOS", "LAL", 1), ("LAL", "BOS", 0)):
            for n in range(6):
                rows.append({**dict.fromkeys(STAT_COLS, 1.0), **dict.fromkeys(SLEEPER_COLS, 2.0), "min": 30.0, "sl_min": 30.0,
                             "player_id": f"{team}{n}", "game_id": f"g{g}", "date": pd.Timestamp("2026-11-01") + pd.Timedelta(days=2 * g),
                             "season": 2026, "team": team, "opp": opp, "home": home, "team_pts": 110.0, "opp_pts": 105.0,
                             "pos": "G", "started": 1, "played": 1, "expected": 1})
    return pd.DataFrame(rows)


def test_expected_follows_sleeper_not_who_actually_played():
    games = pd.DataFrame({"player_id": ["a", "b", "c"], "game_id": ["g1", "g1", "g2"], "played": [1, 0, 1]})
    out = with_sleeper_projections(games, pd.DataFrame([proj_row("a", "g1", 0, 0), proj_row("b", "g1", 1, 30)]))
    assert out.expected.tolist() == [0, 1, 1]
    assert np.isnan(out.sl_min[0]) and out.sl_min[1] == 30


def test_late_scratch_does_not_change_teammates_features():
    games = season_of_games()
    last = games.game_id == "g5"
    scratched = games.copy()
    scratched.loc[last & (games.player_id == "BOS0"), ["played", "min"]] = 0
    sees = [add_features(g).query("game_id == 'g5' and player_id == 'BOS1'").iloc[0] for g in (games, scratched)]
    for c in ("team_out_min", "team_exp_min", "min_share_proj", "sl_team_min"):
        assert sees[0][c] == sees[1][c]


def test_sleeper_miss_uses_only_earlier_games():
    games = season_of_games()
    changed = games.copy()
    changed.loc[games.game_id == "g5", "pts"] = 60.0
    before, after = (add_features(g).query("game_id == 'g5'").sl_miss_fp for g in (games, changed))
    assert before.tolist() == after.tolist()


def test_slate_rows_use_sleeper_projection_when_player_is_expected(monkeypatch):
    def sleeper(pid, gp, injury=None):
        return {"player_id": pid, "game_id": "g1", "date": "2026-12-25", "team": "BOS", "opponent": "LAL",
                "player": {"injury_status": injury}, "stats": {"gp": gp, "sp": 1800, "pts": 20}}

    monkeypatch.setattr(project, "load_schedule", lambda season: pd.DataFrame(
        [{"game_id": "g1", "date": pd.Timestamp("2026-12-25"), "team": "BOS", "home": 1}]))
    monkeypatch.setattr(project, "_sleeper_week", lambda season: [{"date": "2026-12-25", "week": 10}])
    monkeypatch.setattr(project, "_sleeper_projections", lambda season, week: [sleeper("a", 1), sleeper("b", 1, "Out"), sleeper("c", 0)])
    rows = project.slate_rows("2026-12-25", 2026).set_index("player_id")
    assert rows.expected.tolist() == [1, 0, 0]
    assert rows.sl_min["a"] == pytest.approx(30) and rows.sl_pts["a"] == 20 and rows.sl_reb["a"] == 0
    assert rows.sl_min[["b", "c"]].isna().all()


def test_similar_lineup_minutes_follow_games_with_the_same_teammate_out():
    games = season_of_games(8)
    without_star = games.game_id.isin(["g1", "g3", "g5", "g7"])
    star = (games.player_id == "BOS0") & without_star
    games.loc[star, ["played", "expected", "min"]] = 0
    games.loc[star, "sl_min"] = np.nan
    games.loc[(games.player_id == "BOS1") & without_star, "min"] = 40.0
    bench = add_features(games).query("player_id == 'BOS1'").set_index("game_id").min_similar
    assert bench["g7"] > 36 and bench["g6"] < 34


def test_similar_lineup_minutes_ignore_the_game_being_projected():
    games = season_of_games()
    changed = games.copy()
    changed.loc[games.game_id == "g5", "min"] = 5.0
    before, after = (add_features(g).query("game_id == 'g5'").min_similar for g in (games, changed))
    assert before.tolist() == after.tolist()
