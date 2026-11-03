import argparse
import json
import sys
import time

import numpy as np
import pandas as pd

from forecast import model
from forecast.features import CalendarProfile, build

from . import PROCESSED, REPORTS

PROFILES = {
    "online_retail_ii": CalendarProfile("online_retail_ii", open_column="is_open"),
    "favorita": CalendarProfile("favorita", open_column="is_open", events=(
        ("fut_navidad", "NAVIDAD"), ("fut_ano_nuevo", "PRIMER_DIA_ANO"), ("fut_black_friday", "BLACK_FRIDAY"),
        ("fut_cyber_monday", "CYBER_MONDAY"), ("fut_dia_madre", "DIA_MADRE"), ("fut_mundial", "MUNDIAL"),
        ("fut_terremoto", "TERREMOTO"),
    ), flags=(("fut_payday", "is_payday"),), exog=("promo",)),
}


def extras(dataset: str, D: pd.DataFrame, cal: pd.DataFrame) -> tuple[dict | None, dict | None]:
    if dataset == "favorita":
        from .favorita import extras as fav_extras
        return fav_extras(D, cal)
    return None, None
TSB_ALPHA, TSB_BETA = 0.1, 0.05
ADI_CUT, CV2_CUT = 1.32, 0.49


def load(dataset: str) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    daily = pd.read_parquet(PROCESSED / f"{dataset}_daily.parquet")
    items = pd.read_parquet(PROCESSED / f"{dataset}_items.parquet")
    cal = pd.read_parquet(PROCESSED / f"{dataset}_calendar.parquet")
    items = items[items["selected"]]
    days = pd.date_range(daily["day"].min(), daily["day"].max(), freq="D")
    D = daily.pivot(index="day", columns="item_id", values="qty").reindex(index=days, columns=items.index).fillna(0.0)
    D = D.where(D.index.values[:, None] >= items["first_sale"].values[None, :])
    meta = pd.DataFrame({"product_id": items.index, "category": items["category"].values})
    return D, cal, meta


def tsb_rate(D: pd.DataFrame) -> pd.DataFrame:
    x = D.values
    p = np.full(x.shape[1], np.nan); z = np.full(x.shape[1], np.nan)
    out = np.full(x.shape, np.nan)
    for i in range(x.shape[0]):
        v = x[i]
        live = ~np.isnan(v)
        new = live & np.isnan(p)
        p[new] = 0.5
        pos = live & (v > 0)
        z = np.where(pos & np.isnan(z), v, z)
        z = np.where(pos, z + TSB_ALPHA * (v - z), z)
        p = np.where(live, p + TSB_BETA * ((v > 0) - p), p)
        out[i] = np.where(live, p * np.nan_to_num(z), np.nan)
    return pd.DataFrame(out, index=D.index, columns=D.columns)


def demand_class(D: pd.DataFrame, open_days: pd.Series, until) -> pd.Series:
    h = D[(D.index <= until) & open_days.reindex(D.index).fillna(False).values]
    out = {}
    for c in h.columns:
        s = h[c].dropna()
        nz = s[s > 0]
        if len(nz) < 2:
            out[c] = "lumpy"; continue
        adi = len(s) / len(nz)
        cv2 = (nz.std() / nz.mean()) ** 2
        out[c] = ("intermittent" if cv2 < CV2_CUT else "lumpy") if adi >= ADI_CUT else ("smooth" if cv2 < CV2_CUT else "erratic")
    return pd.Series(out)


def _wape(g: pd.DataFrame, col: str) -> float:
    return float(np.abs(g["y"] - g[col]).sum() / max(g["y"].sum(), 1e-9))


