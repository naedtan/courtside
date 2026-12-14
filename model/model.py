"""Projection model: fantasy points = projected minutes x projected fantasy points per minute.

Two LightGBM models trained on pre-game features only:
  * minutes model      -> expected minutes, given the player suits up
  * per-minute model   -> expected fantasy points per minute (weighted by minutes)
A direct fantasy-points model is blended in; the blend weight is chosen in the backtest.
"""
import lightgbm as lgb
import numpy as np
import pandas as pd

MIN_FEATS = [
    "min_ewm2", "min_ewm5", "min_ewm15", "min_last", "min_season", "exp_min", "min_share_proj",
    "start_ewm", "start_last", "played_last", "dnp_rate_10", "n_prev", "n_prev_season",
    "days_rest", "b2b", "home", "team_out_min", "team_out_starters", "team_exp_min",
    "exp_margin", "blowout", "usage_rate", "r_fp",
]
RATE_FEATS = [
    "r_fp", "fpm_ewm10", "r_pts", "r_reb", "r_ast", "r_stl", "r_blk", "r_to", "r_tpm", "usage_rate",
    "p_dd", "p_td", "team_out_use", "team_out_min", "opp_def", "pace_proxy", "exp_margin", "home",
    "b2b", "start_ewm", "min_ewm5", "n_prev", "min_hat",
]
DIRECT_FEATS = sorted(set(MIN_FEATS + RATE_FEATS + ["fp_ewm3", "fp_ewm10"]))

PARAMS = dict(objective="regression", learning_rate=0.03, n_estimators=400, num_leaves=15,
              min_child_samples=80, subsample=0.8, subsample_freq=1, colsample_bytree=0.8,
              reg_lambda=5.0, verbose=-1)


def trainable(df):
    return df[(df.played == 1) & (df.n_prev >= 1)]


class Projector:
    def __init__(self, blend=0.5):
        self.blend = blend  # weight on the structural (minutes x rate) model

    def fit(self, df):
        tr = trainable(df)
        self.m_min = lgb.LGBMRegressor(**PARAMS).fit(tr[MIN_FEATS], tr["min"])
        tr = tr.assign(min_hat=self.m_min.predict(tr[MIN_FEATS]))
        ok = tr[tr["min"] >= 3]
        self.m_rate = lgb.LGBMRegressor(**PARAMS).fit(ok[RATE_FEATS], ok["fp"] / ok["min"], sample_weight=ok["min"])
        self.m_dir = lgb.LGBMRegressor(**PARAMS).fit(tr[DIRECT_FEATS], tr["fp"])
        return self

    def predict(self, df):
        out = pd.DataFrame(index=df.index)
        out["min_hat"] = np.clip(self.m_min.predict(df[MIN_FEATS]), 0, 48)
        x = df.assign(min_hat=out["min_hat"])
        out["rate_hat"] = np.clip(self.m_rate.predict(x[RATE_FEATS]), 0, None)
        out["fp_struct"] = out["min_hat"] * out["rate_hat"]
        out["fp_direct"] = self.m_dir.predict(x[DIRECT_FEATS])
        out["fp_hat"] = self.blend * out["fp_struct"] + (1 - self.blend) * out["fp_direct"]
        return out
