from dataclasses import dataclass

import numpy as np
import pandas as pd

MIN_HISTORY = 91
MIN_LEVEL = 0.02


@dataclass(frozen=True)
class CalendarProfile:
    name: str
    events: tuple = ()
    flags: tuple = ()
    open_column: str | None = None
    exog: tuple = ()

    @property
    def calendar_features(self) -> list[str]:
        return ["fut_work_share", "fut_holiday_share", *[v for v, _ in self.events], *[v for v, _ in self.flags]]

    @property
    def exog_features(self) -> list[str]:
        return [f for x in self.exog for f in (f"fut_{x}", f"{x}_delta")]

    @property
    def features(self) -> list[str]:
        return [*_LAG_FEATURES, *self.calendar_features, *_SEASON_FEATURES, *self.exog_features, *CATEGORICAL]

    @property
    def glm_features(self) -> list[str]:
        return [*self.calendar_features, *self.exog_features, *_GLM_TAIL]


_LAG_FEATURES = ["ratio_d0", "ratio_r7", "ratio_r14", "ratio_r28", "ratio_r56", "cv28", "zero_streak", "trend_28_91",
                 "ly_seasonal", "ly_rel"]
_SEASON_FEATURES = ["fut_month_sin", "fut_month_cos", "origin_dow", "growth_91_364"]
_GLM_TAIL = ["fut_month_sin", "fut_month_cos", "fut_month_sin2", "fut_month_cos2", "ratio_r28", "ratio_r14", "growth_91_364"]
CATEGORICAL = ["category"]

SISTEMA = CalendarProfile("sistema", events=(
    ("fut_buen_fin", "BUEN_FIN"), ("fut_hot_sale", "HOT_SALE"), ("fut_school", "REGRESO_A_CLASES"),
    ("fut_semana_santa", "SEMANA_SANTA"), ("fut_fin_ano", "FIN_DE_ANO"),
))
FEATURES = SISTEMA.features
GLM_FEATURES = SISTEMA.glm_features


def calendar_frame(cal: pd.DataFrame, first_day, last_day, profile: CalendarProfile = SISTEMA) -> pd.DataFrame:
    idx = pd.date_range(first_day, last_day, freq="D")
    c = cal.reindex(idx)
    if c["is_holiday"].isna().any():
        missing = c.index[c["is_holiday"].isna()]
        raise RuntimeError(
            f"calendar_days no cubre {missing[0].date()}…{missing[-1].date()}. "
            "Extiéndelo con: node backend/seed/03_calendar.js"
        )
    out = pd.DataFrame(index=idx)
    if profile.open_column:
        out["fut_work_share"] = c[profile.open_column].astype(bool).astype(float)
    else:
        dow = idx.dayofweek
        out["fut_work_share"] = ((dow < 5) & ~c["is_holiday"].astype(bool)).astype(float)
    out["fut_holiday_share"] = c["is_holiday"].astype(float)
    for var, ev in profile.events:
        out[var] = (c["event_name"] == ev).astype(float)
    for var, col in profile.flags:
        out[var] = c[col].astype(bool).astype(float)
    return out


def _forward_sum(x: pd.DataFrame, h: int) -> pd.DataFrame:
    return x.rolling(h).sum().shift(-h)


