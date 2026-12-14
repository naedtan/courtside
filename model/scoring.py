import requests

SLEEPER_DEFAULT = {
    "pts": 0.5, "reb": 1.0, "ast": 1.0, "stl": 2.0, "blk": 2.0, "to": -1.0, "tpm": 0.5,
    "dd": 1.0, "td": 2.0, "bonus_pt_40p": 2.0, "bonus_pt_50p": 2.0,
}

RATE_STATS = ["pts", "reb", "ast", "stl", "blk", "to", "tpm"]
EVENT_STATS = ["dd", "td", "bonus_pt_40p", "bonus_pt_50p"]


def from_sleeper_league(league_id: str) -> dict:
    s = requests.get(f"https://api.sleeper.app/v1/league/{league_id}", timeout=30).json()["scoring_settings"]
    return {k: float(v) for k, v in s.items()}


def fantasy_points(row, weights=SLEEPER_DEFAULT):
    total = 0
    for k, w in weights.items():
        if k in row:
            total = total + w * row[k]
    return total
