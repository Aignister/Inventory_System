from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import PoissonRegressor

from .features import CATEGORICAL, SISTEMA, CalendarProfile

GBM_PARAMS = dict(
    loss="poisson", learning_rate=0.05, max_iter=200, max_leaf_nodes=6, min_samples_leaf=80,
    l2_regularization=3.0, random_state=0,
)
GLM_PARAMS = dict(alpha=0.01, max_iter=500)
PARAMS = {"gbm": {**GBM_PARAMS, "categorical_features": CATEGORICAL}, "glm": GLM_PARAMS, "ensemble_weights": {"gbm": 0.5, "glm": 0.5},
          "ratio_cap": 50.0}
RATIO_CAP = 50.0
BLOCK_DAYS = 60
EXTRA_BASELINES = {"tsb_rate": "tsb_intermitente"}
N_BLOCKS = 3
WEIGHT_GRID = np.round(np.arange(0.0, 1.01, 0.1), 2)
GLM_LOG_COLUMNS = ("ratio_r28", "ratio_r14", "growth_91_364")
GLM_LOG_FLOOR = 0.05   # una razón 0 (sin ventas recientes) no tiene logaritmo


class DemandModel:
    def __init__(self, profile: CalendarProfile = SISTEMA, gbm_params: dict | None = None, w_gbm: float = 0.5,
                 glm_log: bool = False):
        self.features, self.glm_features = profile.features, profile.glm_features
        cat_idx = [self.features.index(c) for c in CATEGORICAL]
        self.gbm = HistGradientBoostingRegressor(**(gbm_params or GBM_PARAMS), categorical_features=cat_idx)
        self.glm = PoissonRegressor(**GLM_PARAMS)
        self.w_gbm = w_gbm
        self.glm_log = glm_log

    def _glm_x(self, rows: pd.DataFrame) -> pd.DataFrame:
        x = rows[self.glm_features]
        if not self.glm_log:
            return x
        x = x.copy()
        for c in GLM_LOG_COLUMNS:
            if c in x:
                x[c] = np.log(x[c].clip(GLM_LOG_FLOOR, RATIO_CAP))
        return x

    def fit(self, rows: pd.DataFrame) -> "DemandModel":
        target, weight = (rows["y"] / rows["base"]).clip(upper=RATIO_CAP), rows["base"]
        self.gbm.fit(rows[self.features], target, sample_weight=weight)
        self.glm.fit(self._glm_x(rows), target, sample_weight=weight)
        return self

    def components(self, rows: pd.DataFrame) -> dict[str, np.ndarray]:
        base = rows["base"].values
        return {
            "gbm": np.clip(self.gbm.predict(rows[self.features]), 0, RATIO_CAP) * base,
            "glm": np.clip(self.glm.predict(self._glm_x(rows)), 0, RATIO_CAP) * base,
        }

    def predict(self, rows: pd.DataFrame) -> np.ndarray:
        c = self.components(rows)
        return self.w_gbm * c["gbm"] + (1 - self.w_gbm) * c["glm"]


def select_weight(rows: pd.DataFrame, horizon: int, profile: CalendarProfile = SISTEMA, gbm_params: dict | None = None) -> float:
    cut = rows["day"].max() - pd.Timedelta(days=BLOCK_DAYS)
    inner = rows[rows["day"] + pd.Timedelta(days=horizon) <= cut]
    val = rows[rows["day"] > cut]
    if len(inner) < 500 or val.empty or inner[profile.features].isna().all().any():
        return 0.5
    c = DemandModel(profile, gbm_params).fit(inner).components(val)
    y = val["y"].values
    err = [np.abs(y - (w * c["gbm"] + (1 - w) * c["glm"])).sum() for w in WEIGHT_GRID]
    return float(WEIGHT_GRID[int(np.argmin(err))])


def fit(rows: pd.DataFrame, profile: CalendarProfile = SISTEMA, horizon: int | None = None, weighting: str = "fixed",
        gbm_params: dict | None = None, glm_log: bool = False) -> DemandModel:
    w = select_weight(rows, horizon, profile, gbm_params) if weighting == "inner" else 0.5
    return DemandModel(profile, gbm_params, w, glm_log).fit(rows)


def predict(model: DemandModel, rows: pd.DataFrame) -> np.ndarray:
    return model.predict(rows)


def metrics(y: np.ndarray, pred: np.ndarray) -> dict:
    err = y - pred
    mae = float(np.mean(np.abs(err)))
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    nz = y > 0
    return {
        "mae": mae,
        "rmse": float(np.sqrt(np.mean(err ** 2))),
        "wape": float(np.sum(np.abs(err)) / max(np.sum(y), 1e-9)),
        "bias": float(np.sum(pred) / max(np.sum(y), 1e-9) - 1),
        "r2": float(1 - np.sum(err ** 2) / ss_tot) if ss_tot > 0 else float("nan"),
        "mape": float(np.mean(np.abs(err[nz]) / y[nz])) if nz.any() else float("nan"),
    }


