from __future__ import annotations

import json
import math
from datetime import datetime
from pathlib import Path

import pandas as pd

from scoring import fantasy_points

MIN_NIGHTS = 10


def day_path(root: Path, date: str) -> Path:
    return root / "days" / f"{date}.json"


def compact(payload) -> str:
    return json.dumps(payload, separators=(",", ":"))


def tip_times(weeks: list[dict]) -> dict:
    return {(g["date"], team): g["time"] for w in weeks for team, games in w["teams"].items() for g in games if g["time"]}


def save_projections(root: Path, slate: dict, tips: dict, weights: dict, made_at: datetime) -> int:
    path = day_path(root, slate["date"])
    day = json.loads(path.read_text()) if path.exists() else {"date": slate["date"], "games": {}}
    saved = 0
    for g in slate["games"]:
        tip = tips.get((slate["date"], g["home"]))
        if g["status"] != "pre_game" or not tip or made_at >= datetime.fromisoformat(tip):
            continue
        day["games"][g["game_id"]] = {
            "home": g["home"], "away": g["away"], "tip": tip,
            "made_at": made_at.strftime("%Y-%m-%dT%H:%M:%SZ"), "weights": weights,
            "players": [{"id": r["player_id"], "name": r["name"], "team": r["team"], "ours": r["fpts"], "sleeper": r["sleeper_fpts"]}
                        for r in slate["rows"] if r["game_id"] == g["game_id"] and not r.get("out") and r["sleeper_fpts"]],
        }
        saved += 1
    if saved:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(day, indent=1) + "\n")
    return saved


def score_day(day: dict, results: pd.DataFrame) -> dict | None:
    played = results[(results.date == pd.Timestamp(day["date"])) & (results.played == 1)]
    actual = {(r["game_id"], str(r["player_id"])): r for r in played.to_dict("records")}
    players, games = [], []
    for game_id, g in day["games"].items():
        scored = [{**p, "opp": g["away"] if p["team"] == g["home"] else g["home"], "home": p["team"] == g["home"],
                   "actual": round(float(fantasy_points(actual[game_id, p["id"]], g["weights"])), 1)}
                  for p in g["players"] if (game_id, p["id"]) in actual]
        if scored:
            games.append(g)
            players += scored
    if not players:
        return None
    return {"date": day["date"], "games": len(games), "saved_from": min(g["made_at"] for g in games),
            "saved_to": max(g["made_at"] for g in games), "players": sorted(players, key=lambda p: -p["actual"])}


def misses(players: list[dict]) -> dict:
    ours = [abs(p["ours"] - p["actual"]) for p in players]
    sleeper = [abs(p["sleeper"] - p["actual"]) for p in players]
    return {"players": len(players), "ours": round(sum(ours) / len(ours), 3), "sleeper": round(sum(sleeper) / len(sleeper), 3),
            "ours_closer": sum(o < s - 1e-9 for o, s in zip(ours, sleeper)),
            "sleeper_closer": sum(s < o - 1e-9 for o, s in zip(ours, sleeper))}


def verdict(nights: list[list[dict]]) -> str:
    if len(nights) < MIN_NIGHTS:
        return "early"
    leads = [[abs(p["sleeper"] - p["actual"]) - abs(p["ours"] - p["actual"]) for p in night] for night in nights]
    n = sum(len(night) for night in leads)
    lead = sum(sum(night) for night in leads) / n
    spread = sum((sum(night) - lead * len(night)) ** 2 for night in leads)
    margin = 2 * math.sqrt(spread * len(leads) / (len(leads) - 1)) / n
    if abs(lead) <= margin:
        return "close"
    return "ours" if lead > 0 else "sleeper"


def publish(root: Path, out: Path, results: pd.DataFrame, scoring_name: str) -> dict:
    days = [json.loads(f.read_text()) for f in sorted((root / "days").glob("*.json"))]
    nights = [n for n in (score_day(d, results) for d in days) if n]
    (out / "record").mkdir(parents=True, exist_ok=True)
    for night in nights:
        (out / "record" / f"{night['date']}.json").write_text(compact(night))
    summary = {
        "scoring": scoring_name,
        "verdict": verdict([n["players"] for n in nights]),
        "total": misses([p for n in nights for p in n["players"]]) if nights else None,
        "nights": [{k: v for k, v in n.items() if k != "players"} | misses(n["players"]) for n in reversed(nights)],
    }
    (out / "record.json").write_text(compact(summary))
    return summary
