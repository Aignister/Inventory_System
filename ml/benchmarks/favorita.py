import json

import numpy as np
import pandas as pd

from . import INTERIM, PROCESSED, RAW, REPORTS

NAME = "favorita"
DIR = RAW / NAME
FIRST_SALE_BY = pd.Timestamp("2015-08-15")
DEAD_DAYS = 60
MIN_ACTIVE_SHARE = 0.20
MAX_ZERO_RUN = 60
MAX_UNEXPLAINED_CLOSED = 10
CALENDAR_END = pd.Timestamp("2017-09-15")

EVENT_RULES = [
    (r"^Navidad", "NAVIDAD"), (r"^Primer dia del ano", "PRIMER_DIA_ANO"), (r"^Black Friday", "BLACK_FRIDAY"),
    (r"^Cyber Monday", "CYBER_MONDAY"), (r"^Dia de la Madre", "DIA_MADRE"), (r"Mundial de futbol", "MUNDIAL"),
    (r"^Terremoto", "TERREMOTO"),
]


def load_raw() -> pd.DataFrame:
    cache = INTERIM / f"{NAME}_train.parquet"
    if not cache.exists():
        INTERIM.mkdir(parents=True, exist_ok=True)
        df = pd.read_csv(DIR / "train.csv", parse_dates=["date"],
                         dtype={"store_nbr": "int16", "family": str, "sales": "float64", "onpromotion": "int32"})
        df.to_parquet(cache, index=False)
    return pd.read_parquet(cache).rename(columns={"date": "day", "store_nbr": "store", "sales": "qty"})


def _holidays() -> pd.DataFrame:
    ho = pd.read_csv(DIR / "holidays_events.csv", parse_dates=["date"]).rename(columns={"date": "day"})
    ho = ho[~ho["transferred"]]
    ho["description"] = ho["description"].str.replace(r"^Traslado ", "", regex=True)
    ho["off"] = ho["type"].isin(["Holiday", "Transfer", "Bridge"])
    ho["event"] = None
    for pattern, ev in EVENT_RULES:
        hit = ho["event"].isna() & ho["type"].isin(["Event", "Additional"]) & ho["description"].str.contains(pattern, regex=True)
        ho.loc[hit, "event"] = ev
    return ho


def calendar(first_day) -> tuple[pd.DataFrame, pd.DataFrame]:
    days = pd.date_range(first_day, CALENDAR_END, freq="D")
    ho = _holidays()
    nat = ho[ho["locale"] == "National"]
    cal = pd.DataFrame(index=pd.Index(days, name="day"))
    off = nat[nat["off"]].groupby("day")["description"].first()
    cal["holiday_name"] = off.reindex(days).values
    cal["is_holiday"] = cal["holiday_name"].notna()
    work = set(nat.loc[nat["type"] == "Work Day", "day"])
    cal["is_workday_override"] = cal.index.isin(work)
    ev = nat.dropna(subset=["event"]).copy()
    ev["prio"] = ev["event"].map({e: i for i, (_, e) in enumerate(EVENT_RULES)})
    cal["event_name"] = ev.sort_values("prio").groupby("day")["event"].first().reindex(days).values
    cal["is_open"] = ~((days.month == 12) & (days.day == 25)) & ~((days.month == 1) & (days.day == 1))
    cal["is_payday"] = (days.day == 15) | days.is_month_end

    stores = pd.read_csv(DIR / "stores.csv").rename(columns={"store_nbr": "store"})
    loc = ho[ho["locale"].isin(["Regional", "Local"]) & ho["off"]]
    reg = loc[loc["locale"] == "Regional"].merge(stores, left_on="locale_name", right_on="state")
    lcl = loc[loc["locale"] == "Local"].merge(stores, left_on="locale_name", right_on="city")
    store_hol = pd.concat([reg, lcl])[["store", "day", "locale", "description"]].drop_duplicates(["store", "day"])
    return cal, store_hol.sort_values(["store", "day"]).reset_index(drop=True)


def _gaps(x: np.ndarray, valid: np.ndarray, min_run: int) -> tuple[np.ndarray, np.ndarray]:
    n = x.shape[1]
    run = np.zeros(n); best = np.zeros(n); restart = np.full(n, -1)
    for i in range(x.shape[0]):
        v = valid[i]
        z = (x[i] == 0) & v
        sale = v & ~z
        restart = np.where(sale & (run >= min_run), i, restart)
        run = np.where(z, run + 1, np.where(v, 0, run))
        best = np.maximum(best, run)
    return best, restart