def run(dataset: str, horizons: list[int]) -> dict:
    t0 = time.time()
    profile = PROFILES[dataset]
    D, cal, meta = load(dataset)
    print(f"{dataset}: {D.shape[1]} series · {len(D)} días ({D.index[0].date()} → {D.index[-1].date()})", flush=True)
    series_cal, exog = extras(dataset, D, cal)
    tsb = tsb_rate(D).rename_axis(index="day", columns="product_id").stack().rename("tsb_rate")
    report = {"dataset": dataset, "series": int(D.shape[1]), "days": len(D), "horizons": {}}

    for h in horizons:
        rows = build(D, cal, meta, h, profile, series_cal, exog)
        rows = rows.join(tsb, on=["day", "product_id"])
        bt = model.backtest(rows, h, profile)
        q_lo, q_hi = model.conformal_scores(bt.predictions)
        cov = model.coverage(bt.predictions, q_lo, q_hi)
        cov_out = model.holdout_coverage(bt.predictions)
        preds = bt.predictions
        first_test = pd.Timestamp(bt.folds[0]["test_from"])
        cls = demand_class(D, cal["is_open"] if "is_open" in cal else pd.Series(True, index=D.index), first_test - pd.Timedelta(days=1))
        preds["demand_class"] = preds["product_id"].map(cls)
        bcols = [c for c in preds.columns if c.startswith("b_")]
        best_name, best = min(bt.baseline_summary.items(), key=lambda kv: kv[1]["wape"])
        seg = {}
        for key in ("demand_class", "category"):
            seg[key] = {}
            for val, g in preds.groupby(key):
                seg[key][str(val)] = {"series": int(g["product_id"].nunique()), "unidades": float(g["y"].sum()),
                                      "modelo": _wape(g, "pred"), "gbm": _wape(g, "c_gbm"), "glm": _wape(g, "c_glm"),
                                      **{c[2:]: _wape(g, c) for c in bcols}}
        report["horizons"][str(h)] = {
            "backtest": bt.summary, "components": bt.component_summary, "baselines": bt.baseline_summary,
            "best_baseline": best_name, "wape_gain_vs_best": 1 - bt.summary["wape"] / best["wape"],
            "interval_coverage": cov, "interval_coverage_holdout": cov_out, "folds": bt.folds, "segments": seg, "n_rows": int(len(rows)),
        }
        print(f"\n=== Horizonte {h} días ({len(rows):,} filas) ===")
        for f in bt.folds:
            print(f"  bloque {f['fold']} {f['test_from']} → {f['test_to']}: modelo WAPE {f['model']['wape'] * 100:.1f}% · "
                  + " · ".join(f"{n} {f[n]['wape'] * 100:.1f}%" for n in bt.baseline_summary if n in f))
        print(f"  MODELO {bt.summary['wape'] * 100:.1f}% (sesgo {bt.summary['bias'] * 100:+.1f}%) · "
              + " · ".join(f"{n} {m['wape'] * 100:.1f}%" for n, m in bt.component_summary.items()))
        for n, m in bt.baseline_summary.items():
            print(f"  baseline {n:<26} WAPE {m['wape'] * 100:.1f}% (sesgo {m['bias'] * 100:+.1f}%)")
        print(f"  → mejora de WAPE vs. {best_name}: {(1 - bt.summary['wape'] / best['wape']) * 100:+.1f}% · cobertura 80% fuera de muestra: {cov_out * 100:.1f}%")
        for val, m in seg["demand_class"].items():
            print(f"    {val:<13} {m['series']:>4} series · {m['unidades'] / preds['y'].sum():>5.1%} uds. · modelo {m['modelo'] * 100:.1f}% · "
                  f"prom.91d {m['promedio_91d'] * 100:.1f}% · TSB {m['tsb_intermitente'] * 100:.1f}%")
        preds[["product_id", "day", "fold", "y", "pred", "c_gbm", "c_glm", *bcols, "demand_class"]].to_parquet(
            PROCESSED / f"{dataset}_backtest_h{h}.parquet", index=False)

    report["elapsed_s"] = round(time.time() - t0, 1)
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / f"benchmark_{dataset}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    (REPORTS / f"benchmark_{dataset}.md").write_text(markdown(report), encoding="utf-8")
    print(f"\nlisto en {report['elapsed_s']} s")
    return report


def markdown(report: dict) -> str:
    pct = lambda v: f"{v * 100:.1f} %"
    out = [f"# Backtest: {report['dataset']}", "",
           f"{report['series']} series · {report['days']} días · protocolo del sistema: ventana expansiva, "
           f"{model.N_BLOCKS} bloques de {model.BLOCK_DAYS} días, sin fuga de información.", ""]
    for h, r in report["horizons"].items():
        out += [f"## Horizonte {h} días", "", "| Método | WAPE | MAE | Sesgo |", "|---|---|---|---|"]
        out.append(f"| **Modelo (ensamble)** | **{pct(r['backtest']['wape'])}** | {r['backtest']['mae']:.2f} | {pct(r['backtest']['bias'])} |")
        for n, m in r["components"].items():
            out.append(f"| componente {n} | {pct(m['wape'])} | {m['mae']:.2f} | {pct(m['bias'])} |")
        for n, m in r["baselines"].items():
            out.append(f"| {n.replace('_', ' ')} | {pct(m['wape'])} | {m['mae']:.2f} | {pct(m['bias'])} |")
        cov_out = r.get("interval_coverage_holdout")
        out += ["", f"Mejora de WAPE contra el mejor baseline ({r['best_baseline'].replace('_', ' ')}): "
                f"**{r['wape_gain_vs_best'] * 100:+.1f} %** · cobertura del intervalo 80 % fuera de muestra: "
                f"{pct(cov_out) if cov_out is not None else 'n/d'}", "",
                "| Bloque | Periodo | Modelo | Mejor baseline del bloque |", "|---|---|---|---|"]
        for f in r["folds"]:
            bn = min((n for n in r["baselines"] if n in f), key=lambda n: f[n]["wape"])
            out.append(f"| {f['fold']} | {f['test_from']} → {f['test_to']} | {pct(f['model']['wape'])} | {bn.replace('_', ' ')} {pct(f[bn]['wape'])} |")
        out += ["", "| Tipo de demanda | Series | Modelo | Prom. 91 d | TSB |", "|---|---|---|---|---|"]
        for val, m in r["segments"]["demand_class"].items():
            out.append(f"| {val} | {m['series']} | {pct(m['modelo'])} | {pct(m['promedio_91d'])} | {pct(m.get('tsb_intermitente', float('nan')))} |")
        out.append("")
    return "\n".join(out)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", required=True, choices=sorted(PROFILES))
    ap.add_argument("--horizons", default="7,30")
    a = ap.parse_args()
    run(a.dataset, [int(x) for x in a.horizons.split(",")])


if __name__ == "__main__":
    main()
