import argparse
import sys
import time


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", required=True, choices=["online_retail_ii", "favorita"])
    args = ap.parse_args()
    if args.dataset == "online_retail_ii":
        from . import online_retail as ds
    else:
        from . import favorita as ds

    t0 = time.time()
    report = ds.prepare()
    for s in report.pop("steps", []):
        extra = f"  ({s['unidades']:,} uds.)" if s.get("unidades") is not None else ""
        print(f"  {s['regla']:<52} {s['filas']:>10,}{extra}")
    for k, v in report.items():
        print(f"  {k}: {v}")
    print(f"listo en {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
