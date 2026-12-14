"""Download per-game box scores, projections and schedules from Sleeper's public API.

Usage:  python fetch.py 2025 2026        (seasons are Sleeper season years, 2026 = 2026-27)

Writes JSON to model/data/<season>/. Re-run any time; completed weeks are cheap to refetch.
"""
import json
import sys
import time
from pathlib import Path

import requests

BASE = "https://api.sleeper.app"
DATA = Path(__file__).parent / "data"


def get(url):
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=90)
            r.raise_for_status()
            return r.json()
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(2)


def fetch_season(season: int, with_proj: bool):
    out = DATA / str(season)
    out.mkdir(parents=True, exist_ok=True)
    sched = get(f"{BASE}/schedule/nba/regular/{season}")
    (out / "schedule.json").write_text(json.dumps(sched))
    last_week = max(g["week"] for g in sched)
    for w in range(1, last_week + 1):
        stats = get(f"{BASE}/stats/nba/{season}/{w}?season_type=regular")
        (out / f"stats_w{w}.json").write_text(json.dumps(stats))
        if with_proj:
            proj = get(f"{BASE}/projections/nba/{season}/{w}?season_type=regular")
            (out / f"proj_w{w}.json").write_text(json.dumps(proj))
        print(f"{season} week {w}: {len(stats)} stat rows")

if __name__ == "__main__":
    seasons = [int(s) for s in sys.argv[1:]] or [2025, 2026]
    current = max(seasons)
    for s in seasons:
        fetch_season(s, with_proj=(s == current))
