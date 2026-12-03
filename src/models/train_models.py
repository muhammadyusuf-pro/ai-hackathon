"""
Phase 5 & 7 — Pooled Panel Model Training, Chronological Tuning, Selection & Serialization.

Guarantees:
- Preprocessing fitted ONLY on training data inside each sklearn Pipeline.
- Hyperparameter tuning uses chronological `TimeSeriesSplit` on training data sorted by `target_date`.
- Model selection uses Validation MAE ONLY — test data is NEVER touched until final evaluation.
- Saves best model artifact via joblib to `models/best_price_forecaster.joblib` + `models/model_metadata.json`.
"""
from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import RandomizedSearchCV, TimeSeriesSplit
from sklearn.pipeline import Pipeline

from src.data_ingestion.data_catalog import DATA_PROCESSED_DIR, METADATA_DIR, PROJECT_ROOT, load_catalog
from src.features.build_features import CATEGORICAL_FEATURES, NUMERICAL_FEATURES
from src.models.evaluate_models import (
    evaluate_naive_benchmarks,
    generate_evaluation_reports,
    regression_metrics,
)
from src.models.model_registry import RANDOM_SEED, get_model_registry
from src.models.preprocessing import build_preprocessor

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

MODELS_DIR = PROJECT_ROOT / "models"
BEST_MODEL_PATH = MODELS_DIR / "best_price_forecaster.joblib"
MODEL_METADATA_PATH = MODELS_DIR / "model_metadata.json"