def baselines(rows: pd.DataFrame, horizon: int) -> dict[str, np.ndarray]:
    ma91 = rows["r91_abs"].values * horizon
    naive28 = rows["r28_abs"].values * horizon
    snaive = np.where(rows["ly_future"].notna(), rows["ly_future"].values, ma91)
    out = {"promedio_28d": naive28, "promedio_91d": ma91, "mismo_periodo_año_pasado": snaive}
    for col, name in EXTRA_BASELINES.items():   # baselines que el llamador calcula aparte (p. ej. TSB)
        if col in rows:
            out[name] = rows[col].values * horizon
    return out


@dataclass
class Backtest:
    folds: list
    summary: dict
    baseline_summary: dict
    predictions: pd.DataFrame
    component_summary: dict


def backtest(rows: pd.DataFrame, horizon: int, profile: CalendarProfile = SISTEMA, weighting: str = "fixed",
             gbm_params: dict | None = None, glm_log: bool = False) -> Backtest:
    labeled = rows[rows["y"].notna()].copy()
    last_origin = labeled["day"].max()
    folds, parts = [], []
    for j in range(N_BLOCKS, 0, -1):
        test_end = last_origin - pd.Timedelta(days=BLOCK_DAYS * (j - 1))
        test_start = test_end - pd.Timedelta(days=BLOCK_DAYS)
        train = labeled[labeled["day"] + pd.Timedelta(days=horizon) <= test_start]
        test = labeled[(labeled["day"] > test_start) & (labeled["day"] <= test_end)]
        if len(train) < 500 or test.empty:
            continue
        model = fit(train, profile, horizon, weighting, gbm_params, glm_log)
        pred = predict(model, test)
        part = test.assign(pred=pred)
        for cname, cpred in model.components(test).items():
            part[f"c_{cname}"] = cpred
        for name, b in baselines(test, horizon).items():
            part[f"b_{name}"] = b
        parts.append(part.assign(fold=N_BLOCKS - j + 1))
        folds.append({
            "fold": N_BLOCKS - j + 1, "test_from": str(test["day"].min().date()), "test_to": str(test["day"].max().date()),
            "n_train": int(len(train)), "n_test": int(len(test)), "w_gbm": model.w_gbm, "model": metrics(test["y"].values, pred),
            **{name: metrics(test["y"].values, b) for name, b in baselines(test, horizon).items()},
        })
    if not parts:
        raise RuntimeError("No hay suficiente historia para un backtest (se necesitan ~1 año de ventas).")
    allp = pd.concat(parts, ignore_index=True)
    summary = metrics(allp["y"].values, allp["pred"].values)
    base_summary = {n: metrics(allp["y"].values, allp[f"b_{n}"].values) for n in baselines(allp, horizon)}
    comp_summary = {n: metrics(allp["y"].values, allp[f"c_{n}"].values) for n in ("gbm", "glm")}
    return Backtest(folds, summary, base_summary, allp, comp_summary)


def conformal_scores(bt: pd.DataFrame, lo_q: float = 0.10, hi_q: float = 0.90) -> tuple[float, float]:
    z = (bt["y"].values - bt["pred"].values) / np.sqrt(bt["pred"].values + 1.0)
    return float(np.quantile(z, lo_q)), float(np.quantile(z, hi_q))


def interval(pred: np.ndarray, q_lo: float, q_hi: float) -> tuple[np.ndarray, np.ndarray]:
    s = np.sqrt(pred + 1.0)
    return np.clip(pred + q_lo * s, 0, None), np.clip(pred + q_hi * s, 0, None)


def coverage(bt: pd.DataFrame, q_lo: float, q_hi: float) -> float:
    lo, hi = interval(bt["pred"].values, q_lo, q_hi)
    return float(np.mean((bt["y"].values >= lo) & (bt["y"].values <= hi)))


def holdout_coverage(bt: pd.DataFrame, lo_q: float = 0.10, hi_q: float = 0.90) -> float | None:
    last = bt["fold"].max()
    calib, test = bt[bt["fold"] < last], bt[bt["fold"] == last]
    if calib.empty or test.empty:
        return None
    return coverage(test, *conformal_scores(calib, lo_q, hi_q))


def feature_importance(model: DemandModel, rows: pd.DataFrame) -> dict:
    from sklearn.inspection import permutation_importance
    sample = rows[rows["y"].notna()].tail(2500)
    res = permutation_importance(
        model.gbm, sample[model.features], (sample["y"] / sample["base"]).clip(upper=RATIO_CAP), sample_weight=sample["base"],
        n_repeats=5, random_state=0, scoring="neg_mean_absolute_error",
    )
    imp = dict(zip(model.features, res.importances_mean))
    total = sum(max(v, 0) for v in imp.values()) or 1
    return {k: round(max(v, 0) / total, 4) for k, v in sorted(imp.items(), key=lambda kv: -kv[1])}
