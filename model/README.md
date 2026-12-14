# Fantasy projection model

Projects Sleeper points-league fantasy points per player per game.

**Structure:** fantasy points = projected minutes x projected fantasy points per minute,
blended with a direct LightGBM model. Everything uses only information available before tip-off.

| Step | File |
|---|---|
| Download box scores, schedules and Sleeper projections (public Sleeper API) | `fetch.py` |
| Scoring weights (Sleeper default, or pull any Sleeper league's settings) | `scoring.py` |
| Tidy player-game table, DNPs included | `dataset.py` |
| Pre-game features: minute trends, starter rate, shrunk per-minute rates, teammates out, opponent defense, pace, expected margin | `features.py` |
| Minutes, per-minute and direct LightGBM models | `model.py` |
| Weekly walk-forward backtest vs season avg, L10 avg and Sleeper's projections | `backtest.py` |
| Project a slate with the current injury report, then score it | `project.py` |

```bash
pip install -r requirements.txt
python fetch.py 2025 2026
python backtest.py
python project.py 2026-12-14                 # projections/2026-12-14.csv
python project.py 2026-12-14 --score         # after the games
python project.py 2026-12-14 --league <id>   # your league's scoring
```

Notes
- The backtest knows which teammates actually sat; live projections use the injury report and
  Sleeper's gp=0 flag instead, so live MSE will be a little worse when late scratches happen.
- Sleeper's stored projections carry update times after the games, so the Sleeper comparison may
  favor Sleeper; it can't favor this model.
