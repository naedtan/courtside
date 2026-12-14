"""Courtside API. Run with:  uvicorn app.main:app --port 8000"""
from __future__ import annotations

import json
import logging
import threading
from contextlib import asynccontextmanager

import pandas as pd
import requests
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import config, data, slates

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

from scoring import EVENT_STATS, RATE_STATS, SLEEPER_DEFAULT, fantasy_points  # noqa: E402  (model/scoring.py)
from dataset import STAT_COLS  # noqa: E402

# Scoring keys the model can apply. Anything else in a league's settings is reported as ignored.
SUPPORTED = set(STAT_COLS) - {"min"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    if config.AUTO_REFRESH:
        threading.Thread(target=data.scheduler, name="refresh-loop", daemon=True).start()
    yield


app = FastAPI(title="Courtside", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1024)


def parse_scoring(scoring: str | None) -> dict:
    if not scoring:
        return SLEEPER_DEFAULT
    try:
        weights = {k: float(v) for k, v in json.loads(scoring).items() if k in SUPPORTED}
    except (ValueError, AttributeError):
        raise HTTPException(400, "scoring must be a JSON object of Sleeper scoring keys to numbers.")
    return weights or SLEEPER_DEFAULT


@app.get("/api/state")
def state():
    sched = data.schedule() if data.has_data() else None
    today = data.today_et()
    days = []
    if sched is not None:
        upcoming = sched[sched.date >= pd.Timestamp(today)]
        home = upcoming[upcoming.home == 1]
        by_day = home.groupby("date").agg(games=("game_id", "size"),
                                          pending=("status", lambda s: int((s != "complete").sum()))).head(7)
        days = [{"date": d.strftime("%Y-%m-%d"), "games": int(r.games), "pending": int(r.pending)}
                for d, r in by_day.iterrows()]
    return {"today": today, "season": config.SEASON, "days": days, **data.state()}


@app.post("/api/refresh")
def refresh():
    return {"started": data.refresh(force=True)}


@app.get("/api/slate")
def slate(date: str, scoring: str | None = None):
    weights = parse_scoring(scoring)
    result = slates.get(date, weights)
    if data.has_data():
        sched = data.schedule()
        games = sched[(sched.date == pd.Timestamp(date)) & (sched.home == 1)]
        result["games"] = [{"game_id": g.game_id, "home": g.team, "away": g.opp, "status": g.status,
                            "home_pts": None if pd.isna(g.team_pts) else int(g.team_pts),
                            "away_pts": None if pd.isna(g.opp_pts) else int(g.opp_pts)}
                           for g in games.itertuples()]
    return result


@app.get("/api/players/{player_id}")
def player(player_id: str, scoring: str | None = None, n: int = Query(15, ge=1, le=82)):
    weights = parse_scoring(scoring)
    df = data.games()
    df = df[(df.player_id.astype(str) == player_id) & (df.season == config.SEASON)]
    if df.empty:
        raise HTTPException(404, "No games this season for that player.")
    played = df[df.played == 1].copy()
    played["fpts"] = fantasy_points(played, weights).round(1)
    recent = played.sort_values("date", ascending=False).head(n)
    last = df.sort_values("date").iloc[-1]
    stat_keys = RATE_STATS + ["min"]
    return {
        "player_id": player_id,
        "name": last["name"], "team": last["team"], "pos": last.get("pos"),
        "season_avg": {k: round(float(played[k].mean()), 1) for k in stat_keys + ["fpts"]} if len(played) else {},
        "games_played": int(len(played)),
        "games_missed": int((df.played == 0).sum()),
        "games": [{
            "date": r.date.strftime("%Y-%m-%d"), "opp": r.opp, "home": bool(r.home == 1),
            "started": bool(r.started), "fpts": float(r.fpts),
            **{k: round(float(getattr(r, k)), 1) for k in stat_keys},
        } for r in recent.itertuples()],
    }


@app.get("/api/sleeper/league/{league_id}")
def sleeper_league(league_id: str):
    if not league_id.isdigit():
        raise HTTPException(400, "A Sleeper league ID is the long number in your league's URL.")
    try:
        r = requests.get(f"https://api.sleeper.app/v1/league/{league_id}", timeout=15)
        r.raise_for_status()
        league = r.json()
    except requests.RequestException:
        raise HTTPException(503, "Couldn't reach Sleeper. Try again in a minute.")
    if not league:
        raise HTTPException(404, "Sleeper has no league with that ID.")
    if league.get("sport") != "nba":
        raise HTTPException(400, "That league isn't an NBA league.")
    settings = league.get("scoring_settings") or {}
    return {
        "id": league_id, "name": league.get("name"),
        "scoring": {k: float(v) for k, v in settings.items() if k in SUPPORTED and v},
        "ignored": sorted(k for k, v in settings.items() if k not in SUPPORTED and v),
    }


@app.get("/api/health")
def health():
    return {"ok": True}


# Production: serve the built frontend (npm run build) from this process.
DIST = config.ROOT / "web" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        file = (DIST / path).resolve()
        if path and file.is_file() and file.is_relative_to(DIST.resolve()):
            return FileResponse(file)
        return FileResponse(DIST / "index.html")
