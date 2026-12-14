"""Runs model/project.py:project_slate and caches the result.

A projection refits the model and takes 10-20 seconds, so it never runs
inside a request. The first request for a (date, scoring) starts a background
job and gets status "computing"; the page polls until it's "ready". Results
are saved to disk with the data version they were built from. When new
Sleeper data lands, the old result keeps being served (marked stale) while a
fresh one is computed.
"""
from __future__ import annotations

import hashlib
import json
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from . import config, data

log = logging.getLogger(__name__)
# One model fit at a time: they are CPU-heavy and share the data files.
_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="slate")
_running: dict[str, float] = {}
_errors: dict[str, str] = {}
_guard = threading.Lock()


def scoring_key(weights: dict) -> str:
    return hashlib.sha1(json.dumps(weights, sort_keys=True).encode()).hexdigest()[:12]


def _path(date: str, weights: dict):
    folder = config.CACHE_DIR / "slates"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{date}-{scoring_key(weights)}.json"


def _compute(key: str, date: str, weights: dict, version: float) -> None:
    try:
        from project import project_slate  # model/project.py
        started = time.time()
        rows = project_slate(date, weights)
        _path(date, weights).write_text(json.dumps({
            "date": date, "rows": rows, "data_version": version, "computed_at": time.time(),
        }))
        _errors.pop(key, None)
        log.info("Projected %s (%d players) in %.1fs", date, len(rows), time.time() - started)
    except Exception as exc:
        log.exception("Projection for %s failed", date)
        _errors[key] = f"{type(exc).__name__}: {exc}"
    finally:
        with _guard:
            _running.pop(key, None)


def get(date: str, weights: dict) -> dict:
    key = f"{date}:{scoring_key(weights)}"
    path = _path(date, weights)
    cached = json.loads(path.read_text()) if path.exists() else None
    version = data.version()
    fresh = cached is not None and cached["data_version"] == version

    with _guard:
        running = key in _running
        if not fresh and not running and data.has_data() and key not in _errors:
            _running[key] = time.time()
            _pool.submit(_compute, key, date, weights, version)
            running = True

    if cached:
        return {"status": "ready", "stale": not fresh, "updating": running, **cached}
    if key in _errors:
        return {"status": "error", "error": _errors.pop(key)}  # pop: the next poll retries
    if not data.has_data():
        return {"status": "no_data"}
    return {"status": "computing", "started_at": _running.get(key)}
