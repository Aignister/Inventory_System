from math import erf, sqrt

import numpy as np
import pandas as pd

Z95 = 1.645
OVERSTOCK_HORIZON = 90
CAUTION = 0.5


def _phi(x: float) -> float:
    return 0.5 * (1 + erf(x / sqrt(2)))


def abc_classes(value: pd.Series) -> pd.Series:
    order = value.sort_values(ascending=False)
    total = order.sum()
    if total <= 0:
        return pd.Series("C", index=value.index)
    cum = order.cumsum() / total
    prev = cum.shift(fill_value=0)
    cls = np.where(prev < 0.80, "A", np.where(prev < 0.95, "B", "C"))
    return pd.Series(cls, index=order.index).reindex(value.index)


def xyz_class(daily: pd.Series) -> tuple[str, float]:
    weekly = daily.tail(364).resample("W").sum()
    mean = weekly.mean()
    if mean <= 0:
        return "Z", float("nan")
    cv = float(weekly.std() / mean)
    return ("X" if cv < 0.5 else "Y" if cv < 1.0 else "Z"), cv


def risk_block(available: float, position: float, stock_on_hand: float, mu: float, sigma_d: float,
               lead: float, lead_sd: float = 0.0) -> dict:
    lead = max(lead, 1.0)
    sigma_lt = sqrt(lead * sigma_d ** 2 + (mu * lead_sd) ** 2)
    demand_lt = mu * lead
    if sigma_lt < 1e-9:
        stockout = 1.0 if position < demand_lt else 0.0
    else:
        stockout = 1 - _phi((position - demand_lt) / sigma_lt)

    sigma_h = sigma_d * sqrt(OVERSTOCK_HORIZON)
    thresh = CAUTION * stock_on_hand
    if stock_on_hand <= 0:
        overstock = 0.0
    elif sigma_h < 1e-9:
        overstock = 1.0 if mu * OVERSTOCK_HORIZON < thresh else 0.0
    else:
        overstock = _phi((thresh - mu * OVERSTOCK_HORIZON) / sigma_h)

    safety = Z95 * sigma_lt
    return {
        "stockout_risk": float(np.clip(stockout, 0, 1)), "overstock_risk": float(np.clip(overstock, 0, 1)),
        "days_of_cover": min(available / mu, 999.0) if mu > 1e-9 else None,
        "suggested_safety_stock": safety, "suggested_reorder_point": demand_lt + safety,
    }