def build(demand: pd.DataFrame, cal: pd.DataFrame, product_meta: pd.DataFrame, horizon: int,
          profile: CalendarProfile = SISTEMA, series_cal: dict | None = None, exog: dict | None = None) -> pd.DataFrame:
    first, last = demand.index[0], demand.index[-1]
    ext_idx = pd.date_range(first, last + pd.Timedelta(days=horizon), freq="D")
    d = demand.reindex(ext_idx)
    h = horizon
    calx = calendar_frame(cal, first, ext_idx[-1], profile)

    r = {w: d.rolling(w, min_periods=w).mean() for w in (7, 14, 28, 56, 91)}
    base = (r[91].clip(lower=MIN_LEVEL)) * h
    std28 = d.rolling(28, min_periods=28).std()

    ly_future = d.rolling(h).sum().shift(364 - h)
    ly_level = r[91].shift(364)
    ly_seasonal = ly_future / (ly_level.clip(lower=MIN_LEVEL) * h)

    last_seen = pd.DataFrame(np.where(d.values > 0, np.arange(len(d))[:, None], np.nan), index=d.index, columns=d.columns).ffill()
    streak = pd.DataFrame(np.arange(len(d))[:, None] - last_seen.values, index=d.index, columns=d.columns)
    streak = streak.fillna(180).clip(upper=180)

    feats = {
        "ratio_d0": d / (r[91].clip(lower=MIN_LEVEL)),
        "ratio_r7": r[7] / r[91].clip(lower=MIN_LEVEL),
        "ratio_r14": r[14] / r[91].clip(lower=MIN_LEVEL),
        "ratio_r28": r[28] / r[91].clip(lower=MIN_LEVEL),
        "ratio_r56": r[56] / r[91].clip(lower=MIN_LEVEL),
        "cv28": std28 / r[28].clip(lower=MIN_LEVEL),
        "zero_streak": streak,
        "trend_28_91": r[28] / r[91].clip(lower=MIN_LEVEL),
        "ly_seasonal": ly_seasonal,
        "ly_rel": ly_future / base,
        "growth_91_364": (r[91] / ly_level.clip(lower=MIN_LEVEL)).clip(0.2, 5).fillna(1.0),
    }

    for name in profile.calendar_features:
        if series_cal and name in series_cal:
            m = series_cal[name].reindex(index=ext_idx, columns=d.columns).astype(float)
            feats[name] = m.rolling(h).sum().shift(-h) / h
        else:
            s = calx[name].rolling(h).sum().shift(-h) / h
            feats[name] = pd.DataFrame({c: s for c in d.columns})
    for name in profile.exog:
        x = exog[name].reindex(index=ext_idx, columns=d.columns).astype(float)
        fut = x.rolling(h).sum().shift(-h) / h
        feats[f"fut_{name}"] = fut
        feats[f"{name}_delta"] = fut - x.rolling(28, min_periods=1).mean()
    mid = (ext_idx + pd.Timedelta(days=h // 2)).dayofyear.values
    feats["fut_month_sin"] = pd.DataFrame({c: np.sin(2 * np.pi * mid / 365.25) for c in d.columns}, index=ext_idx)
    feats["fut_month_cos"] = pd.DataFrame({c: np.cos(2 * np.pi * mid / 365.25) for c in d.columns}, index=ext_idx)
    feats["fut_month_sin2"] = pd.DataFrame({c: np.sin(4 * np.pi * mid / 365.25) for c in d.columns}, index=ext_idx)
    feats["fut_month_cos2"] = pd.DataFrame({c: np.cos(4 * np.pi * mid / 365.25) for c in d.columns}, index=ext_idx)
    feats["origin_dow"] = pd.DataFrame({c: ext_idx.dayofweek.values for c in d.columns}, index=ext_idx)

    y = _forward_sum(d, h)
    frames = []
    for col in d.columns:
        f = pd.DataFrame({k: v[col] for k, v in feats.items()})
        f["base"] = base[col]
        f["y"] = y[col]
        f["r28_abs"] = r[28][col]
        f["r91_abs"] = r[91][col]
        f["ly_future"] = ly_future[col]
        f["product_id"] = col
        f["day"] = f.index
        frames.append(f)
    long = pd.concat(frames, ignore_index=True)

    meta = product_meta.set_index("product_id")
    cats = {c: i for i, c in enumerate(sorted(meta["category"].unique()))}
    long["category"] = long["product_id"].map(meta["category"]).map(cats).astype(int)

    long = long[(long["day"] >= first + pd.Timedelta(days=MIN_HISTORY)) & (long["day"] <= last) & long["base"].notna()]
    return long.reset_index(drop=True)
