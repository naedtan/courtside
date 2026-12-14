"""Keeps model/data fresh and exposes the model's tidy tables, cached.

The model reads JSON files that model/fetch.py downloads from Sleeper. We
re-download on a timer in the background; every derived result (game table,
slates) is keyed on `version()`, so it is recomputed only after new data lands.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from . import config

log = logging.getLogger(__name__)
_lock = threading.Lock()
_state = {"refreshing": False, "last_refresh": None, "last_error": None}
_games_cache: dict = {}


def version() -> float:
    """Newest modification time of the season's data files. Changes when a fetch writes."""
    folder = config.DATA_DIR / str(config.SEASON)
    if not folder.exists():
        return 0.0
    return max((f.stat().st_mtime for f in folder.glob("*.json")), default=0.0)


def has_data() -> bool:
    return all((config.DATA_DIR / str(s) / "schedule.json").exists() for s in config.HISTORY_SEASONS)


def state() -> dict:
    v = version()
    return {**_state, "data_version": v or None, "has_data": has_data()}


def refresh(force: bool = False) -> bool:
    """Download new data in the background. Returns False if one is already running or not due."""
    with _lock:
        if _state["refreshing"]:
            return False
        due = _state["last_refresh"] is None or time.time() - _state["last_refresh"] > config.REFRESH_MINUTES * 60
        if not (force or due):
            return False
        _state["refreshing"] = True

    def run():
        import fetch  # model/fetch.py
        try:
            for season in config.HISTORY_SEASONS[:-1]:
                if not (config.DATA_DIR / str(season) / "schedule.json").exists():
                    fetch.fetch_season(season, with_proj=False)
            fetch.fetch_season(config.SEASON, with_proj=True)
            _state["last_error"] = None
            log.info("Sleeper data refreshed")
        except Exception as exc:
            _state["last_error"] = str(exc)
            log.warning("Sleeper refresh failed, keeping existing data: %s", exc)
        finally:
            _state["last_refresh"] = time.time()
            _state["refreshing"] = False

    threading.Thread(target=run, name="sleeper-refresh", daemon=True).start()
    return True


def scheduler() -> None:
    while True:
        refresh()
        time.sleep(60)


def games() -> pd.DataFrame:
    """Every player-game in the model's history, DNPs included. Cached per data version."""
    v = version()
    if _games_cache.get("version") != v:
        from dataset import load_games
        _games_cache.update(version=v, df=load_games(config.HISTORY_SEASONS))
    return _games_cache["df"]


def schedule() -> pd.DataFrame:
    from dataset import load_schedule
    return load_schedule(config.SEASON)


def today_et() -> str:
    return datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
