import argparse
import json
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from . import data, features, insights, model
from .db import connect

MODEL_VERSION = "ens-demand-v2"


def log(msg: str) -> None:
    print(msg, flush=True)


def fmt_metrics(m: dict) -> str:
    return f"MAE {m['mae']:.2f} · WAPE {m['wape'] * 100:.1f}% · RMSE {m['rmse']:.2f} · R² {m['r2']:.3f} · sesgo {m['bias'] * 100:+.1f}%"


def run(as_of: date | None, horizons: list[int], dry_run: bool, max_days: int | None = None) -> dict:
    conn = connect()
    t0 = time.time()
    products = data.load_products(conn)
    materials = data.load_materials(conn)
    bom = data.load_bom(conn)
    demand = data.load_demand(conn)
    cal = data.load_calendar(conn)
    if demand.empty:
        raise SystemExit("No hay ventas registradas: ejecuta el seed de historia (backend/seed/02_history.js).")

    first_day = pd.to_datetime(demand["day"]).min()
    last_day = pd.Timestamp(as_of) if as_of else pd.to_datetime(demand["day"]).max()
    if max_days:
        first_day = max(first_day, last_day - pd.Timedelta(days=max_days))
    ids = products["product_id"].tolist()
    D = data.demand_matrix(demand, ids, first_day, last_day)
    min_days = features.MIN_HISTORY + model.N_BLOCKS * model.BLOCK_DAYS + max(horizons)
    if len(D) < min_days:
        raise SystemExit(
            f"Solo hay {len(D)} día(s) con historia de ventas ({D.index[0].date()} → {D.index[-1].date()}); el backtest necesita "
            f"al menos {min_days} (~1 año para estacionalidad). Carga historia con: node backend/seed/02_history.js")
    log(f"Datos: {len(ids)} productos · {len(D)} días ({D.index[0].date()} → {D.index[-1].date()}) · {int(demand['qty'].sum()):,} unidades pedidas")

    stock_p, stock_m = data.load_stock_now(conn)
    on_order = data.load_on_order(conn)
    last_issue = data.load_last_issue(conn)
    avg_stock = data.load_average_stock(conn)
    mat_ids = materials["material_id"].tolist()

    bm = bom.pivot_table(index="product_id", columns="material_id", values="qty", aggfunc="sum").reindex(index=ids, columns=mat_ids).fillna(0.0)
    C = pd.DataFrame(D.values @ bm.values, index=D.index, columns=mat_ids)

    report = {"model_version": MODEL_VERSION, "as_of": str(last_day.date()), "horizons": {}, "dry_run": dry_run}
    run_ids: dict[int, str] = {}
    forecasts: dict[int, pd.DataFrame] = {}

    for h in horizons:
        log(f"\n=== Horizonte {h} días ===")
        rows = features.build(D, cal, products, h)
        bt = model.backtest(rows, h)
        for f in bt.folds:
            log(f"  bloque {f['fold']} ({f['test_from']} → {f['test_to']}, entrena con {f['n_train']:,}): modelo WAPE {f['model']['wape'] * 100:.1f}% "
                f"| prom.28d {f['promedio_28d']['wape'] * 100:.1f}% | prom.91d {f['promedio_91d']['wape'] * 100:.1f}% "
                f"| año pasado {f['mismo_periodo_año_pasado']['wape'] * 100:.1f}%")
        best_name, best = min(bt.baseline_summary.items(), key=lambda kv: kv[1]["wape"])
        gain = 1 - bt.summary["mae"] / best["mae"]
        log(f"  MODELO       : {fmt_metrics(bt.summary)}")
        for n, m in bt.baseline_summary.items():
            log(f"  baseline {n:<26}: {fmt_metrics(m)}")
        log(f"  → mejora del MAE vs. mejor baseline ({best_name}): {gain * 100:+.1f}%")

        q_lo, q_hi = model.conformal_scores(bt.predictions)
        cov = model.coverage(bt.predictions, q_lo, q_hi)
        for n, m in bt.component_summary.items():
            log(f"  componente {n:<24}: {fmt_metrics(m)}")
        cov_out = model.holdout_coverage(bt.predictions)
        log(f"  intervalo 80%: cobertura en backtest {cov * 100:.1f}% · fuera de muestra (último bloque) "
            + (f"{cov_out * 100:.1f}%" if cov_out is not None else "n/d"))

        labeled = rows[rows["y"].notna()]
        final = model.fit(labeled)
        importance = model.feature_importance(final, rows)
        origin = rows[rows["day"] == rows["day"].max()].copy()
        origin = origin.assign(pred=model.predict(final, origin))
        lo, hi = model.interval(origin["pred"].values, q_lo, q_hi)
        origin["lo"], origin["hi"] = lo, hi

        per = bt.predictions.groupby("product_id").apply(
            lambda g: pd.Series({"wape": np.abs(g["y"] - g["pred"]).sum() / max(g["y"].sum(), 1e-9), "n": len(g)}), include_groups=False)
        origin["confidence"] = origin["product_id"].map(1 - per["wape"]).clip(0.05, 0.99).fillna(0.05)
        forecasts[h] = origin.set_index("product_id")
        report["horizons"][str(h)] = {
            "backtest": bt.summary, "baselines": bt.baseline_summary, "best_baseline": best_name, "mae_gain_vs_best_baseline": gain, "components": bt.component_summary,
            "interval_coverage": cov, "interval_coverage_holdout": cov_out, "folds": bt.folds, "feature_importance": importance, "n_samples": int(len(labeled)),
            "per_product_wape": {products.set_index("product_id").loc[i, "sku"]: round(float(v), 4) for i, v in per["wape"].items()},
        }
        top = ", ".join(f"{k} {v * 100:.0f}%" for k, v in list(importance.items())[:5])
        log(f"  variables más influyentes: {top}")

        if dry_run:
            continue
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO ml_model_runs (model_version, model_type, training_data_from, training_data_to, mae, mape, rmse, r_squared,
                                           status, completed_at, scope, horizon_days, baseline_mae, wape, n_samples, params, feature_importance)
                VALUES (%s, 'Ensemble(PoissonGLM+HistGBM)', %s, %s, %s, %s, %s, %s, 'COMPLETED', NOW(), 'DEMAND', %s, %s, %s, %s, %s, %s)
                RETURNING run_id::text""",
                        (MODEL_VERSION, first_day.date(), last_day.date(), bt.summary["mae"], None if np.isnan(bt.summary["mape"]) else bt.summary["mape"],
                         bt.summary["rmse"], None if np.isnan(bt.summary["r2"]) else bt.summary["r2"], h, best["mae"], bt.summary["wape"], int(len(labeled)),
                         json.dumps({**model.PARAMS, "baseline": best_name, "components": bt.component_summary, "interval_quantiles": [q_lo, q_hi],
                                     "interval_coverage": cov, "interval_coverage_holdout": cov_out, "folds": bt.folds}, default=str), json.dumps(importance)))
            run_ids[h] = cur.fetchone()[0]

    if dry_run:
        report["elapsed_s"] = round(time.time() - t0, 1)
        return report

    pmeta = products.set_index("product_id")
    month_idx = {}
    with conn.cursor() as cur:
        for h, run_id in run_ids.items():
            fc = forecasts[h]
            start = last_day + pd.Timedelta(days=1)
            end = last_day + pd.Timedelta(days=h)
            p_rows = []
            for pid, r in fc.iterrows():
                turn = _rotation(pid, D, avg_stock)
                p_rows.append((run_id, pid, start.date(), end.date(), float(r["pred"]), float(r["lo"]), float(r["hi"]), float(r["confidence"]),
                               turn, None if pd.isna(r["ly_seasonal"]) else float(r["ly_seasonal"]), h))
            cur.executemany("""INSERT INTO ml_predictions (run_id, product_id, period_start, period_end, predicted_demand, confidence_lower,
                               confidence_upper, confidence_score, rotation_score, seasonality_index, horizon_days)
                               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""", p_rows)

            m_rows = []
            for mid in mat_ids:
                parts = bom[bom["material_id"] == mid]
                parts = parts[parts["product_id"].isin(fc.index)]
                pred = sum(float(fc.loc[r.product_id, "pred"]) * r.qty for r in parts.itertuples())
                lo = sum(float(fc.loc[r.product_id, "lo"]) * r.qty for r in parts.itertuples())
                hi = sum(float(fc.loc[r.product_id, "hi"]) * r.qty for r in parts.itertuples())
                conf = float(np.average([fc.loc[r.product_id, "confidence"] for r in parts.itertuples()], weights=[fc.loc[r.product_id, "pred"] + 1e-6 for r in parts.itertuples()])) if len(parts) else 0.05
                m_rows.append((run_id, mid, start.date(), end.date(), pred, lo, hi, conf, h))
            cur.executemany("""INSERT INTO ml_predictions (run_id, material_id, period_start, period_end, predicted_demand, confidence_lower,
                               confidence_upper, confidence_score, horizon_days) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""", m_rows)

        h_main = 30 if 30 in run_ids else max(run_ids)
        n_ins = _write_insights(cur, run_ids[h_main], h_main, forecasts[h_main], products, materials, bom, D, C, stock_p, stock_m, on_order,
                                last_issue, last_day)
        _fill_actuals(cur, D, C, last_day)
    conn.commit()
    conn.close()
    report["runs"] = run_ids
    report["insights"] = n_ins
    report["elapsed_s"] = round(time.time() - t0, 1)
    log(f"\nGuardado: corridas {run_ids}, {n_ins} indicadores. ({report['elapsed_s']} s)")
    return report


def _rotation(pid: str, D: pd.DataFrame, avg_stock: pd.DataFrame) -> float | None:
    row = avg_stock[avg_stock["item_id"] == pid]
    if row.empty or row["avg_on_hand"].iloc[0] <= 0:
        return None
    turns = D[pid].tail(365).sum() * (365 / min(365, len(D))) / row["avg_on_hand"].iloc[0]
    return float(np.clip(turns / 24, 0, 1))


def _write_insights(cur, run_id, h, fc, products, materials, bom, D, C, stock_p, stock_m, on_order, last_issue, as_of) -> int:
    pm = products.set_index("product_id")
    sp = stock_p.set_index("item_id")
    sm = stock_m.set_index("item_id")
    oo = on_order.set_index("item_id")["on_order"] if not on_order.empty else pd.Series(dtype=float)
    li = last_issue.set_index("item_id")["last_issue"] if not last_issue.empty else pd.Series(dtype=object)
    rows = []

    revenue = pd.Series({pid: D[pid].tail(365).sum() * pm.loc[pid, "list_price"] for pid in D.columns})
    abc_p = insights.abc_classes(revenue)
    for pid in D.columns:
        mu = float(fc.loc[pid, "pred"]) / h
        series = D[pid]
        xyz, cv = insights.xyz_class(series)
        sigma = float(series.tail(90).std())
        avail = float(sp["available"].get(pid, 0.0))
        onhand = float(sp["on_hand"].get(pid, 0.0))
        lead = float(pm.loc[pid, "lead_time_days"])
        rb = insights.risk_block(avail, avail, onhand, mu, sigma, lead)
        idle = (as_of.date() - li[pid]).days if pid in li.index and pd.notna(li[pid]) else None
        rows.append((run_id, pid, None, as_of.date(), mu, None if np.isnan(cv) else cv, avail, rb["days_of_cover"], int(lead), rb["stockout_risk"],
                     rb["overstock_risk"], abc_p[pid], xyz, idle, rb["suggested_safety_stock"], rb["suggested_reorder_point"], float(pm.loc[pid, "reorder_point"])))

    mm = materials.set_index("material_id")
    mu_m = {mid: sum(float(fc.loc[r.product_id, "pred"]) / h * r.qty for r in bom[bom["material_id"] == mid].itertuples() if r.product_id in fc.index) for mid in mm.index}
    value = pd.Series({mid: C[mid].tail(365).sum() * mm.loc[mid, "unit_cost"] for mid in C.columns})
    abc_m = insights.abc_classes(value)
    for mid in mm.index:
        series = C[mid]
        xyz, cv = insights.xyz_class(series)
        sigma = float(series.tail(90).std())
        avail = float(sm["available"].get(mid, 0.0))
        onhand = float(sm["on_hand"].get(mid, 0.0))
        position = avail + float(oo.get(mid, 0.0))
        lead = float(mm.loc[mid, "lead_time_days"])
        rb = insights.risk_block(avail, position, onhand, mu_m[mid], sigma, lead, float(mm.loc[mid, "lead_time_variance"]))
        idle = (as_of.date() - li[mid]).days if mid in li.index and pd.notna(li[mid]) else None
        rows.append((run_id, None, mid, as_of.date(), mu_m[mid], None if np.isnan(cv) else cv, avail, rb["days_of_cover"], int(lead), rb["stockout_risk"],
                     rb["overstock_risk"], abc_m[mid], xyz, idle, rb["suggested_safety_stock"], rb["suggested_reorder_point"], float(mm.loc[mid, "reorder_point"])))

    cur.executemany("""INSERT INTO ml_insights (run_id, product_id, material_id, as_of_date, avg_daily_demand, demand_cv, stock_available, days_of_cover,
                       lead_time_days, stockout_risk, overstock_risk, abc_class, xyz_class, days_idle, suggested_safety_stock,
                       suggested_reorder_point, current_reorder_point) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", rows)
    return len(rows)