def prepare() -> dict:
    raw = load_raw()
    stores = pd.read_csv(DIR / "stores.csv").rename(columns={"store_nbr": "store"})
    raw["item_id"] = raw["store"].astype(str).str.zfill(2) + "|" + raw["family"]
    first_day, last_day = raw["day"].min(), raw["day"].max()
    days = pd.date_range(first_day, last_day, freq="D")
    cal, store_hol = calendar(first_day)
    report = {"filas_crudas": len(raw), "series_crudas": int(raw["item_id"].nunique()),
              "dias_faltantes_agregados": [str(d.date()) for d in days.difference(raw["day"].unique())]}

    store_tot = raw.pivot_table(index="day", columns="store", values="qty", aggfunc="sum").reindex(days).fillna(0.0)
    opened = store_tot.gt(0).cummax()
    closed = opened & store_tot.eq(0)
    national_closed = np.broadcast_to(~cal["is_open"].reindex(days).values[:, None], store_tot.shape)
    closed |= pd.DataFrame(national_closed, index=days, columns=store_tot.columns) & opened
    closed_long = closed.rename_axis(index="day").stack().rename("closed").reset_index().query("closed")[["day", "store"]]
    md = closed.index.strftime("%m-%d")
    unexplained = closed[~np.isin(md, ["12-25", "01-01"])].sum()
    long_closed = sorted(int(s) for s in unexplained[unexplained > MAX_UNEXPLAINED_CLOSED].index)
    report["dias_tienda_cerrada"] = int(closed.values.sum())
    report["tiendas_excluidas_por_cierres_largos"] = {str(s): int(unexplained[s]) for s in long_closed}

    D = raw.pivot(index="day", columns="item_id", values="qty").reindex(days).fillna(0.0)
    store_of = pd.Series([int(c.split("|")[0]) for c in D.columns], index=D.columns)
    started = D.gt(0).cummax().to_numpy(copy=True)
    is_closed = closed.reindex(columns=store_of.values).values
    max_run, restart = _gaps(D.values, started & ~is_closed, MAX_ZERO_RUN)
    rows = np.arange(len(days))[:, None]
    started &= rows >= np.maximum(restart, 0)[None, :]
    valid = started & ~is_closed

    it = pd.DataFrame(index=D.columns)
    it.index.name = "item_id"
    it["store"] = store_of.values
    it["family"] = [c.split("|", 1)[1] for c in D.columns]
    any_sale = D.gt(0).any().values
    first_idx = np.where(any_sale, started.argmax(axis=0), -1)
    it["first_sale"] = pd.DatetimeIndex([days[i] if i >= 0 else pd.NaT for i in first_idx])
    it["restarted_after_gap"] = restart >= 0
    it["last_sale"] = D.gt(0)[::-1].idxmax().where(D.gt(0).any()).values
    it["valid_days"] = valid.sum(axis=0)
    it["active_days"] = ((D.values > 0) & valid).sum(axis=0)
    it["active_share"] = it["active_days"] / it["valid_days"].clip(lower=1)
    it["units"] = D.sum().values
    it["max_zero_run"] = max_run
    it = it.merge(stores[["store", "city", "state", "type", "cluster"]], left_on="store", right_on="store", how="left").set_index(D.columns)
    it.index.name = "item_id"
    it["category"] = it["family"]

    rules = [
        ("sin ninguna venta", it["first_sale"].isna()),
        ("tienda con cierres largos", it["store"].isin(long_closed)),
        (f"historia corta (empieza después de {FIRST_SALE_BY.date()})", it["first_sale"] > FIRST_SALE_BY),
        (f"sin venta en los últimos {DEAD_DAYS} días", it["last_sale"] < last_day - pd.Timedelta(days=DEAD_DAYS)),
        (f"venta en < {MIN_ACTIVE_SHARE:.0%} de los días", it["active_share"] < MIN_ACTIVE_SHARE),
    ]
    keep = pd.Series(True, index=it.index)
    report["exclusiones"] = []
    for label, mask in rules:
        n = int((keep & mask).sum())
        report["exclusiones"].append({"regla": label, "series": n})
        keep &= ~mask
    it["selected"] = keep
    sel = it[keep]

    long = raw[raw["item_id"].isin(sel.index)].merge(sel[["first_sale"]], left_on="item_id", right_index=True)
    long = long[long["day"] >= long["first_sale"]][["day", "item_id", "qty", "onpromotion"]]

    oil = pd.read_csv(DIR / "oil.csv", parse_dates=["date"]).set_index("date")["dcoilwtico"]
    oil = oil.reindex(pd.date_range(first_day, CALENDAR_END)).interpolate(limit_direction="both").rename("oil")
    oil.index.name = "day"
    test = pd.read_csv(DIR / "test.csv", parse_dates=["date"]).rename(columns={"date": "day", "store_nbr": "store"})
    test["item_id"] = test["store"].astype(str).str.zfill(2) + "|" + test["family"]

    PROCESSED.mkdir(parents=True, exist_ok=True)
    long.to_parquet(PROCESSED / f"{NAME}_daily.parquet", index=False)
    it.to_parquet(PROCESSED / f"{NAME}_items.parquet")
    cal.to_parquet(PROCESSED / f"{NAME}_calendar.parquet")
    store_hol.to_parquet(PROCESSED / f"{NAME}_store_holidays.parquet", index=False)
    closed_long.to_parquet(PROCESSED / f"{NAME}_store_closed.parquet", index=False)
    oil.to_frame().to_parquet(PROCESSED / f"{NAME}_oil.parquet")
    test[["id", "day", "item_id", "onpromotion"]].to_parquet(PROCESSED / f"{NAME}_test_promo.parquet", index=False)

    Dsel = D[sel.index].where(valid[:, keep.values])
    report.update({
        "desde": str(first_day.date()), "hasta": str(last_day.date()),
        "series_seleccionadas": int(len(sel)),
        "series_reiniciadas_tras_hueco": int(sel["restarted_after_gap"].sum()),
        "tiendas": int(sel["store"].nunique()), "familias": int(sel["family"].nunique()),
        "porcentaje_ventas": round(float(sel["units"].sum() / it["units"].sum()), 4),
        "dias_con_cero": round(float((Dsel == 0).sum().sum() / Dsel.notna().sum().sum()), 4),
        "filas_demanda": len(long),
        "feriados_nacionales": int(cal["is_holiday"].sum()),
        "feriados_regionales_locales_por_tienda": len(store_hol),
        "eventos": cal["event_name"].value_counts().to_dict(),
        "series_por_familia_min_max": [int(sel["family"].value_counts().min()), int(sel["family"].value_counts().max())],
    })
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / f"clean_{NAME}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return report


