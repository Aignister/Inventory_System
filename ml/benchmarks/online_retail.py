import json
import re

import numpy as np
import pandas as pd

from . import INTERIM, PROCESSED, RAW, REPORTS

NAME = "online_retail_ii"
XLSX = RAW / NAME / "online_retail_II.xlsx"
PRODUCT_CODE = re.compile(r"^\d{5}[A-Z]{0,2}$")
CANCEL_WINDOW = pd.Timedelta(hours=24)
LAST_FULL_DAY = pd.Timestamp("2011-12-08")
CALENDAR_PAD = 31

FIRST_SALE_BY = pd.Timestamp("2010-03-31")
LAST_SALE_FROM = pd.Timestamp("2011-11-01")
MIN_ACTIVE_SHARE = 0.20

UK_BANK_HOLIDAYS = {
    "2009-12-25": "Christmas Day", "2009-12-28": "Boxing Day (sustituto)", "2010-01-01": "New Year's Day",
    "2010-04-02": "Good Friday", "2010-04-05": "Easter Monday", "2010-05-03": "Early May bank holiday",
    "2010-05-31": "Spring bank holiday", "2010-08-30": "Summer bank holiday", "2010-12-27": "Christmas Day (sustituto)",
    "2010-12-28": "Boxing Day (sustituto)", "2011-01-03": "New Year's Day (sustituto)", "2011-04-22": "Good Friday",
    "2011-04-25": "Easter Monday", "2011-04-29": "Royal wedding", "2011-05-02": "Early May bank holiday",
    "2011-05-30": "Spring bank holiday", "2011-08-29": "Summer bank holiday",
    "2011-12-26": "Boxing Day", "2011-12-27": "Christmas Day (sustituto)",
    "2010-04-04": "Easter Sunday", "2011-04-24": "Easter Sunday",
}

CATEGORY_RULES = [
    ("NAVIDAD", r"CHRISTMAS|XMAS|ADVENT|SANTA|REINDEER|SNOWFLAKE|NATIVITY|BAUBLE|TREE DECORATION"),
    ("BOLSAS", r"\bBAG\b|BAGS|TOTE|SHOPPER|CHARLOTTE BAG|LUNCH BAG"),
    ("ILUMINACION", r"CANDLE|T-LIGHT|TEA ?LIGHT|LANTERN|LIGHTS?\b|NIGHT LIGHT|LAMP"),
    ("COCINA", r"MUG|CUP|PLATE|BOWL|JAR|TIN\b|TINS|CAKE|BAKING|NAPKIN|LUNCH BOX|BOTTLE|TEAPOT|TEA TOWEL|APRON|SPOON|TRAY|COASTER|EGG|JUG|GLASS|BEAKER|STRAW|CUTLERY|DOILY|DOILIES"),
    ("PAPELERIA", r"CARD\b|CARDS|WRAP|PAPER|STICKER|NOTEBOOK|PENCIL|\bPEN\b|PENS|TISSUE|GIFT TAG|RIBBON|CHALK|ENVELOPE|JOURNAL|DIARY|ERASER|RULER|CALENDAR|BOOK"),
    ("FIESTA", r"PARTY|BUNTING|BALLOON|BIRTHDAY|CRACKER|CONFETTI|GARLAND"),
    ("INFANTIL", r"TOY|DOLL|GAME|KIDS|CHILDRENS?|PLAYHOUSE|SPACEBOY|DOLLY|JIGSAW|TEDDY|PUZZLE|SKIPPING|DINOSAUR|CIRCUS"),
    ("DECORACION", r"FRAME|SIGN|HEART|CLOCK|CUSHION|DOORMAT|ORNAMENT|HANGING|WREATH|VASE|MIRROR|HOOK|DECORATION|BIRD|BOX|CHALKBOARD|PLAQUE|BUTTERFLY|FLOWER|BLACKBOARD|DRAWER|SHELF|STORAGE|BASKET|CABINET"),
    ("JARDIN", r"GARDEN|PLANT|POT\b|WATERING|PARASOL|PICNIC|SEED|HERB"),
    ("ACCESORIOS", r"NECKLACE|BRACELET|EARRINGS|HAIR|PURSE|UMBRELLA|KEY RING|KEYRING|SCARF|HAT|WALLET|RING\b|BROOCH|CLIP|SLIPPER|HOT WATER BOTTLE"),
]


