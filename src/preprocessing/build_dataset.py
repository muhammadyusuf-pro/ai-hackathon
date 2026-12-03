"""
Phase 4 — Final Panel Modeling Dataset Builder & Strict Chronological Splitter.

- Merges official monthly prices + verified official CPI + official CBU USD/UZS FX
  with strict many-to-one key assertions (prevents accidental row multiplication).
- Never interpolates missing target prices or fabricates daily observations.
- Splits chronologically on `target_date` (ZERO random train_test_split, ZERO overlap):
    * Preferred split: Train <= 2024-12, Validation 2025-01..2025-12, Test >= 2026-01
    * Automatic defensible fallback (70% / 15% / 15% of unique sorted target months) if
      actual official coverage does not populate those three windows sufficiently.
- Saves:
    data/processed/modeling_dataset.csv
    data/processed/train_dataset.csv
    data/processed/validation_dataset.csv
    data/processed/test_dataset.csv
    data/metadata/split_metadata.json
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd

from src.data_ingestion.additional_indicators import load_available_macro_indicators
from src.data_ingestion.data_catalog import DATA_PROCESSED_DIR, METADATA_DIR, ensure_data_dirs
from src.features.build_features import build_direct_supervised_samples, engineer_origin_features


def merge_official_panel(
    prices_df: pd.DataFrame,
    macro_dict: dict[str, pd.DataFrame] | None = None,
) -> pd.DataFrame:
    """
    Merges official monthly prices with verified macro indicators using safe many-to-one joins.
    Raises ValueError if any join unexpectedly multiplies rows.
    """
    df = prices_df.copy()
    initial_rows = len(df)
    df["date"] = pd.to_datetime(df["date"]).dt.to_period("M").dt.to_timestamp().dt.strftime("%Y-%m-%d")

    macros = macro_dict if macro_dict is not None else load_available_macro_indicators()

    if "usd_uzs" in macros and not macros["usd_uzs"].empty:
        fx = macros["usd_uzs"].copy()
        fx["date"] = pd.to_datetime(fx["date"]).dt.to_period("M").dt.to_timestamp().dt.strftime("%Y-%m-%d")
        fx = fx.groupby("date", as_index=False)["usd_uzs_rate"].mean()
        df = df.merge(fx, on="date", how="left", validate="many_to_one")

    if "cpi" in macros and not macros["cpi"].empty:
        cpi = macros["cpi"].copy()
        cpi["date"] = pd.to_datetime(cpi["date"]).dt.to_period("M").dt.to_timestamp().dt.strftime("%Y-%m-%d")
        # Prefer food CPI rows if labeled, else overall monthly CPI
        food_mask = cpi["cpi_category"].astype(str).str.lower().str.contains("food|oziq|прод", na=False)
        cpi_sub = cpi.loc[food_mask] if food_mask.any() else cpi
        cpi_agg = cpi_sub.groupby(["date", "region"], as_index=False)["cpi_value"].mean().rename(
            columns={"cpi_value": "food_cpi_mom"}
        )
        df = df.merge(cpi_agg, on=["date", "region"], how="left", validate="many_to_one")
        # Fallback to official national food CPI where region-specific CPI is not published
        nat_cpi = (
            cpi_agg.loc[cpi_agg["region"] == "Republic of Uzbekistan", ["date", "food_cpi_mom"]]
            .rename(columns={"food_cpi_mom": "_nat_food_cpi_mom"})
        )
        if not nat_cpi.empty:
            df = df.merge(nat_cpi, on="date", how="left", validate="many_to_one")
            df["food_cpi_mom"] = df["food_cpi_mom"].fillna(df["_nat_food_cpi_mom"])
            df = df.drop(columns=["_nat_food_cpi_mom"])

    if len(df) != initial_rows:
        raise ValueError(f"Row count inflated during macro merge: {initial_rows} -> {len(df)}")
    return df


def chronological_split(
    modeling_df: pd.DataFrame,
    min_val_rows: int = 12,
    min_test_rows: int = 6,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """
    Splits modeling_df strictly chronologically on `target_date`.
    Prefers: Train <= 2024-12-01 | Validation 2025-01-01..2025-12-01 | Test >= 2026-01-01.
    Falls back to 70% / 15% / 15% by unique sorted target months if actual coverage differs.
    """
    df = modeling_df.copy()
    td = pd.to_datetime(df["target_date"])

    train_pref = df.loc[td <= pd.Timestamp("2024-12-01")].copy()
    val_pref = df.loc[(td >= pd.Timestamp("2025-01-01")) & (td <= pd.Timestamp("2025-12-01"))].copy()
    test_pref = df.loc[td >= pd.Timestamp("2026-01-01")].copy()

    if len(train_pref) >= 30 and len(val_pref) >= min_val_rows and len(test_pref) >= min_test_rows:
        train_df, val_df, test_df = train_pref, val_pref, test_pref
        strategy = "preferred_calendar_cutoffs (train<=2024-12, val=2025, test>=2026)"
    else:
        unique_months = sorted(df["target_date"].unique())
        n_m = len(unique_months)
        if n_m < 6:
            raise ValueError(
                f"Insufficient distinct target months ({n_m}) for a defensible chronological train/val/test split."
            )
        tr_end = max(2, int(round(n_m * 0.70)))
        val_end = max(tr_end + 1, int(round(n_m * 0.85)))
        if val_end >= n_m:
            val_end = n_m - 1
            tr_end = max(1, val_end - 1)

        tr_months = set(unique_months[:tr_end])
        val_months = set(unique_months[tr_end:val_end])
        te_months = set(unique_months[val_end:])

        train_df = df.loc[df["target_date"].isin(tr_months)].copy()
        val_df = df.loc[df["target_date"].isin(val_months)].copy()
        test_df = df.loc[df["target_date"].isin(te_months)].copy()
        strategy = (
            f"adaptive_chronological_70_15_15_by_month "
            f"(actual coverage {unique_months[0]}..{unique_months[-1]} did not populate 2024/2025/2026 cutoffs)"
        )

    # Strict non-overlap verification (anti-leakage guard!)
    assert train_df["target_date"].max() < val_df["target_date"].min(), "Train/Validation target_date overlap!"
    assert val_df["target_date"].max() < test_df["target_date"].min(), "Validation/Test target_date overlap!"

    meta = {
        "split_strategy": strategy,
        "total_samples": int(len(df)),
        "train_samples": int(len(train_df)),
        "validation_samples": int(len(val_df)),
        "test_samples": int(len(test_df)),
        "train_target_range": [train_df["target_date"].min(), train_df["target_date"].max()],
        "validation_target_range": [val_df["target_date"].min(), val_df["target_date"].max()],
        "test_target_range": [test_df["target_date"].min(), test_df["target_date"].max()],
        "feature_availability_assumptions": {
            "price_lags_and_rolling": "Computed strictly at or before forecast_origin with shift(1) before rolling stats.",
            "usd_uzs_rate": "0-month publication lag (published daily by CBU; month-start rate known at origin).",
            "food_cpi_mom_lag1": "1-month conservative publication lag (CPI of month t-1 used at origin t).",
        },
    }
    return train_df, val_df, test_df, meta


def run_build_dataset(prices_csv: Path | None = None) -> dict[str, Any]:
    ensure_data_dirs()
    p_path = prices_csv or (DATA_PROCESSED_DIR / "official_prices.csv")
    if not p_path.exists():
        raise FileNotFoundError(f"Missing official_prices.csv: {p_path}")

    prices_df = pd.read_csv(p_path)
    if prices_df.empty or prices_df["price_uzs"].dropna().empty:
        raise ValueError("official_prices.csv is empty. Run official SIAT download/normalization first.")

    merged = merge_official_panel(prices_df)
    origin_df = engineer_origin_features(merged)
    modeling_df = build_direct_supervised_samples(origin_df, horizons=(1, 2, 3))
    train_df, val_df, test_df, meta = chronological_split(modeling_df)

    modeling_df.to_csv(DATA_PROCESSED_DIR / "modeling_dataset.csv", index=False)
    train_df.to_csv(DATA_PROCESSED_DIR / "train_dataset.csv", index=False)
    val_df.to_csv(DATA_PROCESSED_DIR / "validation_dataset.csv", index=False)
    test_df.to_csv(DATA_PROCESSED_DIR / "test_dataset.csv", index=False)
    (METADATA_DIR / "split_metadata.json").write_text(
        json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return meta


if __name__ == "__main__":
    print(json.dumps(run_build_dataset(), indent=2, ensure_ascii=False))