def train_and_select_models(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    split_meta: dict[str, Any],
    n_iter_search: int = 5,
    save_artifacts: bool = True,
    use_gpu: bool = True,
) -> dict[str, Any]:
    # Sort training rows strictly chronologically for TimeSeriesSplit
    tr = train_df.sort_values(["target_date", "forecast_origin"]).reset_index(drop=True)
    va = val_df.sort_values(["target_date", "forecast_origin"]).reset_index(drop=True)
    te = test_df.sort_values(["target_date", "forecast_origin"]).reset_index(drop=True)

    num_cols = [c for c in NUMERICAL_FEATURES if c in tr.columns]
    cat_cols = [c for c in CATEGORICAL_FEATURES if c in tr.columns]
    feature_cols = num_cols + cat_cols

    X_train, y_train = tr[feature_cols], tr["target"].values
    X_val, y_val = va[feature_cols], va["target"].values
    X_test, y_test = te[feature_cols], te["target"].values

    registry = get_model_registry(RANDOM_SEED, use_gpu=use_gpu)
    n_splits = 3 if len(tr) >= 40 else 2
    tscv = TimeSeriesSplit(n_splits=n_splits)

    results_rows: list[dict[str, Any]] = []
    fitted_models: dict[str, Any] = {}
    val_preds_map: dict[str, np.ndarray] = {}
    device_map: dict[str, str] = {}

    total_models = len(registry)
    for idx, spec in enumerate(registry, start=1):
        print(
            f"  [{idx}/{total_models}] Training {spec.name} (device={spec.device}, cv_n_jobs={spec.cv_n_jobs})...",
            flush=True,
        )
        pipe = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor(spec.family, num_cols, cat_cols)),
                ("model", spec.estimator),
            ]
        )
        t0 = time.perf_counter()
        best_params: dict[str, Any] = {}

        if spec.param_distributions and len(tr) >= 24:
            max_combos = 1
            for v in spec.param_distributions.values():
                max_combos *= len(v)
            search = RandomizedSearchCV(
                estimator=pipe,
                param_distributions=spec.param_distributions,
                n_iter=min(n_iter_search, max_combos),
                scoring="neg_mean_absolute_error",
                cv=tscv,
                random_state=RANDOM_SEED,
                n_jobs=spec.cv_n_jobs,
                refit=True,
            )
            search.fit(X_train, y_train)
            fitted = search.best_estimator_
            best_params = search.best_params_
        else:
            pipe.fit(X_train, y_train)
            fitted = pipe

        train_sec = round(time.perf_counter() - t0, 3)

        p0 = time.perf_counter()
        tr_pred = np.clip(fitted.predict(X_train), 1.0, None)
        va_pred = np.clip(fitted.predict(X_val), 1.0, None)
        pred_sec = round(time.perf_counter() - p0, 4)

        tr_m = regression_metrics(y_train, tr_pred)
        va_m = regression_metrics(y_val, va_pred)
        overfit_ratio = round(va_m["mae_uzs"] / max(1e-6, tr_m["mae_uzs"]), 2)

        fitted_models[spec.name] = fitted
        val_preds_map[spec.name] = va_pred
        device_map[spec.name] = spec.device
        results_rows.append(
            {
                "model_name": spec.name,
                "family": spec.family,
                "device": spec.device,
                "train_mae_uzs": tr_m["mae_uzs"],
                "train_rmse_uzs": tr_m["rmse_uzs"],
                "train_r2": tr_m["r2"],
                "val_mae_uzs": va_m["mae_uzs"],
                "val_rmse_uzs": va_m["rmse_uzs"],
                "val_wape_pct": va_m["wape_pct"],
                "val_r2": va_m["r2"],
                "overfit_ratio": overfit_ratio,
                "train_time_sec": train_sec,
                "predict_time_sec": pred_sec,
                "best_params": json.dumps(best_params, default=str),
            }
        )
        print(
            f"      Done in {train_sec:.1f}s | Val MAE: {va_m['mae_uzs']:,.1f} UZS | "
            f"Val WAPE: {va_m['wape_pct']:.2f}% | R2: {va_m['r2']:.4f}",
            flush=True,
        )

    comparison_df = pd.DataFrame(results_rows).sort_values("val_mae_uzs", ascending=True).reset_index(drop=True)
    best_model_name = str(comparison_df.iloc[0]["model_name"])
    best_pipeline = fitted_models[best_model_name]
    best_val_preds = val_preds_map[best_model_name]

    # Evaluate ONLY the selected best model on the held-out Test period
    best_test_preds = np.clip(best_pipeline.predict(X_test), 1.0, None)
    test_metrics = regression_metrics(y_test, best_test_preds)
    val_metrics = regression_metrics(y_val, best_val_preds)

    # Validated empirical 90% prediction interval width by horizon (from validation residuals ONLY)
    val_abs_err = np.abs(y_val - best_val_preds)
    interval_by_horizon: dict[str, float] = {}
    for h in sorted(va["horizon"].unique()):
        h_err = val_abs_err[va["horizon"].values == h]
        interval_by_horizon[str(int(h))] = round(float(np.quantile(h_err, 0.90)), 1) if len(h_err) else round(float(np.quantile(val_abs_err, 0.90)), 1)

    val_benchmarks = evaluate_naive_benchmarks(va)
    test_benchmarks = evaluate_naive_benchmarks(te)

    eval_summary = generate_evaluation_reports(
        comparison_df=comparison_df,
        best_model_name=best_model_name,
        best_pipeline=best_pipeline,
        val_df=va,
        test_df=te,
        val_preds=best_val_preds,
        test_preds=best_test_preds,
        val_benchmarks=val_benchmarks,
        test_benchmarks=test_benchmarks,
        split_meta=split_meta,
    )

    catalog = load_catalog()
    metadata = {
        "version": "1.0.0",
        "model_name": best_model_name,
        "compute_device": device_map.get(best_model_name, "cpu"),
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "training_period": split_meta.get("train_target_range"),
        "validation_period": split_meta.get("validation_target_range"),
        "test_period": split_meta.get("test_target_range"),
        "feature_list": feature_cols,
        "numerical_features": num_cols,
        "categorical_features": cat_cols,
        "products": sorted(tr["product"].dropna().unique().tolist()),
        "regions": sorted(tr["region"].dropna().unique().tolist()),
        "market_types": sorted(tr["market_type"].dropna().unique().tolist()),
        "horizons": [int(h) for h in sorted(tr["horizon"].unique().tolist())],
        "validation_metrics": val_metrics,
        "test_metrics": test_metrics,
        "validation_p90_abs_error_by_horizon": interval_by_horizon,
        "naive_benchmarks_test": test_benchmarks,
        "data_sources": [
            {
                "indicator_code": f.get("indicator_code"),
                "source_name": f.get("source_name"),
                "source_url": f.get("source_url"),
            }
            for f in catalog.get("acquired_files", [])
        ],
    }

    if save_artifacts:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        joblib.dump(best_pipeline, BEST_MODEL_PATH)
        MODEL_METADATA_PATH.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "best_model_name": best_model_name,
        "validation_metrics": val_metrics,
        "test_metrics": test_metrics,
        "model_path": str(BEST_MODEL_PATH),
        "metadata_path": str(MODEL_METADATA_PATH),
        "evaluation": eval_summary,
    }


def run_training_from_disk() -> dict[str, Any]:
    train_df = pd.read_csv(DATA_PROCESSED_DIR / "train_dataset.csv")
    val_df = pd.read_csv(DATA_PROCESSED_DIR / "validation_dataset.csv")
    test_df = pd.read_csv(DATA_PROCESSED_DIR / "test_dataset.csv")
    split_meta = json.loads((METADATA_DIR / "split_metadata.json").read_text(encoding="utf-8"))
    return train_and_select_models(train_df, val_df, test_df, split_meta, save_artifacts=True)


if __name__ == "__main__":
    print(json.dumps(run_training_from_disk(), indent=2, ensure_ascii=False))
