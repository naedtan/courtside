import json
from pathlib import Path

import numpy as np
import pandas as pd

from scoring import RATE_STATS, EVENT_STATS

DATA = Path(__file__).parent / "data"
STAT_COLS = RATE_STATS + EVENT_STATS + ["min", "fga", "fta", "oreb"]
SLEEPER_COLS = [f"sl_{c}" for c in STAT_COLS]


def load_schedule(season):
    rows = []
    for g in json.loads((DATA / str(season) / "schedule.json").read_text()):
        for side, other, home in (("home", "away", 1), ("away", "home", 0)):
            rows.append({
                "game_id": g["game_id"], "date": g["date"], "status": g["status"],
                "team": g[side]["team"], "opp": g[other]["team"], "home": home,
                "team_pts": g[side].get("points"), "opp_pts": g[other].get("points"),
                "starters": g[side].get("starters") or [],
            })
    df = pd.DataFrame(rows)
    df["season"] = season
    df["date"] = pd.to_datetime(df["date"])
    return df


def _load_rows(season, kind):
    out = []
    for f in sorted((DATA / str(season)).glob(f"{kind}_w*.json")):
        for x in json.loads(f.read_text()):
            p = x.get("player") or {}
            s = x.get("stats") or {}
            rec = {
                "player_id": x["player_id"], "game_id": x.get("game_id"), "date": x["date"],
                "team": x.get("team"), "opp": x.get("opponent"),
                "name": f"{p.get('first_name', '')} {p.get('last_name', '')}".strip(),
                "pos": p.get("position"), "injury_status": p.get("injury_status"),
            }
            for c in STAT_COLS:
                rec[c] = s.get(c)
            # Sleeper reports seconds played as "sp" in every season but "min" only in some.
            if s.get("sp") is not None:
                rec["min"] = s["sp"] / 60.0
            if kind == "proj":
                rec["proj_gp"] = s.get("gp")
            out.append(rec)
    df = pd.DataFrame(out)
    if df.empty:
        return df
    df["date"] = pd.to_datetime(df["date"])
    df["season"] = season
    return df


def with_sleeper_projections(df, proj):
    proj = proj[proj.proj_gp > 0]
    cols = proj[["player_id", "game_id", *[c.removeprefix("sl_") for c in SLEEPER_COLS]]]
    df = df.merge(cols.set_axis(["player_id", "game_id", *SLEEPER_COLS], axis=1), on=["player_id", "game_id"], how="left")
    covered = df["game_id"].isin(proj["game_id"])
    df["expected"] = df["sl_min"].notna().astype(int).where(covered, df["played"])
    return df


def load_games(seasons=(2024, 2025, 2026)):
    frames = []
    for season in seasons:
        g = _load_rows(season, "stats")
        sched = load_schedule(season)
        done = sched[sched.status == "complete"]
        g = g[g.game_id.isin(done.game_id) & ~g.player_id.astype(str).str.startswith("TEAM_")]
        g = g.drop_duplicates(["player_id", "game_id"])
        g = g.merge(done[["game_id", "team", "home", "team_pts", "opp_pts", "starters"]],
                    on=["game_id", "team"], how="left")
        g["started"] = [int(pid in st) if isinstance(st, list) else 0 for pid, st in zip(g.player_id, g.starters)]
        frames.append(g.drop(columns=["starters"]))
    df = pd.concat(frames, ignore_index=True)
    df[STAT_COLS] = df[STAT_COLS].astype(float).fillna(0.0)
    df["played"] = (df["min"] > 0).astype(int)
    df = with_sleeper_projections(df, pd.concat([load_sleeper_projections(s) for s in seasons]))
    return df.sort_values(["date", "game_id", "player_id"]).reset_index(drop=True)


def load_sleeper_projections(season=2026):
    p = _load_rows(season, "proj")
    p[STAT_COLS] = p[STAT_COLS].astype(float).fillna(0.0)
    return p.drop_duplicates(["player_id", "game_id"])


if __name__ == "__main__":
    df = load_games()
    print(df.shape, df.date.min(), df.date.max())
    print(df.groupby("season").agg(rows=("player_id", "size"), played=("played", "sum")))
    print(df[df.played == 1][["min", "pts", "reb", "ast"]].describe().T)
