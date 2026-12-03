"""
Phase 4.3 & 4.4 — Leakage-Free Feature Engineering & Direct Multi-Horizon Target Builder.

Strict temporal guarantees:
- All lags and rolling statistics are computed independently per (product, region, market_type, unit)
  on a regular calendar-month grid (`MS`) so `lag_1_month` is ALWAYS strictly `t - 1 calendar month`.
- Missing target observations are NEVER interpolated or filled with zero.
- `.shift(1)` is strictly applied before all rolling statistics (`rolling_mean_*`, `rolling_std_*`).
- Every feature is strictly known at `forecast_origin`.
- Direct supervised targets are built for `horizon in (1, 2, 3)` where
  `target_date = forecast_origin + horizon months` and `target = actual observed price_uzs at target_date`.
"""
from __future__ import annotations

import math
from typing import Iterable

import numpy as np
import pandas as pd

SERIES_KEYS = ["product", "region", "market_type", "unit"]

NUMERICAL_FEATURES = [
    "current_price_uzs",
    "lag_1_month",
    "lag_2_months",
    "lag_3_months",
    "lag_6_months",
    "lag_12_months",
    "rolling_mean_3",
    "rolling_mean_6",
    "rolling_mean_12",
    "rolling_std_3",
    "rolling_std_6",
    "rolling_std_12",
    "pct_change_1m",
    "pct_change_3m",
    "pct_change_6m",
    "pct_change_12m",
    "month",
    "quarter",
    "year",
    "month_sin",
    "month_cos",
    "target_month",
    "target_month_sin",
    "target_month_cos",
    "horizon",
    "usd_uzs_rate",
    "usd_uzs_pct_change_1m",
    "usd_uzs_missing",
    "food_cpi_mom_lag1",
    "food_cpi_missing",
]

CATEGORICAL_FEATURES = ["product", "region", "market_type", "unit"]


def _safe_pct_change(curr: pd.Series, prev: pd.Series) -> pd.Series:
    return pd.Series(
        np.where((prev.notna()) & (prev > 0) & (curr.notna()), (curr - prev) / prev, np.nan),
        index=curr.index,
    )


def engineer_origin_features(panel_df: pd.DataFrame) -> pd.DataFrame:
    """
    Given a merged monthly panel with columns:
      date, product, region, market_type, unit, price_uzs, [usd_uzs_rate, food_cpi_mom]
    computes all strictly causal features available at each `forecast_origin = date`.
    Does NOT interpolate missing `price_uzs`.
    """
    if panel_df.empty:
        return pd.DataFrame()

    df = panel_df.copy()
    df["date_dt"] = pd.to_datetime(df["date"]).dt.to_period("M").dt.to_timestamp()

    # Ensure unique (date_dt, product, region, market_type, unit) before reindexing
    df = (
        df.sort_values("date_dt")
        .drop_duplicates(subset=["date_dt"] + SERIES_KEYS, keep="last")
        .reset_index(drop=True)
    )

    has_fx = "usd_uzs_rate" in df.columns
    has_cpi = "food_cpi_mom" in df.columns

    # National monthly macro lookups (so macro features align cleanly on calendar grid)
    fx_lookup = df.groupby("date_dt")["usd_uzs_rate"].first() if has_fx else pd.Series(dtype=float)
    cpi_lookup = df.groupby(["date_dt", "region"])["food_cpi_mom"].first() if has_cpi else pd.Series(dtype=float)

    frames: list[pd.DataFrame] = []
    for key_vals, grp in df.groupby(SERIES_KEYS, sort=False):
        prod, reg, mtype, unit = key_vals
        grp = grp.sort_values("date_dt").set_index("date_dt")
        full_idx = pd.date_range(grp.index.min(), grp.index.max(), freq="MS")
        g = grp.reindex(full_idx)
        g.index.name = "date_dt"

        g["product"] = prod
        g["region"] = reg
        g["market_type"] = mtype
        g["unit"] = unit

        # Keep observed price strictly as-is (NaN stays NaN — NO interpolation!)
        price = g["price_uzs"].astype(float)
        g["current_price_uzs"] = price

        # Calendar-aligned historical lags (strictly <= forecast_origin)
        g["lag_1_month"] = price.shift(1)
        g["lag_2_months"] = price.shift(2)
        g["lag_3_months"] = price.shift(3)
        g["lag_6_months"] = price.shift(6)
        g["lag_12_months"] = price.shift(12)

        # Strict shift(1) BEFORE rolling statistics (zero look-ahead leakage!)
        shifted = price.shift(1)
        g["rolling_mean_3"] = shifted.rolling(window=3, min_periods=2).mean()
        g["rolling_mean_6"] = shifted.rolling(window=6, min_periods=3).mean()
        g["rolling_mean_12"] = shifted.rolling(window=12, min_periods=4).mean()
        g["rolling_std_3"] = shifted.rolling(window=3, min_periods=2).std()
        g["rolling_std_6"] = shifted.rolling(window=6, min_periods=3).std()
        g["rolling_std_12"] = shifted.rolling(window=12, min_periods=4).std()

        # Price dynamics known at forecast_origin
        g["pct_change_1m"] = _safe_pct_change(price, g["lag_1_month"])
        g["pct_change_3m"] = _safe_pct_change(price, g["lag_3_months"])
        g["pct_change_6m"] = _safe_pct_change(price, g["lag_6_months"])
        g["pct_change_12m"] = _safe_pct_change(price, g["lag_12_months"])

        # Calendar features at forecast_origin
        g["month"] = g.index.month
        g["quarter"] = g.index.quarter
        g["year"] = g.index.year
        g["month_sin"] = np.sin(2.0 * math.pi * g["month"] / 12.0)
        g["month_cos"] = np.cos(2.0 * math.pi * g["month"] / 12.0)

        # Economic features with conservative publication-lag alignment
        if has_fx and not fx_lookup.empty:
            fx_s = fx_lookup.reindex(full_idx).astype(float)
            g["usd_uzs_rate"] = fx_s
            g["usd_uzs_pct_change_1m"] = _safe_pct_change(fx_s, fx_s.shift(1))
            g["usd_uzs_missing"] = fx_s.isna().astype(int)
        else:
            g["usd_uzs_rate"] = np.nan
            g["usd_uzs_pct_change_1m"] = np.nan
            g["usd_uzs_missing"] = 1

        if has_cpi and not cpi_lookup.empty:
            # Conservative 1-month publication lag: at forecast_origin t, only CPI(t-1) is guaranteed published
            reg_cpi = (
                cpi_lookup.xs(reg, level="region").reindex(full_idx).astype(float)
                if reg in cpi_lookup.index.get_level_values("region")
                else pd.Series(np.nan, index=full_idx)
            )
            lagged_cpi = reg_cpi.shift(1)
            g["food_cpi_mom_lag1"] = lagged_cpi
            g["food_cpi_missing"] = lagged_cpi.isna().astype(int)
        else:
            g["food_cpi_mom_lag1"] = np.nan
            g["food_cpi_missing"] = 1

        frames.append(g.reset_index())

    return pd.concat(frames, ignore_index=True)