def _fill_actuals(cur, D: pd.DataFrame, C: pd.DataFrame, as_of) -> None:
    cur.execute("""SELECT prediction_id::text, product_id::text, material_id::text, period_start, period_end
                   FROM ml_predictions WHERE actual_demand IS NULL AND period_end <= %s""", (as_of.date(),))
    updates = []
    for pred_id, pid, mid, ps, pe in cur.fetchall():
        series = D[pid] if pid else C[mid] if mid in C.columns else None
        if series is None:
            continue
        window = series[pd.Timestamp(ps):pd.Timestamp(pe)]
        if len(window) == (pe - ps).days + 1:
            updates.append((float(window.sum()), pred_id))
    cur.executemany("UPDATE ml_predictions SET actual_demand = %s WHERE prediction_id = %s::uuid", updates)  # materiales: demanda implícita por receta


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Pronóstico de demanda e indicadores de inventario")
    ap.add_argument("--as-of", help="fecha de corte AAAA-MM-DD (por defecto, el último día con ventas)")
    ap.add_argument("--horizons", default="7,30", help="horizontes en días, separados por coma")
    ap.add_argument("--dry-run", action="store_true", help="no escribe en la base")
    ap.add_argument("--max-days", type=int, help="limita la historia usada (para pruebas)")
    a = ap.parse_args()
    as_of = date.fromisoformat(a.as_of) if a.as_of else None
    report = run(as_of, [int(x) for x in a.horizons.split(",")], a.dry_run, a.max_days)
    out = Path(__file__).resolve().parents[1] / "reports" / "last_run.json"
    out.write_text(json.dumps(report, indent=2, default=str, ensure_ascii=False), encoding="utf-8")
    log(f"Reporte: {out}")


if __name__ == "__main__":
    main()
