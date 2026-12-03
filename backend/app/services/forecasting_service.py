"""
Phase 8 — FastAPI Forecasting Service bridging Mizan AI backend with `src/models/predict.py`.

Strictly serves REAL trained model outputs from `models/best_price_forecaster.joblib`
trained on official SIAT data — NEVER fabricates hardcoded predictions if the model
artifact is not yet trained.
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Optional

# Ensure repo root is importable so `src.*` resolves cleanly regardless of cwd (`backend/` or root)
REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


class ForecastingService:
    def __init__(self) -> None:
        self._forecaster = None

    def _get_forecaster(self):
        from src.models.predict import FoodPriceForecaster

        if self._forecaster is None:
            self._forecaster = FoodPriceForecaster()
        return self._forecaster

    def get_status(self) -> dict[str, Any]:
        try:
            f = self._get_forecaster()
            if not f.is_ready():
                return {
                    "ready": False,
                    "message_uz": (
                        "Rasmiy SIAT ma'lumotlari asosida o'qitilgan ML model hali yaratilmagan. "
                        "Rasmiy SIAT fayllarini `data/raw/stat_uz/` papkasiga yuklang va `python run_ml_pipeline.py` buyrug'ini ishga tushiring."
                    ),
                    "commands": [
                        "pip install -r ml_requirements.txt",
                        "python run_ml_pipeline.py",
                    ],
                    "products": [],
                    "regions": [],
                    "market_types": [],
                    "horizons": [1, 2, 3],
                }
            meta = f.get_metadata()
            return {
                "ready": True,
                "model_name": meta["model_name"],
                "version": meta.get("version", "1.0.0"),
                "trained_at_utc": meta.get("trained_at_utc"),
                "training_period": meta.get("training_period"),
                "validation_period": meta.get("validation_period"),
                "test_period": meta.get("test_period"),
                "validation_metrics": meta.get("validation_metrics"),
                "test_metrics": meta.get("test_metrics"),
                "products": meta.get("products", []),
                "regions": meta.get("regions", []),
                "market_types": meta.get("market_types", []),
                "horizons": meta.get("horizons", [1, 2, 3]),
                "data_sources": meta.get("data_sources", []),
            }
        except Exception as exc:
            return {
                "ready": False,
                "message_uz": f"ML prognoz servisini yuklashda kutubxona yoki model yetishmayapti: {exc}",
                "commands": [
                    "pip install -r ml_requirements.txt",
                    "python run_ml_pipeline.py",
                ],
                "products": [],
                "regions": [],
                "market_types": [],
                "horizons": [1, 2, 3],
            }

    def forecast_single(
        self,
        product: str,
        region: str,
        horizon: int = 1,
        market_type: str = "markets",
        forecast_origin: Optional[str] = None,
    ) -> dict[str, Any]:
        f = self._get_forecaster()
        return f.predict(
            product=product,
            region=region,
            horizon=horizon,
            market_type=market_type,
            forecast_origin=forecast_origin,
        )

    def forecast_multi_horizon(
        self,
        product: str,
        region: str,
        market_type: str = "markets",
    ) -> dict[str, Any]:
        """Consumer & Committee helper: runs horizons 1, 2, 3 from the same unified ML model."""
        f = self._get_forecaster()
        points = []
        for h in (1, 2, 3):
            points.append(f.predict(product=product, region=region, horizon=h, market_type=market_type))
        return {
            "product": points[0]["product"],
            "region": points[0]["region"],
            "market_type": points[0]["market_type"],
            "unit": points[0]["unit"],
            "forecast_origin": points[0]["forecast_origin"],
            "last_official_price_uzs": points[0]["last_official_price_uzs"],
            "model_name": points[0]["model_name"],
            "currency": "UZS",
            "forecasts": points,
        }

    def committee_inflation_outlook(self, horizon: int = 1) -> dict[str, Any]:
        """
        Committee Regulator View: aggregates outputs of the SAME trained ML model across all
        available official (product, region) series into expected inflation % & risk alerts.
        """
        status = self.get_status()
        if not status.get("ready"):
            return {"ready": False, **status}

        f = self._get_forecaster()
        meta = f.get_metadata()
        market_types = meta.get("market_types", ["markets"])
        default_mtype = "markets" if "markets" in market_types else market_types[0]

        rows = f.predict_latest_panel(horizon=horizon, preferred_market_type=default_mtype)

        if not rows:
            return {"ready": True, "horizon": horizon, "items": [], "avg_expected_inflation_pct": 0.0}

        avg_inf = round(sum(r["expected_inflation_pct"] for r in rows) / len(rows), 2)
        rows.sort(key=lambda x: -x["expected_inflation_pct"])
        high_risk = [r for r in rows if r["expected_inflation_pct"] >= 4.0]

        return {
            "ready": True,
            "horizon": horizon,
            "model_name": meta["model_name"],
            "validation_metrics": meta.get("validation_metrics"),
            "test_metrics": meta.get("test_metrics"),
            "avg_expected_inflation_pct": avg_inf,
            "high_inflation_alerts_count": len(high_risk),
            "high_inflation_alerts": high_risk[:10],
            "items": rows,
        }


forecasting_service = ForecastingService()
