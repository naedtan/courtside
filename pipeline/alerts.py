from __future__ import annotations

import json
import math
import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("OUT_DIR", ROOT / "web" / "public" / "data"))
STATE = Path(os.environ.get("ALERT_STATE", ROOT / "model" / "data" / "alerts-state.json"))
SLEEPER = "https://api.sleeper.app/v1"
SITE = "https://nearcourtside.vercel.app"


def log(msg: str) -> None:
    print(f"[alerts] {msg}", flush=True)


def sleeper(path: str):
    r = requests.get(SLEEPER + path, timeout=30)
    r.raise_for_status()
    return r.json()


def game_sd(fp: float) -> float:
    return 0.13 * fp + 4.3


def cdf(z: float) -> float:
    return (1 + math.erf(z / math.sqrt(2))) / 2


def exp_max(mu: float, sd: float, c: float) -> float:
    if sd <= 0:
        return max(mu, c)
    d = (mu - c) / sd
    return mu * cdf(d) + sd * math.exp(-d * d / 2) / math.sqrt(2 * math.pi) + c * cdf(-d)


def player_games(pid: str, history: dict, week: dict, slates: dict) -> tuple[list[dict], list[dict]]:
    played = {g["date"]: g for g in history.get("games", [])}
    avg = (history.get("season_avg") or {}).get("fpts", 0.0)
    done, ahead = [], []
    for g in week["teams"].get(history.get("team"), []):
        if g["status"] == "complete":
            box = played.get(g["date"])
            done.append({**g, "actual": box["fpts"] if box else 0.0})
            continue
        slate = slates.get(g["date"])
        row = next((r for r in slate["rows"] if r["player_id"] == pid), None) if slate else None
        proj = 0.0 if slate and (not row or row.get("out")) else row["fpts"] if row else avg
        ahead.append({**g, "proj": proj})
    return done, ahead


def lock_call(done: list[dict], ahead: list[dict], counted: float | None) -> dict | None:
    if not done or not ahead or ahead[0]["status"] != "pre_game":
        return None
    if counted and any(abs(c["actual"] - counted) < 0.05 for c in done[:-1]):
        return None
    cont = None
    for g in reversed(ahead):
        cont = g["proj"] if cont is None else exp_max(g["proj"], game_sd(g["proj"]), cont)
    latest = done[-1]
    if latest["actual"] < cont:
        return None
    return {"date": latest["date"], "score": latest["actual"], "next": ahead[0], "wait": cont}


def injury_changes(before: dict, now: dict) -> list[tuple[str, str | None, str | None]]:
    return [(pid, before.get(pid), now.get(pid)) for pid in sorted(set(before) | set(now))
            if before.get(pid) != now.get(pid)]


def when(iso: str | None, tz: ZoneInfo) -> str:
    if not iso:
        return "at its next game"
    t = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(tz)
    return f"before tip-off {t.strftime('%a %-I:%M %p')}"


def injury_message(name: str, before: str | None, now: str | None, note: str | None) -> dict:
    if now is None:
        return {"title": f"{name} is off the injury report", "body": f"Was {before}.", "tags": "white_check_mark"}
    detail = f" ({note})" if note else ""
    was = f" (was {before})" if before else ""
    return {"title": f"{name}: {now}{detail}", "body": f"Injury status changed{was}.", "tags": "warning",
            "priority": 4 if now in ("Out", "Doubtful", "IR", "Sus") else 3}


def lock_message(name: str, call: dict, tz: ZoneInfo) -> dict:
    nxt = call["next"]
    opp = f"{'vs' if nxt['home'] else '@'} {nxt['opp']}"
    return {"title": f"Lock {name}: {call['score']:.1f}",
            "body": f"Lock it {when(nxt.get('time'), tz)} ({opp}). Waiting is worth about {call['wait']:.1f}.",
            "tags": "lock", "priority": 4}


def send(topic: str, msg: dict) -> None:
    requests.post("https://ntfy.sh/", timeout=30, json={
        "topic": topic, "title": msg["title"], "message": msg["body"], "tags": [msg["tags"]],
        "priority": msg.get("priority", 3), "click": SITE,
    }).raise_for_status()


def my_team(league_id: str, username: str, week: int) -> tuple[dict, dict]:
    league = sleeper(f"/league/{league_id}")
    user = sleeper(f"/user/{username}")
    if not user:
        raise SystemExit(f"No Sleeper user named {username}.")
    roster = next((r for r in sleeper(f"/league/{league_id}/rosters")
                   if r["owner_id"] == user["user_id"] or user["user_id"] in (r.get("co_owners") or [])), None)
    if not roster:
        raise SystemExit(f"{username} has no team in league {league_id}.")
    match = next((m for m in sleeper(f"/league/{league_id}/matchups/{week}") or []
                  if m["roster_id"] == roster["roster_id"]), {})
    return league, {"players": match.get("players") or roster.get("players") or [],
                    "starters": [p for p in match.get("starters") or roster.get("starters") or [] if p != "0"],
                    "points": match.get("players_points") or {}}


def main() -> None:
    topic = os.environ.get("NTFY_TOPIC", "").strip()
    league_id = os.environ.get("SLEEPER_LEAGUE_ID", "").strip()
    username = os.environ.get("SLEEPER_USERNAME", "").strip()
    if not (topic and league_id and username):
        log("Set NTFY_TOPIC, SLEEPER_LEAGUE_ID and SLEEPER_USERNAME to get phone alerts.")
        return
    tz = ZoneInfo(os.environ.get("ALERT_TZ") or "UTC")
    weeks = json.loads((DATA / "weeks.json").read_text())
    if not weeks:
        log("No games scheduled.")
        return
    week = weeks[0]
    players = json.loads((DATA / "players.json").read_text())
    slates = {p.stem.removeprefix("slate-"): json.loads(p.read_text()) for p in DATA.glob("slate-*.json")}
    league, team = my_team(league_id, username, week["week"])

    injuries = {pid: players[pid]["injury"] for pid in team["players"] if players.get(pid, {}).get("injury")}
    locks = {}
    if (league.get("settings") or {}).get("game_mode") == 1:
        for pid in team["starters"]:
            if pid in players:
                call = lock_call(*player_games(pid, players[pid], week, slates), team["points"].get(pid))
                if call:
                    locks[f"{call['date']}:{pid}"] = (pid, call)

    first_run = not STATE.exists()
    state = {} if first_run else json.loads(STATE.read_text())
    outbox = []
    if first_run:
        outbox.append({"title": "Courtside alerts are on",
                       "body": f"Watching {len(team['players'])} players on your roster in {league.get('name')}.",
                       "tags": "basketball"})
    else:
        for pid, before, now in injury_changes(state.get("injuries", {}), injuries):
            if pid in players:
                outbox.append(injury_message(players[pid]["name"], before, now, players[pid].get("injury_note")))
        sent = set(state.get("locks", []))
        for key, (pid, call) in locks.items():
            if key not in sent:
                outbox.append(lock_message(players[pid]["name"], call, tz))

    for msg in outbox:
        send(topic, msg)
        log(f"Sent: {msg['title']}")
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps({"injuries": injuries,
                                 "locks": sorted(set(state.get("locks", [])) | set(locks))[-200:]}))
    log(f"{len(outbox)} alerts sent")


if __name__ == "__main__":
    main()
