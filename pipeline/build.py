from __future__ import annotations

import json
import os
import shutil
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "model"
OUT = Path(os.environ.get("OUT_DIR", ROOT / "web" / "public" / "data"))
sys.path.insert(0, str(MODEL))

import pandas as pd  # noqa: E402
import requests  # noqa: E402

import fetch  # noqa: E402
from dataset import STAT_COLS, load_games, load_schedule  # noqa: E402
from lineups import posted_starters, starter_names, team_code  # noqa: E402
from news import availability  # noqa: E402
from project import SlateProjector, sleeper_positions  # noqa: E402
from scoring import SLEEPER_DEFAULT, fantasy_points  # noqa: E402

# Sleeper names a season by its starting year: 2026 is the 2026-27 season.
SEASON = int(os.environ.get("SEASON", "2026"))
TRAIN_SEASONS = (SEASON - 2, SEASON - 1, SEASON)
DAYS_AHEAD = int(os.environ.get("DAYS_AHEAD", "8"))
SUPPORTED = set(STAT_COLS) - {"min"}
RECENT = 10


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def current_week(sched: list[dict], today: str) -> int:
    upcoming = [g["week"] for g in sched if g["date"] >= today]
    return min(upcoming) if upcoming else max(g["week"] for g in sched)


def raw_schedule() -> list[dict]:
    return json.loads((fetch.DATA / str(SEASON) / "schedule.json").read_text())


def refresh_data(today: str) -> None:
    for past in TRAIN_SEASONS[:-1]:
        if not (fetch.DATA / str(past) / "proj_w1.json").exists():
            log(f"Downloading season {past} (once)")
            fetch.fetch_season(past)

    out = fetch.DATA / str(SEASON)
    out.mkdir(parents=True, exist_ok=True)
    sched = fetch.get(f"{fetch.BASE}/schedule/nba/regular/{SEASON}")
    (out / "schedule.json").write_text(json.dumps(sched))
    current = current_week(sched, today)
    for w in range(1, current + 1):
        stats, proj = out / f"stats_w{w}.json", out / f"proj_w{w}.json"
        # Sleeper keeps applying stat corrections to the previous week.
        recent = w >= current - 1
        if recent or not stats.exists():
            stats.write_text(json.dumps(fetch.get(f"{fetch.BASE}/stats/nba/{SEASON}/{w}?season_type=regular")))
        if recent or not proj.exists():
            proj.write_text(json.dumps(fetch.get(f"{fetch.BASE}/projections/nba/{SEASON}/{w}?season_type=regular")))
    log(f"Sleeper data current through week {current}")


def scoring() -> dict:
    league_id = os.environ.get("SLEEPER_LEAGUE_ID", "").strip()
    if not league_id:
        return {"name": "Sleeper default", "league_id": None, "weights": SLEEPER_DEFAULT, "ignored": []}
    resp = requests.get(f"https://api.sleeper.app/v1/league/{league_id}", timeout=30)
    resp.raise_for_status()
    league = resp.json()
    if not league or league.get("sport") != "nba":
        raise SystemExit(f"SLEEPER_LEAGUE_ID {league_id} is not an NBA league on Sleeper.")
    settings = league.get("scoring_settings") or {}
    return {
        "name": league.get("name") or f"League {league_id}",
        "league_id": league_id,
        "weights": {k: float(v) for k, v in settings.items() if k in SUPPORTED and v},
        "ignored": sorted(k for k, v in settings.items() if k not in SUPPORTED and v),
    }


def slate_days(sched: pd.DataFrame, today: str) -> list[dict]:
    end = (pd.Timestamp(today) + timedelta(days=DAYS_AHEAD)).strftime("%Y-%m-%d")
    home = sched[(sched.home == 1) & (sched.date >= pd.Timestamp(today)) & (sched.date < pd.Timestamp(end))]
    days = []
    for date, g in home.groupby("date"):
        days.append({
            "date": date.strftime("%Y-%m-%d"),
            "games": [{"game_id": r.game_id, "home": r.team, "away": r.opp, "status": r.status,
                       "home_pts": None if pd.isna(r.team_pts) else int(r.team_pts),
                       "away_pts": None if pd.isna(r.opp_pts) else int(r.opp_pts)} for r in g.itertuples()],
        })
    return days


def tipoffs(dates: list[str]) -> dict:
    try:
        out = {}
        for day in pd.date_range(dates[0], dates[-1]):
            r = requests.get("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
                             params={"dates": day.strftime("%Y%m%d")}, timeout=30)
            r.raise_for_status()
            for ev in r.json().get("events", []):
                when = pd.Timestamp(ev["date"])
                et = when.tz_convert("America/New_York").strftime("%Y-%m-%d")
                for c in ev["competitions"][0]["competitors"]:
                    if c.get("homeAway") == "home":
                        code = c["team"]["abbreviation"]
                        out[(et, team_code(code))] = when.strftime("%Y-%m-%dT%H:%M:%SZ")
        log(f"Tip-off times for {len(out)} games")
        return out
    except (requests.RequestException, KeyError, IndexError, ValueError) as e:
        log(f"No tip-off times ({e})")
        return {}


