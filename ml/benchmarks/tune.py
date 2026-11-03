import argparse
import json
import sys
import time
import warnings

import numpy as np
import pandas as pd

from forecast import data, features, model
from forecast.db import connect

from . import REPORTS
from .run import PROFILES, extras, load

GBM_BIG = dict(loss="poisson", learning_rate=0.05, max_iter=300, max_leaf_nodes=15, min_samples_leaf=100,
               l2_regularization=3.0, random_state=0)
VARIANTS = {
    "actual": ("Configuración actual (v2): mezcla fija 50/50", {}),
    "inner": ("Peso GBM/GLM elegido por validación interna (último bloque de entrenamiento)", {"weighting": "inner"}),
    "big": ("Boosting con más capacidad (15 hojas, 300 árboles)", {"gbm_params": GBM_BIG}),
    "inner_big": ("Validación interna + boosting grande", {"weighting": "inner", "gbm_params": GBM_BIG}),
    "glm_log": ("Regresión lineal con log de las razones de nivel", {"glm_log": True}),
}
DERIVED = {"secuencial": "Peso elegido con los bloques anteriores ya evaluados (sin reentrenar)"}


def wape(y, p) -> float:
    return float(np.abs(np.asarray(y) - np.asarray(p)).sum() / max(np.asarray(y).sum(), 1e-9))


def rows_for(ds: str, h: int):
    if ds == "sistema":
        conn = connect()
        products, demand, cal = data.load_products(conn), data.load_demand(conn), data.load_calendar(conn)
        conn.close()
        first, last = pd.to_datetime(demand["day"]).min(), pd.to_datetime(demand["day"]).max()
        D = data.demand_matrix(demand, products["product_id"].tolist(), first, last)
        return features.build(D, cal, products, h), features.SISTEMA
    D, cal, meta = load(ds)
    sc, ex = extras(ds, D, cal)
    return features.build(D, cal, meta, h, PROFILES[ds], sc, ex), PROFILES[ds]


def sequential(p: pd.DataFrame) -> np.ndarray:
    out = np.empty(len(p))
    for k in sorted(p["fold"].unique()):
        prev, cur = p[p["fold"] < k], (p["fold"] == k).values
        w = 0.5 if prev.empty else float(model.WEIGHT_GRID[int(np.argmin(
            [np.abs(prev["y"] - (w * prev["c_gbm"] + (1 - w) * prev["c_glm"])).sum() for w in model.WEIGHT_GRID]))])
        out[cur] = w * p.loc[cur, "c_gbm"].values + (1 - w) * p.loc[cur, "c_glm"].values
    return out


def coverage_by_level(p: pd.DataFrame, calib_folds, test_fold, bins: int) -> tuple[float, float]:
    cal, test = p[p["fold"].isin(calib_folds)], p[p["fold"] == test_fold]
    edges = np.quantile(cal["pred"], np.linspace(0, 1, bins + 1)[1:-1]) if bins > 1 else np.array([])
    zc = (cal["y"] - cal["pred"]).values / np.sqrt(cal["pred"].values + 1)
    gc, gt = np.searchsorted(edges, cal["pred"].values), np.searchsorted(edges, test["pred"].values)
    q = {b: np.quantile(zc[gc == b], [0.10, 0.90]) for b in range(bins)}
    s = np.sqrt(test["pred"].values + 1)
    lo = np.clip(test["pred"].values + np.array([q[b][0] for b in gt]) * s, 0, None)
    hi = np.clip(test["pred"].values + np.array([q[b][1] for b in gt]) * s, 0, None)
    y = test["y"].values
    return float(np.mean((y >= lo) & (y <= hi))), float((hi - lo).sum() / y.sum())


def run(datasets: list[str]) -> dict:
    res = {}
    for ds in datasets:
        for h in (7, 30):
            t0 = time.time()
            rows, prof = rows_for(ds, h)
            key = f"{ds} · {h} d"
            res[key] = {"variants": {}, "coverage": {}}
            for name, (_, kw) in VARIANTS.items():
                bt = model.backtest(rows, h, prof, **kw)
                p = bt.predictions
                dev, test = p[p["fold"] <= 2], p[p["fold"] == 3]
                rec = {"dev": wape(dev["y"], dev["pred"]), "test": wape(test["y"], test["pred"]),
                       "w_gbm": [f["w_gbm"] for f in bt.folds]}
                if name == "actual":
                    bcols = [c for c in p.columns if c.startswith("b_")]
                    res[key]["baseline_dev"] = min(wape(dev["y"], dev[c]) for c in bcols)
                    res[key]["baseline_test"] = min(wape(test["y"], test[c]) for c in bcols)
                    seq = sequential(p)
                    m = (p["fold"] <= 2).values
                    res[key]["variants"]["secuencial"] = {"dev": wape(p["y"][m], seq[m]), "test": wape(p["y"][~m], seq[~m])}
                    for bins in (1, 3):
                        res[key]["coverage"][f"{bins} grupo(s)"] = {
                            "dev": coverage_by_level(p, [1], 2, bins), "test": coverage_by_level(p, [1, 2], 3, bins)}
                res[key]["variants"][name] = rec
                print(f"{key:<26} {name:<10} desarrollo {rec['dev']:.4f} · prueba {rec['test']:.4f}", flush=True)
            print(f"   ({time.time() - t0:.0f} s)", flush=True)
    return res


