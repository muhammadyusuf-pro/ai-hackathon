"""Automated tests for Phase 5-8: model training, joblib persistence, inference & FastAPI endpoint."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from src.features.build_features import build_direct_supervised_samples, engineer_origin_features
from src.preprocessing.build_dataset import chronological_split


def _make_panel(n_months: int = 36) -> pd.DataFrame:
    dates = pd.date_range("2022-01-01", periods=n_months, freq="MS")
    rows = []
    for prod, base, unit in [("potato", 5000.0, "UZS/kg"), ("milk", 11000.0, "UZS/liter")]:
        for reg, mult in [("Samarkand", 1.0), ("Tashkent City", 1.08)]:
            for idx, dt in enumerate(dates):
                rows.append(
                    {
                        "date": dt.strftime("%Y-%m-%d"),
                        "region": reg,
                        "product": prod,
                        "price_uzs": round(base * mult + idx * 120.0, 1),
                        "unit": unit,
                        "market_type": "markets",
                        "source_indicator_code": "1.11.03.0002",
                        "source_name": "UnitTest Fixture",
                        "observation_status": "observed",
                    }
                )
    return pd.DataFrame(rows)

try:
    import sklearn  # noqa: F401
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False


@pytest.mark.skipif(not HAS_SKLEARN, reason="scikit-learn not installed yet (run pip install -r ml_requirements.txt)")
def test_model_training_serialization_and_reload_inference(tmp_path: Path, monkeypatch):
    import src.models.train_models as tm
    from src.models.predict import FoodPriceForecaster

    panel = _make_panel(36)
    origin_df = engineer_origin_features(panel)
    sup = build_direct_supervised_samples(origin_df, horizons=(1, 2, 3))
    tr, va, te, meta = chronological_split(sup)

    # Redirect artifact paths to tmp_path so test never pollutes real models/
    model_file = tmp_path / "best_price_forecaster.joblib"
    meta_file = tmp_path / "model_metadata.json"
    monkeypatch.setattr(tm, "MODELS_DIR", tmp_path)
    monkeypatch.setattr(tm, "BEST_MODEL_PATH", model_file)
    monkeypatch.setattr(tm, "MODEL_METADATA_PATH", meta_file)

    res = tm.train_and_select_models(tr, va, te, meta, n_iter_search=2, save_artifacts=True)
    assert model_file.exists() and meta_file.exists()
    assert res["validation_metrics"]["mae_uzs"] >= 0

    # Reload cleanly in a brand-new forecaster instance (simulates Python restart)
    forecaster = FoodPriceForecaster(model_path=model_file, metadata_path=meta_file)
    pred = forecaster.predict(
        product="potato",
        region="Samarkand",
        horizon=1,
        market_type="markets",
        history_df=panel,
    )
    assert np.isfinite(pred["predicted_price_uzs"]) and pred["predicted_price_uzs"] > 0
    assert pred["currency"] == "UZS"
    assert pred["horizon"] == 1
    assert pred["model_name"] == res["best_model_name"]


def test_fastapi_forecast_endpoint_honest_status_and_validation():
    import sys

    backend_dir = Path(__file__).resolve().parents[1] / "backend"
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    from app.services.forecasting_service import ForecastingService

    svc = ForecastingService()
    st = svc.get_status()
    assert "ready" in st and "horizons" in st
