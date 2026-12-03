"""
Phase 7 — Production-Style Inference Module (`src/models/predict.py`).

- Loads serialized best model (`models/best_price_forecaster.joblib`) + `models/model_metadata.json`.
- Reproduces exact training feature engineering from verified historical official prices
  (`data/processed/official_prices.csv` + optional verified macro indicators).
- Never fabricates future economic indicators during inference.
- Returns predicted price in UZS, expected horizon inflation %, calibrated prediction interval,
  and clear error messages if required inputs or artifacts are unavailable.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
import pandas as pd

from src.data_ingestion.data_catalog import DATA_PROCESSED_DIR
from src.features.build_features import engineer_origin_features
from src.models.train_models import BEST_MODEL_PATH, MODEL_METADATA_PATH
from src.preprocessing.build_dataset import merge_official_panel


class ForecastArtifactNotReadyError(RuntimeError):
    """Raised when the official-data trained model artifact is not yet present on disk."""


class ForecastInputUnavailableError(ValueError):
    """Raised when official historical data is missing for the requested product/region/origin."""


class FoodPriceForecaster:
    def __init__(
        self,
        model_path: Path = BEST_MODEL_PATH,
        metadata_path: Path = MODEL_METADATA_PATH,
        prices_csv: Path | None = None,
    ) -> None:
        self.model_path = Path(model_path)
        self.metadata_path = Path(metadata_path)
        self.prices_csv = prices_csv or (DATA_PROCESSED_DIR / "official_prices.csv")
        self._pipeline = None
        self._metadata: dict[str, Any] | None = None
        self._origin_df: pd.DataFrame | None = None
        self._origin_mtime: float | None = None

    def is_ready(self) -> bool:
        return self.model_path.exists() and self.metadata_path.exists() and self.prices_csv.exists()

    def load(self) -> tuple[Any, dict[str, Any]]:
        if not self.model_path.exists() or not self.metadata_path.exists():
            raise ForecastArtifactNotReadyError(
                "Trained official food price model not found under `models/`. "
                "Download official SIAT datasets into `data/raw/stat_uz/` and run `python run_ml_pipeline.py`."
            )
        if self._pipeline is None:
            self._pipeline = joblib.load(self.model_path)
            self._metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))
        return self._pipeline, self._metadata

    def get_metadata(self) -> dict[str, Any]:
        _, meta = self.load()
        return meta

    def _get_origin_df(self, history_df: Optional[pd.DataFrame] = None) -> pd.DataFrame:
        if history_df is not None:
            if history_df.empty:
                raise ForecastInputUnavailableError("No official historical price observations available.")
            return engineer_origin_features(merge_official_panel(history_df.copy()))

        mtime = self.prices_csv.stat().st_mtime
        if self._origin_df is None or self._origin_mtime != mtime:
            raw_hist = pd.read_csv(self.prices_csv)
            if raw_hist.empty:
                raise ForecastInputUnavailableError("No official historical price observations available.")
            self._origin_df = engineer_origin_features(merge_official_panel(raw_hist))
            self._origin_mtime = mtime
        return self._origin_df

    def predict(
        self,
        product: str,
        region: str,
        horizon: int = 1,
        market_type: str = "markets_and_stores",
        forecast_origin: Optional[str] = None,
        history_df: Optional[pd.DataFrame] = None,
    ) -> dict[str, Any]:
        if horizon not in (1, 2, 3):
            raise ForecastInputUnavailableError("Forecast horizon must be 1, 2, or 3 months.")

        pipeline, meta = self.load()
        origin_df = self._get_origin_df(history_df)

        # Match requested (product, region, market_type); fall back gracefully if market_type unspecified
        sub = origin_df.loc[
            (origin_df["product"].str.lower() == product.strip().lower())
            & (origin_df["region"].str.lower() == region.strip().lower())
            & (origin_df["current_price_uzs"].notna())
        ].copy()

        if sub.empty:
            raise ForecastInputUnavailableError(
                f"No official historical observations for product='{product}' in region='{region}'. "
                f"Available products: {meta.get('products')}, regions: {meta.get('regions')}."
            )

        m_sub = sub.loc[sub["market_type"].str.lower() == market_type.strip().lower()]
        if not m_sub.empty:
            sub = m_sub

        sub = sub.sort_values("date_dt")
        if forecast_origin:
            origin_ts = pd.to_datetime(forecast_origin).to_period("M").to_timestamp()
            exact = sub.loc[sub["date_dt"] == origin_ts]
            if exact.empty:
                raise ForecastInputUnavailableError(
                    f"No observed price at forecast_origin={forecast_origin} for ({product}, {region})."
                )
            row = exact.iloc[-1].copy()
        else:
            row = sub.iloc[-1].copy()

        origin_ts = pd.Timestamp(row["date_dt"])
        target_ts = origin_ts + pd.DateOffset(months=int(horizon))

        row["horizon"] = int(horizon)
        row["target_month"] = int(target_ts.month)
        row["target_month_sin"] = math.sin(2.0 * math.pi * target_ts.month / 12.0)
        row["target_month_cos"] = math.cos(2.0 * math.pi * target_ts.month / 12.0)

        feature_cols = meta["feature_list"]
        X_infer = pd.DataFrame([{col: row.get(col, np.nan) for col in feature_cols}])

        pred_val = float(pipeline.predict(X_infer)[0])
        if not np.isfinite(pred_val) or pred_val <= 0:
            raise RuntimeError(f"Model produced invalid prediction: {pred_val}")

        current_price = float(row["current_price_uzs"])
        expected_inflation_pct = round(((pred_val - current_price) / current_price) * 100.0, 2) if current_price > 0 else 0.0

        # Validated empirical 90% uncertainty interval from validation residuals
        p90_map = meta.get("validation_p90_abs_error_by_horizon", {})
        half_width = float(p90_map.get(str(int(horizon)), 0.0))
        low_uzs = max(1.0, round(pred_val - half_width, 0))
        high_uzs = round(pred_val + half_width, 0)

        return {
            "product": str(row["product"]),
            "region": str(row["region"]),
            "market_type": str(row["market_type"]),
            "unit": str(row["unit"]),
            "forecast_origin": origin_ts.strftime("%Y-%m"),
            "horizon": int(horizon),
            "target_month": target_ts.strftime("%Y-%m"),
            "last_official_price_uzs": round(current_price, 0),
            "predicted_price_uzs": round(pred_val, 0),
            "expected_inflation_pct": expected_inflation_pct,
            "prediction_interval_90_uzs": [low_uzs, high_uzs] if half_width > 0 else None,
            "model_name": meta["model_name"],
            "model_version": meta.get("version", "1.0.0"),
            "currency": "UZS",
        }

    def predict_latest_panel(
        self,
        horizon: int = 1,
        preferred_market_type: str = "markets",
    ) -> list[dict[str, Any]]:
        """
        Vectorized batch inference across the latest official observation of every (product, region).
        Uses the exact same serialized pipeline as `predict()`, completing in milliseconds.
        """
        if horizon not in (1, 2, 3):
            raise ForecastInputUnavailableError("Forecast horizon must be 1, 2, or 3 months.")

        pipeline, meta = self.load()
        origin_df = self._get_origin_df()
        valid = origin_df.loc[origin_df["current_price_uzs"].notna()].copy()
        if valid.empty:
            return []

        # Prefer requested market_type per (product, region), else pick the latest available channel
        valid["_m_pref"] = (valid["market_type"].str.lower() == preferred_market_type.strip().lower()).astype(int)
        latest = (
            valid.sort_values(["product", "region", "_m_pref", "date_dt"])
            .groupby(["product", "region"], as_index=False)
            .tail(1)
            .reset_index(drop=True)
        )

        origin_ts_series = pd.to_datetime(latest["date_dt"])
        target_ts_series = origin_ts_series + pd.DateOffset(months=int(horizon))
        latest["horizon"] = int(horizon)
        latest["target_month"] = target_ts_series.dt.month.astype(int)
        latest["target_month_sin"] = np.sin(2.0 * np.pi * latest["target_month"] / 12.0)
        latest["target_month_cos"] = np.cos(2.0 * np.pi * latest["target_month"] / 12.0)

        feature_cols = meta["feature_list"]
        for col in feature_cols:
            if col not in latest.columns:
                latest[col] = np.nan
        preds = np.clip(pipeline.predict(latest[feature_cols]), 1.0, None)

        p90_map = meta.get("validation_p90_abs_error_by_horizon", {})
        half_width = float(p90_map.get(str(int(horizon)), 0.0))

        results: list[dict[str, Any]] = []
        for idx, row in latest.iterrows():
            pred_val = float(preds[idx])
            curr = float(row["current_price_uzs"])
            if not np.isfinite(pred_val) or pred_val <= 0 or curr <= 0:
                continue
            exp_inf = round(((pred_val - curr) / curr) * 100.0, 2)
            low_uzs = max(1.0, round(pred_val - half_width, 0))
            high_uzs = round(pred_val + half_width, 0)
            results.append(
                {
                    "product": str(row["product"]),
                    "region": str(row["region"]),
                    "market_type": str(row["market_type"]),
                    "unit": str(row["unit"]),
                    "forecast_origin": origin_ts_series.iloc[idx].strftime("%Y-%m"),
                    "horizon": int(horizon),
                    "target_month": target_ts_series.iloc[idx].strftime("%Y-%m"),
                    "last_official_price_uzs": round(curr, 0),
                    "predicted_price_uzs": round(pred_val, 0),
                    "expected_inflation_pct": exp_inf,
                    "prediction_interval_90_uzs": [low_uzs, high_uzs] if half_width > 0 else None,
                    "model_name": meta["model_name"],
                    "model_version": meta.get("version", "1.0.0"),
                    "currency": "UZS",
                }
            )
        return results
