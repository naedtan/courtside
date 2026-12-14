from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "model"
DATA_DIR = MODEL_DIR / "data"
CACHE_DIR = Path(os.environ.get("CACHE_DIR", ROOT / ".cache"))

# The model's modules import each other by bare name (from dataset import ...).
if str(MODEL_DIR) not in sys.path:
    sys.path.insert(0, str(MODEL_DIR))

# Sleeper season years: 2026 means the 2026-27 NBA season.
SEASON = int(os.environ.get("SEASON", "2026"))
HISTORY_SEASONS = (SEASON - 1, SEASON)

# How often to re-download box scores, projections and injury news from Sleeper.
REFRESH_MINUTES = int(os.environ.get("REFRESH_MINUTES", "60"))
# Set AUTO_REFRESH=0 to never download (tests, or working offline from model/data).
AUTO_REFRESH = os.environ.get("AUTO_REFRESH", "1") != "0"
