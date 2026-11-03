from pathlib import Path

ML_DIR = Path(__file__).resolve().parents[1]
RAW = ML_DIR / "data" / "raw"
INTERIM = ML_DIR / "data" / "interim"
PROCESSED = ML_DIR / "data" / "processed"
REPORTS = ML_DIR / "reports"
