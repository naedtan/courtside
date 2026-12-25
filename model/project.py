import argparse
from functools import cached_property, lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from dataset import SLEEPER_COLS, STAT_COLS, load_games, load_schedule
from features import add_features
from lineups import name_key
from model import Projector
from scoring import EVENT_STATS, RATE_STATS, SLEEPER_DEFAULT, fantasy_points, from_sleeper_league

OUT = Path(__file__).parent / "projections"
POSITION_ORDER = {"PG": 0, "SG": 1, "SF": 2, "PF": 3, "C": 4}
OUT_STATUSES = {"Out", "IR", "Sus", "Suspended", "NA", "COV"}
SCORED_STATS = RATE_STATS + EVENT_STATS
SEASON = 2026


@lru_cache(maxsize=None)
def _sleeper_week(season: int) -> list[dict]:
    return requests.get(f"https://api.sleeper.app/schedule/nba/regular/{season}", timeout=60).json()


def sleeper_positions(player: dict) -> list[str]:
    return sorted(player.get("fantasy_positions") or [], key=lambda x: POSITION_ORDER.get(x, 9))


@lru_cache(maxsize=None)
def _sleeper_projections(season: int, week_no: int) -> list[dict]:
    return requests.get(f"https://api.sleeper.app/projections/nba/{season}/{week_no}?season_type=regular", timeout=90).json()


def slate_rows(date: str, season: int):
    sched = load_schedule(season)
    games = sched[sched.date == pd.Timestamp(date)]
    week_no = next(g["week"] for g in _sleeper_week(season) if g["date"] == date)
    rows = []
    for x in _sleeper_projections(season, week_no):
        if x["date"] != date or str(x["player_id"]).startswith("TEAM_"):
            continue
        p, s = x.get("player") or {}, x.get("stats") or {}
        rows.append({"player_id": x["player_id"], "game_id": x["game_id"], "date": pd.Timestamp(date),
                     "team": x["team"], "opp": x["opponent"], "season": season,
                     "name": f"{p.get('first_name', '')} {p.get('last_name', '')}".strip(), "pos": p.get("position"),
                     "positions": sleeper_positions(p), "injury_status": p.get("injury_status"), "sleeper_stats": s})
    df = pd.DataFrame(rows).merge(games[["game_id", "team", "home"]], on=["game_id", "team"], how="left")
    for c in STAT_COLS:
        df[c] = 0.0
    df["started"] = 0
    df["team_pts"] = df["opp_pts"] = np.nan
    # Sleeper sets gp=0 for players its news desk expects to sit, even without an official injury status.
    sleeper_gp = df["sleeper_stats"].map(lambda s: s.get("gp", 0) if s else 0)
    df["played"] = ((~df["injury_status"].isin(OUT_STATUSES)) & (sleeper_gp > 0)).astype(int)
    df["min"] = df["played"] * 1.0
    df["expected"] = df["played"]
    projected = pd.DataFrame(list(df.pop("sleeper_stats")), index=df.index)
    projected["min"] = projected.get("sp", 0) / 60
    for c in SLEEPER_COLS:
        stat = projected[c.removeprefix("sl_")] if c.removeprefix("sl_") in projected else 0.0
        df[c] = pd.Series(stat, index=df.index).fillna(0.0).where(df["expected"] == 1)
    return df


def is_starter(slate: pd.DataFrame, starters: dict[str, list[str]]) -> pd.Series:
    fives = {team: {name_key(n) for n in names} for team, names in starters.items()}
    return pd.Series([int(name_key(name) in fives.get(team, ())) for name, team in zip(slate["name"], slate["team"])], index=slate.index)


