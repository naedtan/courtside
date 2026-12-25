# Fantasy projection model

Projects Sleeper points-league fantasy points per player per game.

**Structure:** fantasy points = projected minutes x projected fantasy points per minute,
blended with a direct LightGBM model and a ridge regression. All three also see Sleeper's own
projected minutes and stats. Everything uses only information available before tip-off.

| Step | File |
|---|---|
| Download box scores, schedules and Sleeper projections (public Sleeper API) | `fetch.py` |
| Scoring weights (Sleeper default, or pull any Sleeper league's settings) | `scoring.py` |
| Tidy player-game table, DNPs included | `dataset.py` |
| Pre-game features: Sleeper's projection and its recent misses, minute trends, starter rate, shrunk per-minute rates, teammates out, minutes when the same teammates were out, depth at the position, opponent defense, pace, expected margin | `features.py` |
| Minutes, per-minute and direct LightGBM models, plus the ridge. A second copy that knows the starters is used once a team's lineup is posted | `model.py` |
| Starting lineups from ESPN, posted minutes before tip-off | `lineups.py` |
| Weekly walk-forward backtest vs season avg, L10 avg and Sleeper's projections | `backtest.py` |
| Project a slate with the current injury report, then score it | `project.py` |

```bash
pip install -r requirements.txt
python fetch.py 2024 2025 2026
python backtest.py
python project.py 2026-12-14                 # projections/2026-12-14.csv
python project.py 2026-12-14 --score         # after the games
python project.py 2026-12-14 --league <id>   # your league's scoring
```

Accuracy (RMSE, 47,705 player-games, Dec 2024 to Dec 2026, refit every two weeks on earlier games only)

| | RMSE | MAE |
|---|---|---|
| This model, starters posted | 6.37 | 4.99 |
| This model | 6.40 | 5.01 |
| Sleeper | 6.57 | 5.17 |
| Season average | 6.95 | 5.40 |

Even a model told each player's exact minutes in advance only reaches about 5.1.

Notes
- Teammates count as out when Sleeper projects them to sit, in training and live. Who actually sat
  isn't known before tip-off, so using it would make the backtest look better than live results.
- Sleeper keeps only its last projection for each game. Those show no sign of what happened in the game
  (blowouts, overtime), so the backtest measures accuracy near tip-off. Earlier in the day it is less accurate.
