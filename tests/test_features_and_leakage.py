"""Automated tests for Phase 4: lags, shift(1) rolling stats, horizons, chronological split & zero leakage."""
from __future__ import annotations

import numpy as np
import pandas as pd

from src.features.build_features import build_direct_supervised_samples, engineer_origin_features
from src.preprocessing.build_dataset import chronological_split, merge_official_panel


def _make_in_memory_monthly_panel(n_months: int = 36) -> pd.DataFrame:
    """In-memory deterministic fixture strictly for unit-testing temporal math & leakage guards."""
    dates = pd.date_range("2022-01-01", periods=n_months, freq="MS")
    rows = []
    for prod, base, unit in [("potato", 5000.0, "UZS/kg"), ("milk", 11000.0, "UZS/liter")]:
        for reg, mult in [("Samarkand", 1.0), ("Tashkent City", 1.08)]:
            for idx, dt in enumerate(dates):
                # Deliberately leave one missing month to verify NO target interpolation!
                price = np.nan if (prod == "potato" and reg == "Samarkand" and idx == 15) else round(base * mult + idx * 120.0, 1)
                rows.append(
                    {
                        "date": dt.strftime("%Y-%m-%d"),
                        "region": reg,
                        "product": prod,
                        "price_uzs": price,
                        "unit": unit,
                        "market_type": "markets",
                        "source_indicator_code": "1.11.03.0002",
                        "source_name": "UnitTest Fixture",
                        "observation_status": "missing" if pd.isna(price) else "observed",
                    }
                )
    return pd.DataFrame(rows)


def test_lags_shift1_rolling_and_no_target_interpolation():
    panel = _make_in_memory_monthly_panel(30)
    origin_df = engineer_origin_features(panel)

    sub = origin_df.loc[(origin_df["product"] == "potato") & (origin_df["region"] == "Samarkand")].sort_values("date_dt")
    # Month index 15 was NaN -> MUST stay NaN (never interpolated!)
    assert pd.isna(sub.iloc[15]["current_price_uzs"])
    # Month index 16 lag_1_month MUST be NaN (calendar-accurate lag across missing month!)
    assert pd.isna(sub.iloc[16]["lag_1_month"])
    # Month index 5 rolling_mean_3 MUST equal mean of indices [2, 3, 4] (strict shift(1) — excludes index 5!)
    expected_rm3 = float(np.mean([sub.iloc[2]["current_price_uzs"], sub.iloc[3]["current_price_uzs"], sub.iloc[4]["current_price_uzs"]]))
    assert abs(sub.iloc[5]["rolling_mean_3"] - expected_rm3) < 1e-6


def test_direct_horizons_and_zero_temporal_leakage():
    panel = _make_in_memory_monthly_panel(36)
    fx = pd.DataFrame(
        {
            "date": pd.date_range("2022-01-01", periods=36, freq="MS").strftime("%Y-%m-%d"),
            "usd_uzs_rate": [11000.0 + i * 40.0 for i in range(36)],
        }
    )
    cpi = pd.DataFrame(
        [
            {"date": d.strftime("%Y-%m-%d"), "region": r, "cpi_category": "Food", "cpi_value": 100.5 + (i % 3) * 0.2}
            for r in ("Samarkand", "Tashkent City")
            for i, d in enumerate(pd.date_range("2022-01-01", periods=36, freq="MS"))
        ]
    )
    merged = merge_official_panel(panel, {"usd_uzs": fx, "cpi": cpi})
    assert len(merged) == len(panel), "Macro merge must never multiply panel rows!"

    origin_df = engineer_origin_features(merged)
    sup = build_direct_supervised_samples(origin_df, horizons=(1, 2, 3))

    assert not sup.empty
    assert set(sup["horizon"].unique()) == {1, 2, 3}
    # Strict anti-leakage: every forecast_origin < target_date AND target is never NaN
    assert (pd.to_datetime(sup["forecast_origin"]) < pd.to_datetime(sup["target_date"])).all()
    assert sup["target"].notna().all()

    # Verify target_date == forecast_origin + horizon months
    for _, row in sup.head(20).iterrows():
        expected_td = pd.Timestamp(row["forecast_origin"]) + pd.DateOffset(months=int(row["horizon"]))
        assert pd.Timestamp(row["target_date"]) == expected_td

    # Verify chronological split has zero target_date overlap
    tr, va, te, meta = chronological_split(sup)
    assert tr["target_date"].max() < va["target_date"].min()
    assert va["target_date"].max() < te["target_date"].min()
    assert len(tr) + len(va) + len(te) == len(sup)
