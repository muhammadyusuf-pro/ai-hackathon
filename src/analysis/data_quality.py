"""
Phase 2.1 — Data Quality Audit for Official Uzbekistan Food Price Datasets.

Checks:
- Missing values & missingness rate by product/region/source
- Duplicate observations on (date, region, product, unit, market_type, source_indicator_code)
- Non-positive / invalid prices
- Unusual month-over-month price jumps (classified, NEVER silently deleted):
    * valid_observation
    * possible_data_error (e.g. >= 150% single-month jump or <= -60% drop)
    * missing_or_unavailable
    * unresolved_anomaly (e.g. 40%..150% jump or -60%..-35% drop requiring human review)
- Missing calendar months within each (product, region, market_type) series
- Inconsistent measurement units per product
- Coverage periods per source indicator
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.data_ingestion.data_catalog import DATA_PROCESSED_DIR, PROJECT_ROOT


def classify_observations(df: pd.DataFrame) -> pd.DataFrame:
    """
    Adds `mom_pct_change` and `dq_classification` without removing any rows.
    """
    out = df.copy()
    if out.empty:
        out["mom_pct_change"] = np.nan
        out["dq_classification"] = pd.Series(dtype=str)
        return out

    out["date_dt"] = pd.to_datetime(out["date"], errors="coerce")
    out = out.sort_values(["product", "region", "market_type", "date_dt"]).reset_index(drop=True)

    # Calculate month-over-month % change per series (only when consecutive months exist)
    grp_cols = ["product", "region", "market_type", "unit"]
    prev_price = out.groupby(grp_cols)["price_uzs"].shift(1)
    prev_date = out.groupby(grp_cols)["date_dt"].shift(1)
    month_gap = (out["date_dt"].dt.year - prev_date.dt.year) * 12 + (out["date_dt"].dt.month - prev_date.dt.month)

    mom = np.where((month_gap == 1) & (prev_price > 0) & out["price_uzs"].notna(), (out["price_uzs"] - prev_price) / prev_price, np.nan)
    out["mom_pct_change"] = mom

    classifications = []
    for price, status, pct in zip(out["price_uzs"], out["observation_status"], out["mom_pct_change"]):
        if pd.isna(price) or status in ("missing", "invalid", "invalid_non_positive"):
            if status in ("invalid", "invalid_non_positive"):
                classifications.append("possible_data_error")
            else:
                classifications.append("missing_or_unavailable")
        elif price <= 0:
            classifications.append("possible_data_error")
        elif pd.notna(pct) and (pct >= 1.50 or pct <= -0.60):
            classifications.append("possible_data_error")
        elif pd.notna(pct) and (pct >= 0.40 or pct <= -0.35):
            classifications.append("unresolved_anomaly")
        else:
            classifications.append("valid_observation")

    out["dq_classification"] = classifications
    return out.drop(columns=["date_dt"])


def audit_prices_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    """Runs full Phase 2.1 data quality checks and returns a structured audit dictionary."""
    if df.empty:
        return {"status": "empty_dataset", "total_rows": 0}

    classified = classify_observations(df)
    dates = pd.to_datetime(classified["date"], errors="coerce")

    # Duplicates
    key_cols = ["date", "region", "product", "unit", "market_type", "source_indicator_code"]
    dup_count = int(classified.duplicated(subset=key_cols).sum())

    # Unit consistency per product
    units_per_product = classified.groupby("product")["unit"].nunique().to_dict()
    inconsistent_units = {p: int(n) for p, n in units_per_product.items() if n > 1}

    # Missing months within each (product, region, market_type) series
    missing_months_by_series: list[dict[str, Any]] = []
    tmp = classified.copy()
    tmp["date_dt"] = dates
    for (prod, reg, mtype), g in tmp.groupby(["product", "region", "market_type"]):
        valid_dates = g.loc[g["price_uzs"].notna(), "date_dt"].dropna().sort_values()
        if len(valid_dates) < 2:
            continue
        expected_range = pd.date_range(valid_dates.min(), valid_dates.max(), freq="MS")
        actual_set = set(valid_dates.dt.to_period("M"))
        missing = [p.strftime("%Y-%m") for p in expected_range.to_period("M") if p not in actual_set]
        if missing:
            missing_months_by_series.append(
                {
                    "product": prod,
                    "region": reg,
                    "market_type": mtype,
                    "missing_month_count": len(missing),
                    "sample_missing_months": missing[:6],
                }
            )

    # Coverage per source indicator
    source_coverage = []
    for code, g in tmp.groupby("source_indicator_code"):
        vd = g.loc[g["price_uzs"].notna(), "date_dt"].dropna()
        source_coverage.append(
            {
                "source_indicator_code": code,
                "rows": int(len(g)),
                "valid_rows": int(g["price_uzs"].notna().sum()),
                "start_date": vd.min().strftime("%Y-%m") if not vd.empty else None,
                "end_date": vd.max().strftime("%Y-%m") if not vd.empty else None,
                "products": int(g["product"].nunique()),
                "regions": int(g["region"].nunique()),
            }
        )

    dq_counts = classified["dq_classification"].value_counts().to_dict()
    anomalies = classified.loc[
        classified["dq_classification"].isin(["possible_data_error", "unresolved_anomaly"]),
        ["date", "region", "product", "unit", "market_type", "price_uzs", "mom_pct_change", "dq_classification", "source_indicator_code"],
    ]

    return {
        "status": "completed",
        "total_rows": int(len(classified)),
        "valid_price_rows": int(classified["price_uzs"].notna().sum()),
        "missing_price_rows": int(classified["price_uzs"].isna().sum()),
        "missing_rate_pct": round(float(classified["price_uzs"].isna().mean() * 100.0), 2),
        "duplicate_rows": dup_count,
        "distinct_products": int(classified["product"].nunique()),
        "distinct_regions": int(classified["region"].nunique()),
        "distinct_market_types": sorted(classified["market_type"].dropna().unique().tolist()),
        "date_min": dates.min().strftime("%Y-%m-%d") if dates.notna().any() else None,
        "date_max": dates.max().strftime("%Y-%m-%d") if dates.notna().any() else None,
        "inconsistent_units_by_product": inconsistent_units,
        "dq_classification_counts": {str(k): int(v) for k, v in dq_counts.items()},
        "series_with_missing_months_count": len(missing_months_by_series),
        "missing_months_examples": missing_months_by_series[:15],
        "source_coverage": source_coverage,
        "flagged_anomaly_count": int(len(anomalies)),
        "classified_df": classified,
        "anomalies_df": anomalies,
    }


def run_data_quality_audit(prices_csv: Path | None = None) -> dict[str, Any]:
    path = prices_csv or (DATA_PROCESSED_DIR / "official_prices.csv")
    if not path.exists():
        raise FileNotFoundError(f"Processed official prices file not found: {path}")

    df = pd.read_csv(path)
    audit = audit_prices_dataframe(df)

    out_dir = PROJECT_ROOT / "reports" / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    summary_json = {k: v for k, v in audit.items() if k not in ("classified_df", "anomalies_df")}
    (out_dir / "data_quality_summary.json").write_text(
        json.dumps(summary_json, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    if "anomalies_df" in audit and not audit["anomalies_df"].empty:
        audit["anomalies_df"].to_csv(out_dir / "flagged_anomalies.csv", index=False)

    return summary_json


if __name__ == "__main__":
    print(json.dumps(run_data_quality_audit(), indent=2, ensure_ascii=False))