def load_raw() -> pd.DataFrame:
    cache = INTERIM / f"{NAME}_raw.parquet"
    if not cache.exists():
        INTERIM.mkdir(parents=True, exist_ok=True)
        sheets = pd.read_excel(XLSX, sheet_name=None, dtype={"Invoice": str, "StockCode": str, "Description": str, "Country": str})
        frames = [df.assign(sheet=i) for i, df in enumerate(sheets.values())]
        pd.concat(frames, ignore_index=True).to_parquet(cache, index=False)
    df = pd.read_parquet(cache)
    df = df.rename(columns={"Invoice": "invoice", "StockCode": "code", "Description": "description", "Quantity": "qty",
                            "InvoiceDate": "ts", "Price": "price", "Customer ID": "customer", "Country": "country"})
    df["code"] = df["code"].str.strip().str.upper()
    return df


def _match_annulled(df: pd.DataFrame) -> tuple[pd.Index, int]:
    cancel = df[df["invoice"].str.startswith("C") & (df["qty"] < 0) & df["customer"].notna()]
    orders = df[~df["invoice"].str.startswith("C") & (df["qty"] > 0) & df["customer"].notna()]
    m = cancel.reset_index().merge(orders.reset_index(), left_on=["customer", "code"], right_on=["customer", "code"],
                                   suffixes=("_c", "_o"))
    m = m[(m["qty_o"] == -m["qty_c"]) & (m["ts_o"] <= m["ts_c"]) & (m["ts_c"] - m["ts_o"] <= CANCEL_WINDOW)]
    m = m.sort_values(["index_c", "ts_o"], ascending=[True, False])
    used, matched = set(), 0
    for idx_c, group in m.groupby("index_c", sort=False):
        for idx_o in group["index_o"]:
            if idx_o not in used:
                used.add(idx_o)
                matched += 1
                break
    return pd.Index(sorted(used)), matched


def categorize(description: pd.Series) -> pd.Series:
    out = pd.Series("OTROS", index=description.index)
    pending = pd.Series(True, index=description.index)
    text = description.fillna("").str.upper()
    for name, pattern in CATEGORY_RULES:
        hit = pending & text.str.contains(pattern, regex=True)
        out[hit] = name
        pending &= ~hit
    return out


