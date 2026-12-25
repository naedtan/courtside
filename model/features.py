import numpy as np
import pandas as pd

from dataset import SLEEPER_COLS
from scoring import RATE_STATS, EVENT_STATS, SLEEPER_DEFAULT, fantasy_points

PRIOR_MIN = 250.0
RATE_HALFLIFE = 12
EVENT_PRIOR_GAMES = 10
HOME_EDGE = 2.5
POSITION_GROUP = {"PG": "guard", "SG": "guard", "G": "guard", "SF": "wing", "F": "wing", "PF": "wing", "C": "center"}
MIN_SIMILAR_GAMES = 3
LINEUP_MISMATCH_SCALE = 20.0
LINEUP_DECAY = 0.97


def _ewm_prev(s: pd.Series, halflife, by):
    return s.groupby(by).transform(lambda x: x.shift(1).ewm(halflife=halflife, ignore_na=True).mean())


def _ewm_sum_prev(s, halflife, by):
    alpha = 1 - 0.5 ** (1 / halflife)

    def f(x):
        out = np.empty(len(x))
        acc = 0.0
        for i, v in enumerate(x.to_numpy()):
            out[i] = acc
            acc = acc * (1 - alpha) + (0.0 if np.isnan(v) else v)
        return pd.Series(out, index=x.index)

    return s.groupby(by).transform(f)


def add_features(df: pd.DataFrame, weights=SLEEPER_DEFAULT) -> pd.DataFrame:
    df = df.sort_values(["player_id", "date", "game_id"]).reset_index(drop=True).copy()
    df["fp"] = fantasy_points(df, weights)
    pid = df["player_id"]
    played = df["played"] == 1
    mins_p = df["min"].where(played)

    df["date_prev"] = df.groupby("player_id")["date"].shift(1)
    df["days_rest"] = (df["date"] - df["date_prev"]).dt.days.clip(upper=10).fillna(10)
    df["b2b"] = (df["days_rest"] == 1).astype(int)
    df["n_prev"] = df.groupby("player_id")["played"].cumsum() - df["played"]
    df["n_prev_season"] = df.groupby(["player_id", "season"])["played"].cumsum() - df["played"]
    df["played_last"] = df.groupby("player_id")["played"].shift(1).fillna(0)
    df["dnp_rate_10"] = 1 - _ewm_prev(df["played"].astype(float), 5, pid)

    for hl in (2, 5, 15):
        df[f"min_ewm{hl}"] = _ewm_prev(mins_p, hl, pid)
    df["min_last"] = df.groupby("player_id")["min"].transform(lambda x: x.where(x > 0).shift(1).ffill())
    df["min_season"] = mins_p.groupby([df.player_id, df.season]).transform(lambda x: x.shift(1).expanding().mean())
    df["start_ewm"] = _ewm_prev(df["started"].where(played), 3, pid)
    df["start_last"] = df.groupby("player_id")["started"].transform(lambda x: x.shift(1))

    pos = df["pos"].fillna("F")
    lg = df[played].groupby(df.loc[played, "pos"].fillna("F"))
    wmin = _ewm_sum_prev(mins_p, RATE_HALFLIFE, pid)
    for k in RATE_STATS + ["fga", "fta"]:
        prior_rate = pos.map(lg[k].sum() / lg["min"].sum())
        last = df[played].groupby(["player_id", "season"])[[k, "min"]].sum()
        last_rate = (last[k] / last["min"]).where(last["min"] >= 300)
        previous_season = pd.MultiIndex.from_arrays([df["player_id"], df["season"] - 1])
        prior = pd.Series(last_rate.reindex(previous_season).to_numpy(), index=df.index).fillna(prior_rate)
        wk = _ewm_sum_prev(df[k].where(played), RATE_HALFLIFE, pid)
        df[f"r_{k}"] = (wk + prior * PRIOR_MIN) / (wmin + PRIOR_MIN)
    df["r_fp"] = fantasy_points({k: df[f"r_{k}"] for k in RATE_STATS}, {k: weights.get(k, 0) for k in RATE_STATS})
    df["usage_rate"] = df["r_fga"] + 0.44 * df["r_fta"] + df["r_to"]

    for k in EVENT_STATS:
        base = df.loc[played, k].mean()
        s = _ewm_sum_prev(df[k].where(played), 20, pid)
        n = _ewm_sum_prev(played.astype(float).where(played), 20, pid)
        df[f"p_{k}"] = (s + base * EVENT_PRIOR_GAMES) / (n + EVENT_PRIOR_GAMES)

    for hl in (3, 10):
        df[f"fp_ewm{hl}"] = _ewm_prev(df["fp"].where(played), hl, pid)
    df["fpm_ewm10"] = _ewm_prev((df["fp"] / df["min"]).where(played & (df["min"] >= 5)), 10, pid)

    df = _sleeper_context(df, weights)
    df = _team_context(df)
    return df