def decide(res: dict) -> dict:
    names = [n for n in [*VARIANTS, *DERIVED] if n != "actual"]
    summary = {}
    for n in names:
        rel_dev = [r["variants"][n]["dev"] / r["variants"]["actual"]["dev"] - 1 for r in res.values()]
        rel_test = [r["variants"][n]["test"] / r["variants"]["actual"]["test"] - 1 for r in res.values()]
        summary[n] = {"dev_mean": float(np.mean(rel_dev)), "dev_wins": int(sum(x < 0 for x in rel_dev)),
                      "test_mean": float(np.mean(rel_test)), "test_wins": int(sum(x < 0 for x in rel_test)), "n": len(rel_dev)}
    best = min(summary, key=lambda n: summary[n]["dev_mean"])
    b = summary[best]
    adopt = b["dev_mean"] < 0 and b["dev_wins"] > b["n"] / 2 and b["test_mean"] < 0 and b["test_wins"] > b["n"] / 2
    return {"summary": summary, "candidate": best, "adopted": bool(adopt)}


def markdown(res: dict, dec: dict) -> str:
    pct = lambda v: f"{v * 100:+.1f} %"
    desc = {**{k: v[0] for k, v in VARIANTS.items()}, **DERIVED}
    out = ["# Ajuste del modelo (Paso 4)", "",
           "Regla: se decide con los bloques 1-2 del backtest (desarrollo) y se confirma en el bloque 3 (prueba, no usado "
           "para decidir). Un cambio se adopta solo si mejora en desarrollo y se confirma en prueba, en la mayoría de los casos.", "",
           "## Variantes (cambio de WAPE contra la configuración actual; negativo = mejor)", "",
           "| Variante | Desarrollo (promedio) | Gana en desarrollo | Prueba (promedio) | Gana en prueba |", "|---|---|---|---|---|"]
    for n, s in dec["summary"].items():
        out.append(f"| {desc[n]} | {pct(s['dev_mean'])} | {s['dev_wins']} de {s['n']} | {pct(s['test_mean'])} | {s['test_wins']} de {s['n']} |")
    c = dec["candidate"]
    out += ["", f"**Candidata por desarrollo:** {desc[c]}. **Decisión:** "
            + ("se adopta (se confirmó en prueba)." if dec["adopted"] else
               "no se adopta: la mejora de desarrollo no se confirmó en el bloque de prueba. Se mantiene la mezcla fija 50/50."),
            "", "## WAPE por conjunto de datos", "",
            "| Datos · horizonte | Mejor baseline (prueba) | " + " | ".join(n for n in ["actual", *dec["summary"]]) + " |",
            "|---|---|" + "---|" * (1 + len(dec["summary"]))]
    for key, r in res.items():
        cells = [f"{r['variants'][n]['dev'] * 100:.2f} / {r['variants'][n]['test'] * 100:.2f}" for n in ["actual", *dec["summary"]]]
        out.append(f"| {key} | {r['baseline_test'] * 100:.2f} | " + " | ".join(cells) + " |")
    out += ["", "Cada celda: WAPE % en desarrollo / en prueba.", "",
            "## Intervalo 80 %: global contra por nivel de demanda (Mondrian, 3 grupos)", "",
            "| Datos · horizonte | Global: cobertura dev / prueba (ancho) | Por nivel: cobertura dev / prueba (ancho) |", "|---|---|---|"]
    for key, r in res.items():
        g, m = r["coverage"]["1 grupo(s)"], r["coverage"]["3 grupo(s)"]
        out.append(f"| {key} | {g['dev'][0]:.1%} / {g['test'][0]:.1%} ({g['test'][1]:.2f}) | "
                   f"{m['dev'][0]:.1%} / {m['test'][0]:.1%} ({m['test'][1]:.2f}) |")
    out += ["", "Ancho = suma del ancho de los intervalos / demanda real del bloque de prueba.", ""]
    return "\n".join(out)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    warnings.filterwarnings("ignore")
    ap = argparse.ArgumentParser()
    ap.add_argument("--datasets", default="sistema,online_retail_ii,favorita")
    a = ap.parse_args()
    res = run(a.datasets.split(","))
    dec = decide(res)
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "tuning.json").write_text(json.dumps({"results": res, "decision": dec}, ensure_ascii=False, indent=2), encoding="utf-8")
    (REPORTS / "tuning.md").write_text(markdown(res, dec), encoding="utf-8")
    print(f"\nCandidata: {dec['candidate']} · adoptada: {dec['adopted']}")


if __name__ == "__main__":
    main()