def clean(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    steps = [("filas crudas", len(df), None)]

    def step(label, mask_drop, frame):
        steps.append((label, int(mask_drop.sum()), int((frame.loc[mask_drop, "qty"].clip(lower=0)).sum())))
        return frame[~mask_drop]

    overlap_start = df.loc[df["sheet"] == 1, "ts"].min()
    df = step("traslape entre hojas (dic-2010)", (df["sheet"] == 0) & (df["ts"] >= overlap_start), df)
    df = step("duplicados exactos", df.duplicated(subset=["invoice", "code", "description", "qty", "ts", "price", "customer"]), df)
    df = step("códigos que no son producto", ~df["code"].str.match(PRODUCT_CODE), df)
    df = step("ajustes de inventario (negativos sin cancelación)", (df["qty"] <= 0) & ~df["invoice"].str.startswith("C"), df)
    df = step("precio 0", df["price"] <= 0, df)

    annulled, n_cancel_matched = _match_annulled(df)
    df = step("pedidos anulados en ≤ 24 h", df.index.isin(annulled), df)
    cancels = df["invoice"].str.startswith("C")
    returned_units = int(-df.loc[cancels, "qty"].sum())
    df = step("cancelaciones/devoluciones (no restan demanda)", cancels, df)
    df = step("día incompleto 9-dic-2011", df["ts"] >= LAST_FULL_DAY + pd.Timedelta(days=1), df)

    df = df.assign(day=df["ts"].dt.normalize(), revenue=df["qty"] * df["price"])
    report = {
        "steps": [{"regla": s, "filas": n, "unidades": u} for s, n, u in steps],
        "cancelaciones_emparejadas_24h": n_cancel_matched,
        "unidades_devueltas_no_restadas": returned_units,
        "filas_limpias": len(df),
        "unidades_limpias": int(df["qty"].sum()),
        "ingreso_limpio_gbp": round(float(df["revenue"].sum()), 2),
        "facturas": int(df["invoice"].nunique()),
        "clientes": int(df["customer"].nunique()),
        "productos": int(df["code"].nunique()),
        "desde": str(df["day"].min().date()), "hasta": str(df["day"].max().date()),
    }
    return df.reset_index(drop=True), report


def calendar(lines: pd.DataFrame) -> pd.DataFrame:
    last = lines["day"].max()
    days = pd.date_range(lines["day"].min(), last + pd.Timedelta(days=CALENDAR_PAD), freq="D")
    sold = lines.groupby("day")["qty"].sum().reindex(days, fill_value=0)
    cal = pd.DataFrame(index=pd.Index(days, name="day"))
    cal["is_open"] = sold > 0
    future = days > last
    cal.loc[future, "is_open"] = (days[future].dayofweek != 5) & ~days[future].isin(pd.to_datetime(list(UK_BANK_HOLIDAYS)))
    names = pd.Series(UK_BANK_HOLIDAYS)
    names.index = pd.to_datetime(names.index)
    cal["holiday_name"] = names.reindex(days).values
    cal["is_holiday"] = cal["holiday_name"].notna()
    cal["event_name"] = None
    xmas_break = (~cal["is_open"]) & (days.dayofweek != 5) & ~cal["is_holiday"] & ((days.month == 12) | (days.month == 1)) & ~future
    cal.loc[xmas_break, "event_name"] = "CIERRE_NAVIDAD"
    return cal


def items_table(lines: pd.DataFrame, cal: pd.DataFrame) -> pd.DataFrame:
    open_days = int(cal.loc[:lines["day"].max(), "is_open"].sum())
    desc = (lines.dropna(subset=["description"]).groupby(["code", "description"]).size()
            .reset_index(name="n").sort_values("n", ascending=False).drop_duplicates("code").set_index("code")["description"])
    g = lines.groupby("code")
    it = pd.DataFrame({
        "first_sale": g["day"].min(), "last_sale": g["day"].max(),
        "active_days": g["day"].nunique(), "units": g["qty"].sum(), "revenue": g["revenue"].sum(),
        "customers": g["customer"].nunique(),
    })
    it["description"] = desc.reindex(it.index)
    it["category"] = categorize(it["description"])
    it["active_share"] = it["active_days"] / open_days
    it["selected"] = ((it["first_sale"] <= FIRST_SALE_BY) & (it["last_sale"] >= LAST_SALE_FROM)
                      & (it["active_share"] >= MIN_ACTIVE_SHARE))
    it.index.name = "item_id"
    return it.sort_values("revenue", ascending=False)


def daily(lines: pd.DataFrame, item_ids) -> pd.DataFrame:
    sel = lines[lines["code"].isin(item_ids)]
    return (sel.groupby(["day", "code"], as_index=False)["qty"].sum()
            .rename(columns={"code": "item_id"}))


def prepare() -> dict:
    raw = load_raw()
    lines, report = clean(raw)
    cal = calendar(lines)
    items = items_table(lines, cal)
    sel = items[items["selected"]]
    d = daily(lines, sel.index)

    PROCESSED.mkdir(parents=True, exist_ok=True)
    lines.drop(columns=["sheet"]).to_parquet(PROCESSED / f"{NAME}_lines.parquet", index=False)
    d.to_parquet(PROCESSED / f"{NAME}_daily.parquet", index=False)
    items.to_parquet(PROCESSED / f"{NAME}_items.parquet")
    cal.to_parquet(PROCESSED / f"{NAME}_calendar.parquet")

    hist = cal.loc[:lines["day"].max()]
    full = d.pivot(index="day", columns="item_id", values="qty").reindex(hist.index).fillna(0.0)
    open_full = full[hist["is_open"].values]
    report["calendario"] = {
        "dias": len(hist), "dias_abiertos": int(hist["is_open"].sum()),
        "feriados": int(hist["is_holiday"].sum()), "cierre_navidad": int((hist["event_name"] == "CIERRE_NAVIDAD").sum()),
    }
    report["seleccion"] = {
        "criterio": f"primera venta ≤ {FIRST_SALE_BY.date()}, última ≥ {LAST_SALE_FROM.date()}, "
                    f"venta en ≥ {MIN_ACTIVE_SHARE:.0%} de los días abiertos",
        "series": int(len(sel)),
        "porcentaje_unidades": round(float(sel["units"].sum() / items["units"].sum()), 4),
        "porcentaje_ingreso": round(float(sel["revenue"].sum() / items["revenue"].sum()), 4),
        "dias_con_cero_en_dias_abiertos": round(float((open_full == 0).mean().mean()), 4),
        "unidades_diarias_mediana_por_serie": round(float(open_full.mean().median()), 2),
        "por_categoria": sel["category"].value_counts().to_dict(),
    }
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / f"clean_{NAME}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report