def game_outlook(df, opp_diff, opp_total):
    margin = df["team_diff"] - opp_diff + np.where(df["home"] == 1, HOME_EDGE, -HOME_EDGE)
    return {"exp_margin": margin, "blowout": margin.abs(), "pace_proxy": (df["team_total"] + opp_total) / 2}


def _sleeper_context(df, weights):
    pid, played = df["player_id"], df["played"] == 1
    df["sl_fp"] = fantasy_points(df[SLEEPER_COLS].rename(columns=lambda c: c.removeprefix("sl_")), weights)
    df["sl_fpm"] = df["sl_fp"] / df["sl_min"]
    df["sl_min_diff"] = df["sl_min"] - df["min_ewm5"]
    df["sl_min_x_rate"] = df["sl_min"] * df["r_fp"]
    df["sl_team_min"] = df.groupby(["game_id", "team"])["sl_min"].transform("sum")
    df["sl_miss_fp"] = _ewm_prev((df["fp"] - df["sl_fp"]).where(played), 15, pid)
    df["sl_miss_min"] = _ewm_prev((df["min"] - df["sl_min"]).where(played), 8, pid)
    return df


def _similar_lineup_minutes(df):
    out = pd.DataFrame({"min_similar": np.nan, "n_similar": 0.0}, index=df.index)
    for _, g in df.sort_values("date").groupby(["season", "team"]):
        order = g["game_id"].unique()

        def by_game(col):
            return g.pivot(index="game_id", columns="player_id", values=col).reindex(order)

        minutes = by_game("min").where(by_game("played") == 1).to_numpy()
        played = by_game("played").fillna(0).to_numpy()
        expected = by_game("expected").fillna(0).to_numpy()
        usual = by_game("min_ewm15").ffill().fillna(0).to_numpy()
        players = by_game("min").columns
        similar, weight = np.full(minutes.shape, np.nan), np.zeros(minutes.shape)
        for i in range(MIN_SIMILAR_GAMES, len(order)):
            mismatch = np.abs(played[:i] - expected[i]) * usual[i]
            teammates = mismatch.sum(axis=1, keepdims=True) - mismatch
            age = np.arange(i - 1, -1, -1)[:, None]
            w = np.exp(-teammates / LINEUP_MISMATCH_SCALE) * LINEUP_DECAY ** age * ~np.isnan(minutes[:i])
            weight[i] = w.sum(axis=0)
            with np.errstate(invalid="ignore"):
                similar[i] = (w * np.nan_to_num(minutes[:i])).sum(axis=0) / weight[i]
        rows, cols = pd.Index(order).get_indexer(g["game_id"]), players.get_indexer(g["player_id"])
        out.loc[g.index, "min_similar"] = similar[rows, cols]
        out.loc[g.index, "n_similar"] = weight[rows, cols]
    return out


