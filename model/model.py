import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import game_outlook
from scoring import RATE_STATS

SLEEPER_FEATS = ["sl_min", "sl_fp", "sl_fpm", "sl_min_diff", "sl_min_x_rate", "sl_team_min", "sl_miss_fp", "sl_miss_min"]
ROLE_FEATS = ["pos_out_min", "pos_sl_min", "sl_rank", "n_expected", "start_rank", "min_similar", "n_similar"]

MIN_FEATS = [
    "min_ewm2", "min_ewm5", "min_ewm15", "min_last", "min_season", "exp_min", "min_share_proj",
    "start_ewm", "start_last", "played_last", "dnp_rate_10", "n_prev", "n_prev_season",
    "days_rest", "b2b", "home", "team_out_min", "team_out_starters", "team_exp_min",
    "exp_margin", "blowout", "usage_rate", "r_fp", *SLEEPER_FEATS, *ROLE_FEATS,
]
RATE_FEATS = [
    "r_fp", "fpm_ewm10", "r_pts", "r_reb", "r_ast", "r_stl", "r_blk", "r_to", "r_tpm", "usage_rate",
    "p_dd", "p_td", "team_out_use", "team_out_min", "opp_def", "pace_proxy", "exp_margin", "home",
    "b2b", "start_ewm", "min_ewm5", "n_prev", "min_hat", *SLEEPER_FEATS, *[f"sl_{k}" for k in RATE_STATS],
]
DIRECT_FEATS = sorted(set(MIN_FEATS + RATE_FEATS + ["fp_ewm3", "fp_ewm10"]))

PARAMS = dict(objective="regression", learning_rate=0.03, n_estimators=400, num_leaves=15,
              min_child_samples=80, subsample=0.8, subsample_freq=1, colsample_bytree=0.8,
              reg_lambda=5.0, verbose=-1)
OPP_SWING = 1.0
LINEAR_WEIGHT = 0.4


def trainable(df):
    return df[(df.played == 1) & (df.n_prev >= 1)]


def neutral_opponent(df, league_total):
    return df.assign(opp_def=1.0, **game_outlook(df, 0.0, league_total))


class Projector:
    def __init__(self, blend=0.3, opp_swing=OPP_SWING, starters_known=False):
        self.blend = blend
        starters = ["started"] if starters_known else []
        self.min_feats, self.direct_feats = MIN_FEATS + starters, DIRECT_FEATS + starters
        self.opp_swing = opp_swing

    def fit(self, df):
        tr = trainable(df)
        self.league_total = tr["opp_total"].mean()
        self.m_min = lgb.LGBMRegressor(**PARAMS).fit(tr[self.min_feats], tr["min"])
        tr = tr.assign(min_hat=self.m_min.predict(tr[self.min_feats]))
        ok = tr[tr["min"] >= 3]
        self.m_rate = lgb.LGBMRegressor(**PARAMS).fit(ok[RATE_FEATS], ok["fp"] / ok["min"], sample_weight=ok["min"])
        self.m_dir = lgb.LGBMRegressor(**PARAMS).fit(tr[self.direct_feats], tr["fp"])
        self.m_lin = make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler(),
                                   RidgeCV(alphas=[1, 10, 100, 1000])).fit(tr[self.direct_feats], tr["fp"])
        return self

    def predict(self, df):
        full = self._predict(df)
        if self.opp_swing == 1:
            return full
        base = self._predict(neutral_opponent(df, self.league_total))
        out = base + self.opp_swing * (full - base)
        out["min_hat"] = out["min_hat"].clip(0, 48)
        out[["rate_hat", "fp_struct", "fp_hat"]] = out[["rate_hat", "fp_struct", "fp_hat"]].clip(lower=0)
        return out

    def _predict(self, df):
        out = pd.DataFrame(index=df.index)
        out["min_hat"] = np.clip(self.m_min.predict(df[self.min_feats]), 0, 48)
        x = df.assign(min_hat=out["min_hat"])
        out["rate_hat"] = np.clip(self.m_rate.predict(x[RATE_FEATS]), 0, None)
        out["fp_struct"] = out["min_hat"] * out["rate_hat"]
        out["fp_direct"] = self.m_dir.predict(x[self.direct_feats])
        out["fp_linear"] = self.m_lin.predict(x[self.direct_feats])
        trees = self.blend * out["fp_struct"] + (1 - self.blend) * out["fp_direct"]
        out["fp_hat"] = LINEAR_WEIGHT * out["fp_linear"] + (1 - LINEAR_WEIGHT) * trees
        return out
