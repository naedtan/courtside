"""Walk-forward backtest: retrain weekly on everything before the week, predict the week.

Compares against: season average, last-10 average, and Sleeper's own (Rotowire) projections.
Evaluation set: players who played, with >= 3 earlier games this season and a Sleeper
projection for the game, so every method is scored on exactly the same games.
"""
import argparse

import numpy as np
import pandas as pd

from dataset import load_games, load_sleeper_projections
from features import add_features
from model import Projector
from scoring import SLEEPER_DEFAULT, fantasy_points


def baselines(df):
    df = df.sort_values(["player_id", "date"]).copy()
    fp_p = df["fp"].where(df.played == 1)
    g = fp_p.groupby([df.player_id, df.season])
    df["base_season_avg"] = g.transform(lambda x: x.shift(1).expanding().mean())
    df["base_l10"] = g.transform(lambda x: x.shift(1).rolling(10, min_periods=1).mean())
    return df


def metrics(y, p):
    e = y - p
    return {"MSE": np.mean(e ** 2), "RMSE": np.sqrt(np.mean(e ** 2)), "MAE": np.mean(np.abs(e)), "bias": np.mean(-e)}


def run(start="2026-11-09", end=None, weights=SLEEPER_DEFAULT, blend=None):
    df = baselines(add_features(load_games(), weights))
    sp = load_sleeper_projections()
    sp["sleeper_fp"] = fantasy_points(sp, weights)
    df = df.merge(sp[sp.proj_gp > 0][["player_id", "game_id", "sleeper_fp", "min"]].rename(columns={"min": "sleeper_min"}),
                  on=["player_id", "game_id"], how="left")
    end = pd.Timestamp(end) if end else df.date.max()
    preds = []
    for wk_start in pd.date_range(start, end, freq="7D"):
        wk_end = wk_start + pd.Timedelta(days=7)
        train = df[df.date < wk_start]
        test = df[(df.date >= wk_start) & (df.date < wk_end)]
        if test.empty:
            continue
        m = Projector().fit(train)
        preds.append(pd.concat([test, m.predict(test)], axis=1))
    res = pd.concat(preds)
    ev = res[(res.played == 1) & (res.n_prev_season >= 3) & res.sleeper_fp.notna() & res.base_season_avg.notna()].copy()

    # choose blend on the first half of the window only, report on everything (and on the second half)
    first = ev[ev.date < ev.date.min() + (ev.date.max() - ev.date.min()) / 2]
    if blend is None:
        grid = np.linspace(0, 1, 11)
        blend = grid[np.argmin([np.mean((first.fp - (b * first.fp_struct + (1 - b) * first.fp_direct)) ** 2) for b in grid])]
    ev["fp_hat"] = blend * ev.fp_struct + (1 - blend) * ev.fp_direct

    cols = {"Season average": "base_season_avg", "Last 10 average": "base_l10",
            "Sleeper projection": "sleeper_fp", "New model: minutes x rate": "fp_struct",
            "New model: direct": "fp_direct", f"New model: blend ({blend:.1f})": "fp_hat"}
    second = ev[ev.date >= first.date.max()]
    table = pd.DataFrame({k: metrics(ev.fp, ev[c]) for k, c in cols.items()}).T
    table2 = pd.DataFrame({k: metrics(second.fp, second[c]) for k, c in cols.items()}).T

    # where does the error come from? minutes vs per-minute production
    mins = pd.DataFrame({
        "minutes MAE (model)": [np.mean(np.abs(ev["min"] - ev.min_hat))],
        "minutes MAE (Sleeper)": [np.mean(np.abs(ev["min"] - ev.sleeper_min))],
        "share of model MSE from minutes": [np.mean((ev.rate_hat * (ev["min"] - ev.min_hat)) ** 2) / np.mean((ev.fp - ev.fp_struct) ** 2)],
    })
    return ev, table, table2, mins, blend


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2026-11-09")
    args = ap.parse_args()
    ev, t, t2, mins, blend = run(args.start)
    pd.set_option("display.width", 160)
    print(f"Evaluated player-games: {len(ev)}  ({ev.date.min().date()} to {ev.date.max().date()})\n")
    print(t.round(2).to_string(), "\n")
    print("Second half of window only (blend weight not tuned on these games):")
    print(t2.round(2).to_string(), "\n")
    print(mins.round(3).T.to_string())
    ev.to_pickle("data/backtest_preds.pkl")