def _depth_context(df):
    game = [df["game_id"], df["team"]]
    position = df["pos"].map(POSITION_GROUP).fillna("wing")
    df["pos_out_min"] = df.groupby([*game, position])["_out_min"].transform("sum")
    df["pos_sl_min"] = df.groupby([*game, position])["sl_min"].transform("sum")
    df["sl_rank"] = df.groupby(game)["sl_min"].rank(ascending=False)
    df["n_expected"] = df.groupby(game)["expected"].transform("sum")
    likely_starter = df["start_ewm"].fillna(0).where(df["expected"] == 1, -1) * 100 + df["sl_min"].fillna(0)
    df["start_rank"] = likely_starter.groupby(game).rank(ascending=False)
    return df


def _team_context(df):
    df["exp_min"] = df["min_ewm5"].fillna(0) * (df["played_last"] > 0) + df["min_ewm15"].fillna(0) * (df["played_last"] == 0)
    rot = (df["min_ewm15"].fillna(0) >= 12) & (df["dnp_rate_10"].fillna(1) < 0.7)
    df["_out_min"] = np.where(rot & (df.expected == 0), df["min_ewm15"].fillna(0), 0.0)
    df["_out_use"] = np.where(rot & (df.expected == 0), (df["usage_rate"] * df["min_ewm15"]).fillna(0), 0.0)
    df["_out_start"] = np.where(rot & (df.expected == 0), df["start_ewm"].fillna(0), 0.0)
    df["_on_min"] = np.where(df.expected == 1, df["exp_min"], 0.0)
    g = df.groupby(["game_id", "team"])
    df["team_out_min"] = g["_out_min"].transform("sum")
    df["team_out_use"] = g["_out_use"].transform("sum")
    df["team_out_starters"] = g["_out_start"].transform("sum")
    df["team_exp_min"] = g["_on_min"].transform("sum")
    df = _depth_context(df)
    df = df.join(_similar_lineup_minutes(df))
    df["min_share_proj"] = df["exp_min"] / df["team_exp_min"].replace(0, np.nan) * 240

    tg = (df[df.played == 1].groupby(["game_id", "date", "team", "opp"], as_index=False)
          .agg(team_pts=("team_pts", "first"), opp_pts=("opp_pts", "first"), team_fp=("fp", "sum")))
    tg = tg.sort_values("date")
    opp_fp = tg[["game_id", "team", "team_fp"]].rename(columns={"team": "opp", "team_fp": "fp_allowed"})
    tg = tg.merge(opp_fp, on=["game_id", "opp"], how="left")
    tg["diff"] = tg.team_pts - tg.opp_pts
    tg["total"] = tg.team_pts + tg.opp_pts
    for c in ("diff", "total", "fp_allowed"):
        tg[f"{c}_ewm"] = tg.groupby("team")[c].transform(lambda x: x.ewm(halflife=10).mean())
    tg["lg_allowed"] = tg["fp_allowed"].expanding().mean()
    tg["def_factor"] = tg["fp_allowed_ewm"] / tg["lg_allowed"]
    team = tg[["date", "team", "diff_ewm", "total_ewm", "def_factor"]].sort_values("date")
    df = df.sort_values("date")
    df = pd.merge_asof(df, team.rename(columns={"diff_ewm": "team_diff", "total_ewm": "team_total"})
                       [["date", "team", "team_diff", "team_total"]],
                       on="date", by="team", allow_exact_matches=False)
    df = pd.merge_asof(df, team.rename(columns={"team": "opp", "diff_ewm": "opp_diff", "total_ewm": "opp_total",
                                                "def_factor": "opp_def"})[["date", "opp", "opp_diff", "opp_total", "opp_def"]],
                       on="date", by="opp", allow_exact_matches=False)
    df = df.sort_values(["player_id", "date", "game_id"]).reset_index(drop=True)
    df = df.assign(**game_outlook(df, df["opp_diff"], df["opp_total"]))
    return df.drop(columns=[c for c in df.columns if c.startswith("_")])