class SlateProjector:
    def __init__(self, first_date: str, weights: dict, season: int, games: pd.DataFrame | None = None):
        self.weights, self.season = weights, season
        games = load_games((season - 2, season - 1, season)) if games is None else games
        self.hist = games[games.date < pd.Timestamp(first_date)]
        feats = add_features(self.hist, weights)
        self.feats = feats
        self.model = Projector().fit(feats)
        self.last_rates = feats.sort_values("date").groupby("player_id").tail(1).set_index("player_id")

    @cached_property
    def starters_model(self) -> Projector:
        return Projector(starters_known=True).fit(self.feats)

    def _predict(self, slate: pd.DataFrame) -> pd.DataFrame:
        pred = self.model.predict(slate)
        announced = slate.groupby("team")["started"].transform("sum") == 5
        if announced.any():
            pred.update(self.starters_model.predict(slate[announced]))
        return pred

    def frame(self, date: str, starters: dict[str, list[str]] | None = None) -> pd.DataFrame:
        today = slate_rows(date, self.season)
        today["started"] = is_starter(today, starters or {})
        feats = add_features(pd.concat([self.hist, today], ignore_index=True), self.weights)
        slate = feats[feats.date == pd.Timestamp(date)].copy()
        slate = pd.concat([slate, self._predict(slate)], axis=1)
        slate["sleeper_fp"], slate["sleeper_min"] = slate["sl_fp"], slate["sl_min"]
        slate["out"] = slate.played == 0
        listed = slate.injury_status.notna() | (slate.min_ewm15.fillna(0) >= 12)
        slate = slate[(slate.n_prev_season >= 1) & (~slate.out | listed)].copy()
        slate.loc[slate.out, ["min_hat", "fp_hat", "sleeper_fp"]] = 0.0
        cols = ["out", "name", "team", "opp", "pos", "positions", "home", "injury_status", "min_hat", "fp_hat", "fp_struct", "fp_direct",
                "sleeper_fp", "sleeper_min", "team_out_min", "player_id", "game_id",
                *[f"sl_{k}" for k in SCORED_STATS], *[f"p_{k}" for k in EVENT_STATS]]
        return slate[cols].sort_values("fp_hat", ascending=False)

    def rows(self, date: str, starters: dict[str, list[str]] | None = None) -> list[dict]:
        out = []
        for r in self.frame(date, starters).itertuples():
            if r.out:
                out.append({"player_id": r.player_id, "name": r.name, "team": r.team, "opp": r.opp,
                            "game_id": r.game_id, "pos": r.pos, "positions": r.positions, "home": bool(r.home == 1), "out": True,
                            "injury_status": r.injury_status if isinstance(r.injury_status, str) else None,
                            "sleeper_fpts": None, "sleeper_stats": None, "minutes": 0.0, "stats": {},
                            "fpts": 0.0, "floor": 0.0, "ceiling": 0.0})
                continue
            sd = 0.13 * r.fp_hat + 4.3
            stats = {}
            if r.player_id in self.last_rates.index:
                lr = self.last_rates.loc[r.player_id]
                stats = {k: round(float(lr[f"r_{k}"] * r.min_hat), 2) for k in RATE_STATS}
            stats |= {k: round(float(getattr(r, f"p_{k}")), 3) for k in EVENT_STATS if pd.notna(getattr(r, f"p_{k}"))}
            out.append({"player_id": r.player_id, "name": r.name, "team": r.team, "opp": r.opp,
                        "game_id": r.game_id, "pos": r.pos, "positions": r.positions, "home": bool(r.home == 1),
                        "injury_status": r.injury_status if isinstance(r.injury_status, str) else None,
                        "sleeper_fpts": round(float(r.sleeper_fp), 1) if pd.notna(r.sleeper_fp) else None,
                        "sleeper_stats": {k: round(float(getattr(r, f"sl_{k}")), 2) for k in SCORED_STATS}
                        if pd.notna(r.sleeper_fp) else None,
                        "minutes": round(float(r.min_hat), 1), "stats": stats, "fpts": round(float(r.fp_hat), 1),
                        "floor": round(max(0.0, r.fp_hat - 1.28 * sd), 1), "ceiling": round(r.fp_hat + 1.28 * sd, 1)})
        return out


def project(date, weights, season=SEASON):
    return SlateProjector(date, weights, season).frame(date)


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
    return SlateProjector(date, scoring or SLEEPER_DEFAULT, SEASON).rows(date)
