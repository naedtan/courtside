import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import watch  # noqa: E402
from news import availability, changed_players  # noqa: E402

TODAY = "2026-12-23"
NOW = datetime(2026, 12, 23, 23, 0, tzinfo=timezone.utc)


def projection(pid, team, status=None, gp=1.0, date=TODAY):
    return {"player_id": pid, "team": team, "date": date, "player": {"injury_status": status}, "stats": {"gp": gp} if gp else {}}


def test_availability_keeps_todays_players_by_team():
    rows = [projection("1", "BOS"), projection("2", "BOS", "Out", None), projection("3", "LAL", date="2026-12-24"), projection("TEAM_BOS", "BOS")]
    assert availability(rows, TODAY) == {"BOS": {"1": [None, True], "2": ["Out", False]}}


def test_changed_players_ignores_teams_that_tipped_off():
    before = {"BOS": {"1": [None, True]}, "LAL": {"2": [None, True]}}
    after = {"BOS": {"1": ["Out", False]}, "LAL": {"2": ["Out", False]}}
    assert changed_players(before, after, {"LAL"}) == ["2"]


def test_tipoffs_falls_back_to_the_usual_hour():
    weeks = [{"teams": {"BOS": [{"date": TODAY, "time": "2026-12-24T00:30:00Z"}], "LAL": [{"date": TODAY, "time": None}],
                        "MIA": [{"date": "2026-12-25", "time": None}]}}]
    assert watch.tipoffs(weeks, TODAY) == {"BOS": datetime(2026, 12, 24, 0, 30, tzinfo=timezone.utc),
                                           "LAL": datetime(2026, 12, 24, 0, 0, tzinfo=timezone.utc)}


@pytest.mark.parametrize("age_min, live, date, expected", [
    (20, {"BOS": {"1": [None, True]}}, TODAY, None),
    (20, {"BOS": {"1": ["Out", False]}}, TODAY, "availability changed for 1 players"),
    (60, {"BOS": {"1": [None, True]}}, TODAY, "projections are over an hour old"),
    (20, {"BOS": {"1": [None, True]}}, "2026-12-22", "the published projections are from another day"),
])
def test_update_reason(age_min, live, date, expected):
    published = {"date": date, "teams": {"BOS": {"1": [None, True]}}}
    assert watch.update_reason(NOW, TODAY, NOW - timedelta(minutes=age_min), published, live, {}, {"BOS"}) == expected


def test_update_reason_when_starters_are_posted_or_changed():
    published = {"date": TODAY, "teams": {}, "starters": {"BOS": [1, 2, 3, 4, 5]}}

    def reason(starters):
        return watch.update_reason(NOW, TODAY, NOW, published, {}, starters, {"BOS", "NYK"})

    assert reason({"BOS": [1, 2, 3, 4, 5], "LAL": [6, 7, 8, 9, 10]}) is None
    assert reason({"BOS": [1, 2, 3, 4, 6]}) == "starting lineups posted for BOS"
    assert reason({"BOS": [1, 2, 3, 4, 5], "NYK": [6, 7, 8, 9, 10]}) == "starting lineups posted for NYK"


@pytest.mark.parametrize("status, conclusion, age_min, expected", [
    ("in_progress", None, 30, False),
    ("completed", "success", 5, False),
    ("completed", "success", 10, True),
    ("completed", "failure", 30, False),
    ("completed", "failure", 60, True),
])
def test_can_start(status, conclusion, age_min, expected):
    run = {"status": status, "conclusion": conclusion, "created_at": (NOW - timedelta(minutes=age_min)).strftime("%Y-%m-%dT%H:%M:%SZ")}
    assert watch.can_start(NOW, run) is expected


class Clock(datetime):
    current = NOW

    @classmethod
    def now(cls, tz=None):
        return cls.current


