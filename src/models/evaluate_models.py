"""
Phase 6 — Comprehensive Model Evaluation, Benchmarks, Permutation Importance & Reporting.

Metrics computed:
- MAE (UZS)
- RMSE (UZS)
- WAPE / Relative MAE (% of mean actual price — safe against zero/small prices)
- R²
- Training time & Prediction time (seconds)
- Naive reference benchmarks (previous-month & previous-year price — NOT treated as ML candidates)
- Breakdowns by product, region, horizon, and market_type
- Overfitting gap (val_mae / train_mae)
- Tree feature importance & Validation permutation importance for best model
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.inspection import permutation_importance
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error

from src.data_ingestion.data_catalog import PROJECT_ROOT
from src.features.build_features import CATEGORICAL_FEATURES, NUMERICAL_FEATURES

REPORTS_MODELS_DIR = PROJECT_ROOT / "reports" / "models"
MODELS_FIGURES_DIR = REPORTS_MODELS_DIR / "figures"


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)
    mae = float(mean_absolute_error(y_t, y_p))
    rmse = float(root_mean_squared_error(y_t, y_p))
    r2 = float(r2_score(y_t, y_p)) if len(y_t) >= 2 else float("nan")
    denom = float(np.sum(np.abs(y_t)))
    wape_pct = float((np.sum(np.abs(y_t - y_p)) / denom) * 100.0) if denom > 0 else float("nan")
    return {
        "mae_uzs": round(mae, 2),
        "rmse_uzs": round(rmse, 2),
        "wape_pct": round(wape_pct, 2),
        "r2": round(r2, 4),
    }


def evaluate_naive_benchmarks(df: pd.DataFrame) -> list[dict[str, Any]]:
    rows = []
    if "naive_prev_month_pred" in df.columns:
        sub = df.dropna(subset=["target", "naive_prev_month_pred"])
        if not sub.empty:
            m = regression_metrics(sub["target"].values, sub["naive_prev_month_pred"].values)
            rows.append({"benchmark": "Reference: Previous-Month Price", "samples": int(len(sub)), **m})
    if "naive_prev_year_pred" in df.columns:
        sub = df.dropna(subset=["target", "naive_prev_year_pred"])
        if not sub.empty:
            m = regression_metrics(sub["target"].values, sub["naive_prev_year_pred"].values)
            rows.append({"benchmark": "Reference: Previous-Year Price", "samples": int(len(sub)), **m})
    return rows


def breakdown_metrics(df: pd.DataFrame, preds: np.ndarray, group_col: str) -> pd.DataFrame:
    tmp = df[[group_col, "target"]].copy()
    tmp["pred"] = preds
    rows = []
    for grp_val, g in tmp.groupby(group_col):
        m = regression_metrics(g["target"].values, g["pred"].values)
        rows.append({group_col: grp_val, "samples": int(len(g)), **m})
    return pd.DataFrame(rows).sort_values("mae_uzs", ascending=True).reset_index(drop=True)


def compute_validation_permutation_importance(
    best_pipeline: Any,
    val_df: pd.DataFrame,
    feature_cols: list[str],
    random_seed: int = 42,
    max_rows: int = 4000,
) -> pd.DataFrame:
    if len(val_df) > max_rows:
        sample_df = val_df.sample(n=max_rows, random_state=random_seed)
    else:
        sample_df = val_df
    X_val = sample_df[feature_cols]
    y_val = sample_df["target"].values
    perm = permutation_importance(
        best_pipeline,
        X_val,
        y_val,
        scoring="neg_mean_absolute_error",
        n_repeats=5,
        random_state=random_seed,
        n_jobs=1,  # Safe for CUDA GPU models and avoids Windows process-spawning overhead
    )
    imp_df = pd.DataFrame(
        {
            "feature": feature_cols,
            "perm_importance_mae_uzs": np.round(perm.importances_mean, 2),
            "perm_importance_std": np.round(perm.importances_std, 2),
        }
    ).sort_values("perm_importance_mae_uzs", ascending=False).reset_index(drop=True)
    return imp_df


def generate_evaluation_reports(
    comparison_df: pd.DataFrame,
    best_model_name: str,
    best_pipeline: Any,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    val_preds: np.ndarray,
    test_preds: np.ndarray,
    val_benchmarks: list[dict[str, Any]],
    test_benchmarks: list[dict[str, Any]],
    split_meta: dict[str, Any],
) -> dict[str, Any]:
    REPORTS_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    MODELS_FIGURES_DIR.mkdir(parents=True, exist_ok=True)

    feature_cols = [c for c in (NUMERICAL_FEATURES + CATEGORICAL_FEATURES) if c in val_df.columns]

    comparison_df.to_csv(REPORTS_MODELS_DIR / "model_comparison.csv", index=False)

    # Breakdowns on Test set (and Validation if needed)
    by_product = breakdown_metrics(test_df, test_preds, "product")
    by_region = breakdown_metrics(test_df, test_preds, "region")
    by_horizon = breakdown_metrics(test_df, test_preds, "horizon")
    by_market = breakdown_metrics(test_df, test_preds, "market_type")

    by_product.to_csv(REPORTS_MODELS_DIR / "evaluation_by_product.csv", index=False)
    by_region.to_csv(REPORTS_MODELS_DIR / "evaluation_by_region.csv", index=False)
    by_horizon.to_csv(REPORTS_MODELS_DIR / "evaluation_by_horizon.csv", index=False)
    by_market.to_csv(REPORTS_MODELS_DIR / "evaluation_by_market_type.csv", index=False)

    # Permutation importance on Validation data ONLY (zero test leakage)
    perm_df = compute_validation_permutation_importance(best_pipeline, val_df, feature_cols)
    perm_df.to_csv(REPORTS_MODELS_DIR / "feature_importance.csv", index=False)

    # Plot 1: Validation MAE Comparison across ML models
    fig, ax = plt.subplots(figsize=(9, 4.5))
    plot_cmp = comparison_df.sort_values("val_mae_uzs", ascending=True)
    colors = ["#059669" if m == best_model_name else "#64748b" for m in plot_cmp["model_name"]]
    ax.barh(plot_cmp["model_name"], plot_cmp["val_mae_uzs"], color=colors)
    ax.set_title("Model Comparison — Validation MAE (UZS, Lower is Better)")
    ax.set_xlabel("Validation MAE (UZS)")
    fig.tight_layout()
    fig.savefig(MODELS_FIGURES_DIR / "01_model_comparison_val_mae.png", dpi=140)
    plt.close(fig)

    # Plot 2: Actual vs Predicted (Test Set)
    fig, ax = plt.subplots(figsize=(6.5, 6))
    y_test = test_df["target"].values
    ax.scatter(y_test, test_preds, alpha=0.65, color="#059669", edgecolors="white", linewidth=0.4)
    lo = float(min(y_test.min(), test_preds.min()))
    hi = float(max(y_test.max(), test_preds.max()))
    ax.plot([lo, hi], [lo, hi], linestyle="--", color="#e11d48", linewidth=1.5, label="Ideal y = x")
    ax.set_title(f"{best_model_name} — Test Actual vs. Predicted Price (UZS)")
    ax.set_xlabel("Actual Official Price (UZS)")
    ax.set_ylabel("Predicted Price (UZS)")
    ax.legend()
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(MODELS_FIGURES_DIR / "02_test_actual_vs_predicted.png", dpi=140)
    plt.close(fig)

    # Plot 3: Error distribution (Test Residuals)
    residuals = test_preds - y_test
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.hist(residuals, bins=25, color="#4f46e5", alpha=0.85, edgecolor="white")
    ax.axvline(0, color="#e11d48", linestyle="--")
    ax.set_title(f"{best_model_name} — Test Error Distribution (Predicted - Actual UZS)")
    ax.set_xlabel("Prediction Error (UZS)")
    ax.set_ylabel("Frequency")
    fig.tight_layout()
    fig.savefig(MODELS_FIGURES_DIR / "03_test_error_distribution.png", dpi=140)
    plt.close(fig)

    # Plot 4: Top 12 Permutation Importances (Validation)
    top_imp = perm_df.head(12).iloc[::-1]
    fig, ax = plt.subplots(figsize=(9, 4.5))
    ax.barh(top_imp["feature"], top_imp["perm_importance_mae_uzs"], color="#0d9488")
    ax.set_title(f"{best_model_name} — Top Validation Permutation Importances (MAE Impact, UZS)")
    ax.set_xlabel("Increase in Validation MAE when Permuted (UZS)")
    fig.tight_layout()
    fig.savefig(MODELS_FIGURES_DIR / "04_permutation_importance.png", dpi=140)
    plt.close(fig)

    test_metrics = regression_metrics(y_test, test_preds)
    val_metrics = regression_metrics(val_df["target"].values, val_preds)

    # Final Markdown Report
    md = [
        "# Uzbekistan Official Food Price Forecasting — Final Model Report",
        "",
        "## 1. Chronological Split Summary",
        f"- Split strategy: `{split_meta.get('split_strategy')}`",
        f"- Train: **{split_meta.get('train_samples')}** samples ({split_meta.get('train_target_range')})",
        f"- Validation: **{split_meta.get('validation_samples')}** samples ({split_meta.get('validation_target_range')})",
        f"- Test: **{split_meta.get('test_samples')}** samples ({split_meta.get('test_target_range')})",
        "",
        "## 2. Selected Best Model (Chosen Strictly by Validation MAE)",
        f"- Best Model: **{best_model_name}**",
        f"- Validation MAE: **{val_metrics['mae_uzs']} UZS** | RMSE: **{val_metrics['rmse_uzs']} UZS** | WAPE: **{val_metrics['wape_pct']}%** | R²: **{val_metrics['r2']}**",
        f"- Held-Out Test MAE: **{test_metrics['mae_uzs']} UZS** | RMSE: **{test_metrics['rmse_uzs']} UZS** | WAPE: **{test_metrics['wape_pct']}%** | R²: **{test_metrics['r2']}**",
        "",
        "## 3. Naive Reference Benchmarks (Validation & Test)",
    ]
    for b in val_benchmarks:
        md.append(f"- [Val] {b['benchmark']}: MAE **{b['mae_uzs']} UZS**, WAPE **{b['wape_pct']}%**")
    for b in test_benchmarks:
        md.append(f"- [Test] {b['benchmark']}: MAE **{b['mae_uzs']} UZS**, WAPE **{b['wape_pct']}%**")

    md += [
        "",
        "## 4. Model Comparison Table (See `model_comparison.csv`)",
        comparison_df[["model_name", "train_mae_uzs", "val_mae_uzs", "val_rmse_uzs", "val_wape_pct", "val_r2", "overfit_ratio"]].to_markdown(index=False)
        if hasattr(comparison_df, "to_markdown")
        else comparison_df.to_string(index=False),
        "",
        "## 5. Top Validation Permutation Importances",
        "*(Note: Permutation importance measures predictive utility in this dataset, NOT economic causality.)*",
    ]
    for _, r in perm_df.head(10).iterrows():
        md.append(f"- `{r['feature']}`: +{r['perm_importance_mae_uzs']} UZS (±{r['perm_importance_std']})")

    md += [
        "",
        "## 6. Known Limitations",
        "- Prototype forecasting model trained on official monthly average prices — not a real-time daily checkout predictor.",
        "- Unexpected macroeconomic shocks, export bans, or sudden weather disasters outside historical patterns cannot be reliably predicted.",
        "- Products or regions with sparse official history have wider uncertainty bands.",
        "",
    ]
    report_path = REPORTS_MODELS_DIR / "final_report.md"
    report_path.write_text("\n".join(md), encoding="utf-8")

    return {
        "final_report_path": str(report_path),
        "val_metrics": val_metrics,
        "test_metrics": test_metrics,
        "top_features": perm_df.head(10).to_dict(orient="records"),
    }
