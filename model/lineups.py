import re
import unicodedata

import requests

SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
CORE = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba"
ESPN_TEAM = {"GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}


def _get(url, **params):
    r = requests.get(url, params=params, timeout=30)
    r.raise_for_status()
    return r.json()


def team_code(espn_code: str) -> str:
    return ESPN_TEAM.get(espn_code, espn_code)


def posted_starters(date: str) -> dict[str, list[int]]:
    out = {}
    for event in _get(f"{SITE}/scoreboard", dates=date.replace("-", ""))["events"]:
        for side in event["competitions"][0]["competitors"]:
            url = f"{CORE}/events/{event['id']}/competitions/{event['id']}/competitors/{side['id']}/roster"
            r = requests.get(url, timeout=30)
            # ESPN has no roster for a game until a few hours before tip-off, and names starters in it only minutes before.
            if r.status_code == 404:
                continue
            r.raise_for_status()
            five = sorted(p["playerId"] for p in r.json()["entries"] if p.get("starter"))
            if len(five) == 5:
                out[team_code(side["team"]["abbreviation"])] = five
    return out


def starter_names(starters: dict[str, list[int]]) -> dict[str, list[str]]:
    return {team: [_get(f"{CORE}/athletes/{i}")["fullName"] for i in ids] for team, ids in starters.items()}


def name_key(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r" (jr|sr|ii|iii|iv)$", "", re.sub(r"[^a-z ]", "", plain))


def newly_posted(before: dict, after: dict, teams: set[str]) -> list[str]:
    return sorted(t for t in teams if t in after and after[t] != before.get(t))
