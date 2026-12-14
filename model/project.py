"""Project one slate (US date) with the current injury report, and score it once box scores exist.

    python project.py 2026-12-14            # writes projections/2026-12-14.csv
    python project.py 2026-12-14 --score    # after the games: compares against actual box scores
    python project.py 2026-12-14 --league <sleeper_league_id>   # use your league's scoring
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from dataset import STAT_COLS, load_games, load_schedule
from features import add_features
from model import Projector
from scoring import RATE_STATS, SLEEPER_DEFAULT, fantasy_points, from_sleeper_league

OUT = Path(__file__).parent / "projections"
OUT_STATUSES = {"Out", "IR", "Sus", "Suspended", "NA", "COV"}
BLEND = 0.3  # chosen in backtest.py


def slate_rows(date: str, season=2026):
    """Every player Sleeper lists for the date's games, with current injury status."""
    sched = load_schedule(season)
    games = sched[sched.date == pd.Timestamp(date)]
    week = json.loads(requests.get(
        f"https://api.sleeper.app/schedule/nba/regular/{season}", timeout=60).text)
    week_no = next(g["week"] for g in week if g["date"] == date)
    proj = requests.get(f"https://api.sleeper.app/projections/nba/{season}/{week_no}?season_type=regular", timeout=90).json()
    rows = []
    for x in proj:
        if x["date"] != date or str(x["player_id"]).startswith("TEAM_"):
            continue
        p, s = x.get("player") or {}, x.get("stats") or {}
        rows.append({"player_id": x["player_id"], "game_id": x["game_id"], "date": pd.Timestamp(date),
                     "team": x["team"], "opp": x["opponent"], "season": season,
                     "name": f"{p.get('first_name', '')} {p.get('last_name', '')}".strip(), "pos": p.get("position"),
                     "injury_status": p.get("injury_status"), "sleeper_stats": s})
    df = pd.DataFrame(rows).merge(games[["game_id", "team", "home"]], on=["game_id", "team"], how="left")
    for c in STAT_COLS:
        df[c] = 0.0
    df["started"] = 0
    df["team_pts"] = df["opp_pts"] = np.nan
    # who is expected to play: not ruled out on the injury report, and not projected for 0 games by Sleeper
    # (Sleeper sets gp=0 for players its news desk expects to sit, even without an official status).
    # Questionable / day-to-day players are assumed to play.
    sleeper_gp = df["sleeper_stats"].map(lambda s: s.get("gp", 0) if s else 0)
    df["played"] = ((~df["injury_status"].isin(OUT_STATUSES)) & (sleeper_gp > 0)).astype(int)
    df["min"] = df["played"] * 1.0  # placeholder so the row counts as "available"; never used as a target
    return df


def project(date, weights):
    hist = load_games()
    hist = hist[hist.date < pd.Timestamp(date)]
    today = slate_rows(date)
    sleeper = today.pop("sleeper_stats")
    feats = add_features(pd.concat([hist, today], ignore_index=True), weights)
    train, slate = feats[feats.date < pd.Timestamp(date)], feats[feats.date == pd.Timestamp(date)].copy()
    model = Projector(blend=BLEND).fit(train)
    slate = pd.concat([slate, model.predict(slate)], axis=1)
    sl = pd.DataFrame(list(sleeper), index=today.index).fillna(0.0)
    sl_fp = fantasy_points(sl, weights)
    sl_cols = {f"sl_{k}": (sl[k] if k in sl else 0.0) for k in RATE_STATS}
    slate = slate.merge(pd.DataFrame({"player_id": today.player_id, "sleeper_fp": sl_fp.values,
                                      "sleeper_min": sl.get("sp", 0) / 60, **sl_cols}), on="player_id", how="left")
    slate = slate[(slate.played == 1) & (slate.n_prev_season >= 1)]
    cols = ["name", "team", "opp", "pos", "home", "injury_status", "min_hat", "fp_hat", "fp_struct", "fp_direct", "sleeper_fp",
            "sleeper_min", "team_out_min", "player_id", "game_id", *[f"sl_{k}" for k in RATE_STATS]]
    return slate[cols].sort_values("fp_hat", ascending=False)


def score(date, weights):
    p = pd.read_csv(OUT / f"{date}.csv", dtype={"player_id": str, "game_id": str})
    act = load_games()
    act = act[act.date == pd.Timestamp(date)].copy()
    act["fp"] = fantasy_points(act, weights)
    m = p.merge(act[["player_id", "game_id", "fp", "min", "played"]], on=["player_id", "game_id"], how="inner")
    m = m[(m.played == 1) & (m.sleeper_fp > 0)]
    print(f"{date}: {len(m)} projected players who played, {m.game_id.nunique()} games")
    for name, c in (("New model", "fp_hat"), ("Sleeper projection", "sleeper_fp")):
        e = m.fp - m[c]
        print(f"  {name:20s} MSE {np.mean(e**2):6.2f}  RMSE {np.sqrt(np.mean(e**2)):5.2f}  MAE {np.mean(np.abs(e)):5.2f}")
    return m


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("date")
    ap.add_argument("--score", action="store_true")
    ap.add_argument("--league", help="Sleeper league id to pull scoring settings from")
    a = ap.parse_args()
    w = from_sleeper_league(a.league) if a.league else SLEEPER_DEFAULT
    if a.score:
        score(a.date, w)
    else:
        OUT.mkdir(exist_ok=True)
        df = project(a.date, w)
        df.to_csv(OUT / f"{a.date}.csv", index=False)
        print(df.head(25).round(1).to_string(index=False))


def project_slate(date: str, scoring: dict | None = None) -> list[dict]:
    """Interface for the web backend. Player ids are Sleeper ids (names and teams included for mapping).

    floor / ceiling are the 10th / 90th percentiles, from backtest residuals that scale with the projection
    (residual SD is about 0.13 x projection + 4.3 fantasy points).
    """
    weights = scoring or SLEEPER_DEFAULT
    hist = load_games()
    hist = hist[hist.date < pd.Timestamp(date)]
    df = project(date, weights)
    feats = add_features(hist, weights)
    last_rates = feats.sort_values("date").groupby("player_id").tail(1).set_index("player_id")
    out = []
    for r in df.itertuples():
        sd = 0.13 * r.fp_hat + 4.3
        stats = {}
        if r.player_id in last_rates.index:
            lr = last_rates.loc[r.player_id]
            stats = {k: round(float(lr[f"r_{k}"] * r.min_hat), 2) for k in ("pts", "reb", "ast", "stl", "blk", "to", "tpm")}
        out.append({"player_id": r.player_id, "name": r.name, "team": r.team, "opp": r.opp,
                    "game_id": r.game_id, "pos": r.pos, "home": bool(r.home == 1),
                    "injury_status": r.injury_status if isinstance(r.injury_status, str) else None,
                    "sleeper_fpts": round(float(r.sleeper_fp), 1) if pd.notna(r.sleeper_fp) else None,
                    # Sleeper's projected stat line, so the site can rescore it for any league.
                    "sleeper_stats": {k: round(float(getattr(r, f"sl_{k}")), 2) for k in RATE_STATS}
                    if pd.notna(r.sleeper_fp) else None,
                    "minutes": round(float(r.min_hat), 1), "stats": stats, "fpts": round(float(r.fp_hat), 1),
                    "floor": round(max(0.0, r.fp_hat - 1.28 * sd), 1), "ceiling": round(r.fp_hat + 1.28 * sd, 1)})
    return out
