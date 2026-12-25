def availability(projections: list[dict], date: str) -> dict:
    out: dict[str, dict] = {}
    for x in projections:
        if x["date"] != date or str(x["player_id"]).startswith("TEAM_"):
            continue
        status = (x.get("player") or {}).get("injury_status")
        expected = ((x.get("stats") or {}).get("gp") or 0) > 0
        out.setdefault(x["team"], {})[str(x["player_id"])] = [status, expected]
    return out


def changed_players(before: dict, after: dict, teams: set[str]) -> list[str]:
    changed = []
    for team in teams:
        old, new = before.get(team, {}), after.get(team, {})
        changed += [pid for pid in old.keys() | new.keys() if old.get(pid) != new.get(pid)]
    return sorted(changed)