# Sleeper fantasy weeks run Monday to Sunday.
def weeks(sched: list[dict], today: str, times_for=None) -> list[dict]:
    if not any(g["date"] >= today for g in sched):
        return []
    times_for = times_for or tipoffs
    current = current_week(sched, today)
    out = []
    for w in (current, current + 1):
        games = sorted((g for g in sched if g["week"] == w), key=lambda g: g["date"])
        if not games:
            continue
        start = pd.Timestamp(games[0]["date"]) - pd.Timedelta(days=pd.Timestamp(games[0]["date"]).weekday())
        times = times_for([games[0]["date"], games[-1]["date"]])
        teams: dict[str, list] = {}
        for g in games:
            tip = times.get((g["date"], g["home"]["team"]))
            for side, other, home in (("home", "away", True), ("away", "home", False)):
                teams.setdefault(g[side]["team"], []).append({
                    "date": g["date"], "opp": g[other]["team"], "home": home, "status": g["status"], "time": tip,
                })
        out.append({"week": w, "dates": [(start + pd.Timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)],
                    "teams": teams})
    return out


def todays_starters(today: str) -> tuple[dict, dict]:
    try:
        starters = posted_starters(today)
        names = starter_names(starters)
    except (requests.RequestException, KeyError) as e:
        log(f"No starting lineups ({e})")
        return {}, {}
    log(f"Starting lineups posted for {len(starters)} teams")
    return starters, names


def current_projections(sched: list[dict], today: str) -> list[dict]:
    path = fetch.DATA / str(SEASON) / f"proj_w{current_week(sched, today)}.json"
    return json.loads(path.read_text()) if path.exists() else []


def player_status(projections: list[dict]) -> dict:
    out = {}
    for x in projections:
        p = x.get("player") or {}
        status = {"positions": sleeper_positions(p)}
        if p.get("injury_status"):
            status |= {"injury": p["injury_status"], "injury_note": p.get("injury_body_part")}
        out[str(x["player_id"])] = status
    return out


def player_history(games: pd.DataFrame, weights: dict) -> dict:
    df = games[games.season == SEASON].copy()
    df["fpts"] = fantasy_points(df, weights)
    out = {}
    for pid, g in df.groupby("player_id"):
        played = g[g.played == 1].sort_values("date", ascending=False)
        keys = ["min", "pts", "reb", "ast", "stl", "blk", "to", "tpm", "dd", "td", "fpts"]
        last = g.sort_values("date").iloc[-1]
        out[str(pid)] = {
            "name": last["name"], "team": last["team"], "pos": last.get("pos"),
            "games_played": int(len(played)),
            "games_missed": int((g.played == 0).sum()),
            "season_avg": {k: round(float(played[k].mean()), 1) for k in keys} if len(played) else {},
            "games": [{"date": r.date.strftime("%Y-%m-%d"), "opp": r.opp, "home": bool(r.home == 1),
                       **{k: round(float(getattr(r, k)), 1) for k in keys}}
                      for r in played.head(RECENT).itertuples()],
        }
    return out


def write(name: str, payload) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(payload, separators=(",", ":")))


def write_players(history: dict) -> None:
    shutil.rmtree(OUT / "players", ignore_errors=True)
    (OUT / "players").mkdir(parents=True)
    for pid, player in history.items():
        write(f"players/{pid}.json", player)


def main() -> None:
    started = time.time()
    today = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
    if os.environ.get("SKIP_FETCH") != "1":
        refresh_data(today)
    score = scoring()
    log(f"Scoring: {score['name']}")

    days = slate_days(load_schedule(SEASON), today)
    written = []
    games = load_games(TRAIN_SEASONS)
    pending = [d for d in days if not all(g["status"] == "complete" for g in d["games"])]
    projector = SlateProjector(pending[0]["date"], score["weights"], SEASON, games) if pending else None
    if projector:
        log(f"Model trained in {time.time() - started:.0f}s")
    starters, names = todays_starters(today)
    for day in days:
        if all(g["status"] == "complete" for g in day["games"]):
            day["rows"] = 0
            continue
        t = time.time()
        rows = projector.rows(day["date"], names if day["date"] == today else None)
        write(f"slate-{day['date']}.json", {"date": day["date"], "games": day["games"], "rows": rows})
        day["rows"] = len(rows)
        written.append(day["date"])
        log(f"{day['date']}: {len(rows)} players projected in {time.time() - t:.0f}s")

    sched = raw_schedule()
    history = player_history(games, score["weights"])
    projections = current_projections(sched, today)
    for pid, status in player_status(projections).items():
        if pid in history:
            history[pid].update(status)
    write_players(history)
    write("weeks.json", weeks(sched, today))
    write("news.json", {"date": today, "teams": availability(projections, today), "starters": starters})
    write("meta.json", {
        "generated_at": time.time(),
        "today": today,
        "season": SEASON,
        "scoring": score,
        "days": [{"date": d["date"], "games": len(d["games"]), "projected": d["date"] in written} for d in days],
    })
    for f in OUT.glob("slate-*.json"):
        if f.stem.removeprefix("slate-") not in written:
            f.unlink()
    log(f"Done in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
