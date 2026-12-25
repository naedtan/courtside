from __future__ import annotations

import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "model"))

import requests  # noqa: E402

import fetch  # noqa: E402
from lineups import newly_posted, posted_starters  # noqa: E402
from news import availability, changed_players  # noqa: E402

ET = ZoneInfo("America/New_York")
UPDATE_WORKFLOW = "projections.yml"
WATCH_WORKFLOW = "watch.yml"
LEAD = timedelta(hours=3)
LOOKAHEAD = timedelta(hours=6)
MAX_AGE = timedelta(minutes=60)
MIN_GAP = timedelta(minutes=10)
POLL = timedelta(minutes=5)
# GitHub stops a job after 6 hours.
SHIFT = timedelta(hours=5, minutes=30)
MAX_ERRORS = 6
USUAL_TIPOFF_HOUR = 19


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def tipoffs(weeks: list[dict], today: str) -> dict[str, datetime]:
    usual = datetime.fromisoformat(today).replace(hour=USUAL_TIPOFF_HOUR, tzinfo=ET)
    return {team: datetime.fromisoformat(g["time"]) if g["time"] else usual
            for week in weeks for team, games in week["teams"].items() for g in games if g["date"] == today}


def update_reason(now: datetime, today: str, generated_at: datetime, published: dict, live: dict, starters: dict, teams: set[str]) -> str | None:
    if published["date"] != today:
        return "the published projections are from another day"
    changed = changed_players(published["teams"], live, teams)
    if changed:
        return f"availability changed for {len(changed)} players"
    announced = newly_posted(published.get("starters", {}), starters, teams)
    if announced:
        return f"starting lineups posted for {', '.join(announced)}"
    if now - generated_at >= MAX_AGE:
        return "projections are over an hour old"
    return None


def can_start(now: datetime, run: dict | None) -> bool:
    if run is None:
        return True
    if run["status"] != "completed":
        return False
    gap = MIN_GAP if run["conclusion"] == "success" else MAX_AGE
    return now - datetime.fromisoformat(run["created_at"]) >= gap


def github(method: str, path: str, **kwargs) -> requests.Response:
    r = requests.request(method, f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/actions/workflows/{path}",
                         headers={"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"}, timeout=30, **kwargs)
    r.raise_for_status()
    return r


def site(name: str):
    r = requests.get(f"{os.environ['SITE_URL']}/data/{name}", timeout=30)
    r.raise_for_status()
    return r.json()


def already_watching() -> bool:
    mine, previous = int(os.environ["GITHUB_RUN_ID"]), os.environ.get("PREVIOUS_RUN")
    runs = github("GET", f"{WATCH_WORKFLOW}/runs", params={"status": "in_progress"}).json()["workflow_runs"]
    return any(r["id"] < mine and str(r["id"]) != previous for r in runs)


def todays_starters(today: str) -> dict:
    try:
        return posted_starters(today)
    except requests.RequestException as e:
        log(f"No starting lineups ({e})")
        return {}


def check(now: datetime, today: str, week: int, teams: set[str]) -> None:
    runs = github("GET", f"{UPDATE_WORKFLOW}/runs", params={"per_page": 1}).json()["workflow_runs"]
    if not can_start(now, runs[0] if runs else None):
        return
    meta = site("meta.json")
    live = availability(fetch.get(f"{fetch.BASE}/projections/nba/{meta['season']}/{week}?season_type=regular"), today)
    generated_at = datetime.fromtimestamp(meta["generated_at"], timezone.utc)
    reason = update_reason(now, today, generated_at, site("news.json"), live, todays_starters(today), teams)
    if reason:
        log(f"Updating: {reason}")
        github("POST", f"{UPDATE_WORKFLOW}/dispatches", json={"ref": "main"})


def watch() -> None:
    if already_watching():
        log("Another run is already watching")
        return
    stop = datetime.now(timezone.utc) + SHIFT
    errors = 0
    while (now := datetime.now(timezone.utc)) < stop:
        today = now.astimezone(ET).strftime("%Y-%m-%d")
        pause = POLL
        try:
            weeks = site("weeks.json")
            tips = tipoffs(weeks, today)
            waiting = {team for team, tip in tips.items() if tip > now}
            if not waiting:
                log("No more tip-offs today")
                return
            opens = min(tips.values()) - LEAD
            if opens - now > LOOKAHEAD:
                log(f"First update window opens at {opens:%H:%M} UTC, too far off to wait")
                return
            if now < opens:
                log(f"Waiting until {opens:%H:%M} UTC")
                pause = min(opens, stop) - now
            else:
                week = next(w["week"] for w in weeks if today in w["dates"])
                check(now, today, week, waiting)
            errors = 0
        except requests.RequestException as e:
            errors += 1
            log(f"Check failed ({e})")
            if errors >= MAX_ERRORS:
                raise
        time.sleep(pause.total_seconds())
    log("Handing over to a new run")
    github("POST", f"{WATCH_WORKFLOW}/dispatches", json={"ref": "main", "inputs": {"previous_run": os.environ["GITHUB_RUN_ID"]}})


if __name__ == "__main__":
    watch()
