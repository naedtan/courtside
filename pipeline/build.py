"""Build the site's data: refresh Sleeper data, project upcoming slates, write JSON.

Runs in GitHub Actions on a schedule and on demand (see .github/workflows/projections.yml).
Run it locally the same way before `npm run dev`:

    pip install -r requirements.txt
    python pipeline/build.py                 # Sleeper default scoring
    SLEEPER_LEAGUE_ID=123 python pipeline/build.py

Writes web/public/data/{meta.json, slate-YYYY-MM-DD.json, players.json}.
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "model"
OUT = Path(os.environ.get("OUT_DIR", ROOT / "web" / "public" / "data"))
sys.path.insert(0, str(MODEL))  # the model's modules import each other by bare name

import pandas as pd  # noqa: E402
import requests  # noqa: E402

import fetch  # noqa: E402  model/fetch.py
from dataset import STAT_COLS, load_games, load_schedule  # noqa: E402
from scoring import SLEEPER_DEFAULT, fantasy_points  # noqa: E402

SEASON = int(os.environ.get("SEASON", "2026"))  # Sleeper season year: 2026 = 2026-27
DAYS_AHEAD = int(os.environ.get("DAYS_AHEAD", "8"))  # covers the rest of this Sleeper week
SUPPORTED = set(STAT_COLS) - {"min"}
RECENT = 10


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# --- data ----------------------------------------------------------------------

def refresh_data(today: str) -> None:
    """Download only what changed: past weeks are final, so they're fetched once."""
    prev = fetch.DATA / str(SEASON - 1)
    if not (prev / "schedule.json").exists():
        log(f"Downloading season {SEASON - 1} (once)")
        fetch.fetch_season(SEASON - 1, with_proj=False)

    out = fetch.DATA / str(SEASON)
    out.mkdir(parents=True, exist_ok=True)
    sched = fetch.get(f"{fetch.BASE}/schedule/nba/regular/{SEASON}")
    (out / "schedule.json").write_text(json.dumps(sched))
    upcoming = [g["week"] for g in sched if g["date"] >= today]
    current = min(upcoming) if upcoming else max(g["week"] for g in sched)
    for w in range(1, current + 1):
        stats, proj = out / f"stats_w{w}.json", out / f"proj_w{w}.json"
        recent = w >= current - 1  # last week can still get stat corrections
        if recent or not stats.exists():
            stats.write_text(json.dumps(fetch.get(f"{fetch.BASE}/stats/nba/{SEASON}/{w}?season_type=regular")))
        if recent or not proj.exists():
            proj.write_text(json.dumps(fetch.get(f"{fetch.BASE}/projections/nba/{SEASON}/{w}?season_type=regular")))
    log(f"Sleeper data current through week {current}")


def scoring() -> dict:
    league_id = os.environ.get("SLEEPER_LEAGUE_ID", "").strip()
    if not league_id:
        return {"name": "Sleeper default", "league_id": None, "weights": SLEEPER_DEFAULT, "ignored": []}
    league = requests.get(f"https://api.sleeper.app/v1/league/{league_id}", timeout=30).json()
    if not league or league.get("sport") != "nba":
        raise SystemExit(f"SLEEPER_LEAGUE_ID {league_id} is not an NBA league on Sleeper.")
    settings = league.get("scoring_settings") or {}
    return {
        "name": league.get("name") or f"League {league_id}",
        "league_id": league_id,
        "weights": {k: float(v) for k, v in settings.items() if k in SUPPORTED and v},
        "ignored": sorted(k for k, v in settings.items() if k not in SUPPORTED and v),
    }


# --- outputs -------------------------------------------------------------------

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


# ESPN's team codes that differ from Sleeper's.
ESPN_TEAM = {"GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}


def tipoffs(dates: list[str]) -> dict:
    """Tip-off times (UTC, ISO) keyed by (ET date, home team). Sleeper's schedule has dates only, so
    times come from ESPN's public scoreboard. Any failure just leaves the times out."""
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
                        out[(et, ESPN_TEAM.get(code, code))] = when.strftime("%Y-%m-%dT%H:%M:%SZ")
        log(f"Tip-off times for {len(out)} games")
        return out
    except Exception as e:  # noqa: BLE001 - times are a nice-to-have
        log(f"No tip-off times ({e})")
        return {}


def weeks(today: str) -> list[dict]:
    """This Sleeper week and next (Mon-Sun): every team's games, for the matchup view."""
    sched = json.loads((fetch.DATA / str(SEASON) / "schedule.json").read_text())
    current = next((g["week"] for g in sorted(sched, key=lambda g: g["date"]) if g["date"] >= today), None)
    if current is None:
        return []
    out = []
    for w in (current, current + 1):
        games = sorted((g for g in sched if g["week"] == w), key=lambda g: g["date"])
        if not games:
            continue
        start = pd.Timestamp(games[0]["date"]) - pd.Timedelta(days=pd.Timestamp(games[0]["date"]).weekday())
        times = tipoffs([games[0]["date"], games[-1]["date"]])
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


def injuries(today: str) -> dict:
    """Each player's current injury status, from Sleeper's projections for this week."""
    sched = json.loads((fetch.DATA / str(SEASON) / "schedule.json").read_text())
    upcoming = [g["week"] for g in sched if g["date"] >= today]
    path = fetch.DATA / str(SEASON) / f"proj_w{min(upcoming) if upcoming else max(g['week'] for g in sched)}.json"
    if not path.exists():
        return {}
    out = {}
    for x in json.loads(path.read_text()):
        p = x.get("player") or {}
        if p.get("injury_status"):
            out[str(x["player_id"])] = {"injury": p["injury_status"], "injury_note": p.get("injury_body_part")}
    return out


def player_history(games: pd.DataFrame, ids: set[str] | None, weights: dict) -> dict:
    """Recent games and season averages. ids=None means every player with a game this season."""
    df = games[games.season == SEASON].copy()
    if ids is not None:
        df = df[df.player_id.astype(str).isin(ids)]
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


def main() -> None:
    started = time.time()
    today = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
    if os.environ.get("SKIP_FETCH") != "1":
        refresh_data(today)
    score = scoring()
    log(f"Scoring: {score['name']}")

    from project import project_slate  # model/project.py (imports after data exists)

    days = slate_days(load_schedule(SEASON), today)
    ids: set[str] = set()
    written = []
    for day in days:
        if all(g["status"] == "complete" for g in day["games"]):
            day["rows"] = 0
            continue
        t = time.time()
        rows = project_slate(day["date"], score["weights"])
        write(f"slate-{day['date']}.json", {"date": day["date"], "games": day["games"], "rows": rows})
        ids |= {str(r["player_id"]) for r in rows}
        day["rows"] = len(rows)
        written.append(day["date"])
        log(f"{day['date']}: {len(rows)} players projected in {time.time() - t:.0f}s")

    history = player_history(load_games(), None, score["weights"])
    for pid, inj in injuries(today).items():
        if pid in history:
            history[pid].update(inj)
    write("players.json", history)
    write("weeks.json", weeks(today))
    write("meta.json", {
        "generated_at": time.time(),
        "today": today,
        "season": SEASON,
        "scoring": score,
        "days": [{"date": d["date"], "games": len(d["games"]), "projected": d["date"] in written} for d in days],
    })
    for f in OUT.glob("slate-*.json"):  # drop slates for days that have passed
        if f.stem.removeprefix("slate-") not in written:
            f.unlink()
    log(f"Done in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
