import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "model"))
import lineups  # noqa: E402
from project import is_starter  # noqa: E402


class Response:
    def __init__(self, body, status_code=200):
        self.body, self.status_code = body, status_code

    def raise_for_status(self):
        assert self.status_code < 400

    def json(self):
        return self.body


def test_posted_starters_keeps_only_teams_with_a_full_five(monkeypatch):
    sides = [{"id": "1", "team": {"abbreviation": "NY"}}, {"id": "2", "team": {"abbreviation": "BOS"}}, {"id": "3", "team": {"abbreviation": "MIA"}}]
    rosters = {
        "1": Response({"entries": [{"playerId": i, "starter": i < 5} for i in range(8)]}),
        "2": Response({"entries": [{"playerId": i} for i in range(8)]}),
        "3": Response({}, 404),
    }

    def get(url, **kwargs):
        if url.endswith("scoreboard"):
            return Response({"events": [{"id": "9", "competitions": [{"competitors": sides}]}]})
        return rosters[url.split("/")[-2]]

    monkeypatch.setattr(lineups.requests, "get", get)
    assert lineups.posted_starters("2026-12-25") == {"NYK": [0, 1, 2, 3, 4]}


def test_is_starter_matches_names_within_the_team():
    slate = pd.DataFrame({"name": ["Egor Dëmin", "Gary Payton II", "Jalen Williams"], "team": ["BKN", "GSW", "OKC"]})
    starters = {"BKN": ["Egor Demin"], "GSW": ["Gary Payton II"], "BOS": ["Jalen Williams"]}
    assert is_starter(slate, starters).tolist() == [1, 1, 0]