def build_direct_supervised_samples(
    origin_df: pd.DataFrame,
    horizons: Iterable[int] = (1, 2, 3),
) -> pd.DataFrame:
    """
    Constructs direct supervised forecasting samples for each horizon h in (1, 2, 3):
      - forecast_origin = t (must have observed current_price_uzs and lag_1_month)
      - target_date = t + h months
      - target = actual observed price_uzs at target_date (dropped if missing; NEVER interpolated)
      - naive_prev_month_pred = current_price_uzs (known at origin t)
      - naive_prev_year_pred = observed price at (target_date - 12m), strictly <= origin t
    """
    if origin_df.empty:
        return pd.DataFrame()

    # Lookup table of actual observed prices strictly keyed by (date_dt, product, region, market_type, unit)
    obs_lookup = origin_df[["date_dt"] + SERIES_KEYS + ["price_uzs"]].copy()

    samples: list[pd.DataFrame] = []
    for h in horizons:
        h_int = int(h)
        base = origin_df.copy()
        base["forecast_origin"] = base["date_dt"]
        base["horizon"] = h_int
        base["target_date"] = base["forecast_origin"] + pd.DateOffset(months=h_int)
        base["target_month"] = base["target_date"].dt.month
        base["target_month_sin"] = np.sin(2.0 * math.pi * base["target_month"] / 12.0)
        base["target_month_cos"] = np.cos(2.0 * math.pi * base["target_month"] / 12.0)

        # Merge actual future target strictly on target_date
        target_tbl = obs_lookup.rename(columns={"date_dt": "target_date", "price_uzs": "target"})
        merged = base.merge(target_tbl, on=["target_date"] + SERIES_KEYS, how="left", validate="one_to_one")

        # Naive benchmark 1: previous known price at forecast_origin (random-walk persistence)
        merged["naive_prev_month_pred"] = merged["current_price_uzs"]

        # Naive benchmark 2: same calendar month last year (target_date - 12 months <= forecast_origin for h <= 12)
        merged["prev_year_date"] = merged["target_date"] - pd.DateOffset(months=12)
        py_tbl = obs_lookup.rename(columns={"date_dt": "prev_year_date", "price_uzs": "naive_prev_year_pred"})
        merged = merged.merge(py_tbl, on=["prev_year_date"] + SERIES_KEYS, how="left", validate="many_to_one")
        merged = merged.drop(columns=["prev_year_date"])

        # Keep ONLY valid supervised rows: real target observed AND origin price observed
        valid_mask = merged["target"].notna() & (merged["target"] > 0) & merged["current_price_uzs"].notna()
        samples.append(merged.loc[valid_mask].copy())

    full = pd.concat(samples, ignore_index=True)

    # Hard anti-leakage assertion: forecast_origin MUST ALWAYS be strictly before target_date
    if not full.empty:
        assert (full["forecast_origin"] < full["target_date"]).all(), "TEMPORAL LEAKAGE DETECTED: forecast_origin >= target_date!"

    # Format dates cleanly as YYYY-MM-DD strings
    full["forecast_origin"] = pd.to_datetime(full["forecast_origin"]).dt.strftime("%Y-%m-%d")
    full["target_date"] = pd.to_datetime(full["target_date"]).dt.strftime("%Y-%m-%d")

    keep_cols = (
        ["forecast_origin", "target_date", "target", "naive_prev_month_pred", "naive_prev_year_pred"]
        + CATEGORICAL_FEATURES
        + NUMERICAL_FEATURES
    )
    # Remove duplicate column names preserving order
    seen = set()
    ordered_cols = [c for c in keep_cols if not (c in seen or seen.add(c))]
    return full[ordered_cols].sort_values(["target_date", "product", "region", "horizon"]).reset_index(drop=True)