def extras(D: pd.DataFrame, cal: pd.DataFrame) -> tuple[dict, dict]:
    days = pd.date_range(D.index[0], CALENDAR_END, freq="D")
    store = pd.Series([int(c.split("|")[0]) for c in D.columns], index=D.columns)

    def by_store(pairs: pd.DataFrame) -> pd.DataFrame:
        m = pairs.assign(v=1.0).pivot_table(index="day", columns="store", values="v", aggfunc="max")
        m = m.reindex(index=days, columns=sorted(store.unique())).fillna(0.0)
        return pd.DataFrame(m[store.values].values, index=days, columns=D.columns)

    closed = by_store(pd.read_parquet(PROCESSED / f"{NAME}_store_closed.parquet"))
    nat_closed = (~cal["is_open"].reindex(days).fillna(True).astype(bool)).astype(float).values[:, None]
    work = 1.0 - np.maximum(closed.values, nat_closed)
    local = by_store(pd.read_parquet(PROCESSED / f"{NAME}_store_holidays.parquet")[["store", "day"]])
    nat_hol = cal["is_holiday"].reindex(days).fillna(False).astype(float).values[:, None]
    holiday = np.maximum(local.values, nat_hol)

    daily = pd.read_parquet(PROCESSED / f"{NAME}_daily.parquet")
    test = pd.read_parquet(PROCESSED / f"{NAME}_test_promo.parquet")
    promo = pd.concat([daily[["day", "item_id", "onpromotion"]], test[["day", "item_id", "onpromotion"]]])
    promo = promo.pivot_table(index="day", columns="item_id", values="onpromotion", aggfunc="sum")
    promo = np.log1p(promo.reindex(index=days, columns=D.columns).fillna(0.0))

    series_cal = {"fut_work_share": pd.DataFrame(work, index=days, columns=D.columns),
                  "fut_holiday_share": pd.DataFrame(holiday, index=days, columns=D.columns)}
    return series_cal, {"promo": promo}