@pytest.fixture
def world(monkeypatch):
    Clock.current = NOW
    state = {"dispatched": [], "live": [projection("1", "BOS"), projection("2", "NYK")], "running": [], "down": False,
             "tip": "2026-12-24T02:00:00Z", "built": NOW - timedelta(minutes=20), "published": None, "starters": {}, "published_starters": {}}
    state["published"] = availability(state["live"], TODAY)

    def sleep(seconds):
        Clock.current += timedelta(seconds=seconds)

    def site(name):
        if state["down"]:
            raise requests.ConnectionError("down")
        return {
            "weeks.json": [{"week": 10, "dates": [TODAY], "teams": {t: [{"date": TODAY, "time": state["tip"]}] for t in ("BOS", "NYK")}}],
            "meta.json": {"season": 2026, "generated_at": state["built"].timestamp()},
            "news.json": {"date": TODAY, "teams": state["published"], "starters": state["published_starters"]},
        }[name]

    class Response:
        def __init__(self, body):
            self.body = body

        def json(self):
            return self.body

    def github(method, path, **kwargs):
        if method == "POST":
            state["dispatched"].append((Clock.current, path.split("/")[0], kwargs["json"]))
            if path.startswith(watch.UPDATE_WORKFLOW):
                state["built"], state["published"] = Clock.current, availability(state["live"], TODAY)
                state["published_starters"] = state["starters"]
            return Response(None)
        if path.startswith(watch.WATCH_WORKFLOW):
            return Response({"workflow_runs": [{"id": i} for i in state["running"]]})
        return Response({"workflow_runs": [{"status": "completed", "conclusion": "success", "created_at": state["built"].isoformat()}]})

    monkeypatch.setattr(watch, "datetime", Clock)
    monkeypatch.setattr(watch.time, "sleep", sleep)
    monkeypatch.setattr(watch, "site", site)
    monkeypatch.setattr(watch, "github", github)
    monkeypatch.setattr(watch, "posted_starters", lambda today: state["starters"])
    monkeypatch.setattr(watch.fetch, "get", lambda url: state["live"])
    monkeypatch.setenv("GITHUB_RUN_ID", "100")
    monkeypatch.delenv("PREVIOUS_RUN", raising=False)
    return state


def test_watch_updates_hourly_until_the_last_tipoff(world):
    watch.watch()
    assert [round((t - NOW).total_seconds() / 60) for t, *_ in world["dispatched"]] == [40, 100, 160]


def test_watch_updates_right_after_a_late_scratch(world):
    world["live"] = [projection("1", "BOS", "Out", None), projection("2", "NYK")]
    watch.watch()
    assert world["dispatched"][0][0] == NOW


def test_watch_updates_once_when_starters_are_posted(world):
    world["starters"] = {"BOS": [1, 2, 3, 4, 5]}
    watch.watch()
    assert [round((t - NOW).total_seconds() / 60) for t, *_ in world["dispatched"]] == [0, 60, 120]


def test_watch_keeps_going_without_espn(world, monkeypatch):
    def down(today):
        raise requests.ConnectionError("down")

    monkeypatch.setattr(watch, "posted_starters", down)
    watch.watch()
    assert len(world["dispatched"]) == 3


def test_watch_waits_for_the_window_then_hands_over(world):
    Clock.current = NOW - timedelta(hours=5)
    watch.watch()
    assert world["dispatched"] == [
        (NOW + timedelta(minutes=30), watch.WATCH_WORKFLOW, {"ref": "main", "inputs": {"previous_run": "100"}}),
    ]


def test_watch_leaves_when_the_first_game_is_far_off(world):
    Clock.current = NOW - timedelta(hours=8)
    watch.watch()
    assert world["dispatched"] == []


def test_only_the_oldest_watcher_stays_except_after_a_handover(world, monkeypatch):
    world["running"] = [90, 100]
    assert watch.already_watching()
    monkeypatch.setenv("PREVIOUS_RUN", "90")
    assert not watch.already_watching()


def test_watch_fails_loudly_when_the_site_stays_down(world):
    world["down"] = True
    with pytest.raises(requests.ConnectionError):
        watch.watch()
