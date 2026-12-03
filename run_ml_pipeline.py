"""
End-to-End Orchestrator for the Uzbekistan Official Food Price Forecasting Pipeline.

Executes Phases 1 -> 7 in strict methodological order:
  Phase 1 & 3: Download official SIAT & CBU datasets (or scan manual drop-ins in data/raw/stat_uz/)
  Phase 1.5  : Parse & normalize to data/processed/official_prices.csv + data_dictionary.md
  Phase 2    : Data quality audit & EDA plots/tables/report
  Phase 4    : Panel merging, leakage-free feature engineering & chronological splits
  Phase 5-7  : Train 9 classic ML models, tune chronologically, evaluate & serialize best model

NEVER fabricates official prices if raw SIAT files are missing.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from src.data_ingestion.download_data import run_download
from src.data_ingestion.normalize_data import run_normalization_pipeline
from src.data_ingestion.stat_uz_client import print_manual_download_instructions
from src.analysis.data_quality import run_data_quality_audit
from src.analysis.eda import run_eda
from src.preprocessing.build_dataset import run_build_dataset


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Uzbekistan Official Food Price Forecasting ML Pipeline.")
    parser.add_argument("--skip-download", action="store_true", help="Use existing official files in data/raw/stat_uz/.")
    parser.add_argument("--urls-file", type=Path, default=None, help="Optional JSON of verified SIAT download URLs.")
    parser.add_argument("--no-cbu", action="store_true", help="Skip Central Bank of Uzbekistan USD/UZS fetch.")
    args = parser.parse_args()

    print("=== [Phase 1 & 3] Official Data Acquisition (stat.uz / SIAT & CBU) ===")
    if not args.skip_download:
        dl = run_download(explicit_urls_file=args.urls_file, fetch_cbu=not args.no_cbu)
        print(json.dumps(dl, indent=2, ensure_ascii=False))
    else:
        from src.data_ingestion.stat_uz_client import StatUzClient

        found = StatUzClient().scan_manual_downloads()
        print(f"Registered {len(found)} local official raw files from data/raw/stat_uz/.")

    print("\n=== [Phase 1.5] Parsing & Normalization ===")
    norm = run_normalization_pipeline()
    print(json.dumps(norm, indent=2, ensure_ascii=False))
    if norm["valid_price_rows"] == 0:
        print("\nSTOPPED: No official SIAT price observations found.")
        print(print_manual_download_instructions())
        return 1

    print("\n=== [Phase 2] Data Quality Audit & EDA ===")
    dq = run_data_quality_audit()
    print(f"DQ Summary: valid={dq['valid_price_rows']}, missing={dq['missing_price_rows']}, flagged={dq['flagged_anomaly_count']}")
    eda = run_eda()
    print(f"EDA Report: {eda['eda_report']} ({len(eda['figures_generated'])} figures)")

    print("\n=== [Phase 4] Panel Merging, Leakage-Free Features & Chronological Splits ===")
    split_meta = run_build_dataset()
    print(json.dumps(split_meta, indent=2, ensure_ascii=False))

    print("\n=== [Phase 5-7] Training 9 Classic ML Models, Tuning, Evaluation & Serialization ===")
    from src.models.train_models import run_training_from_disk

    train_res = run_training_from_disk()
    print(json.dumps(
        {
            "best_model_name": train_res["best_model_name"],
            "validation_metrics": train_res["validation_metrics"],
            "test_metrics": train_res["test_metrics"],
            "model_path": train_res["model_path"],
            "final_report": train_res["evaluation"]["final_report_path"],
        },
        indent=2,
        ensure_ascii=False,
    ))
    print("\nPIPELINE COMPLETED SUCCESSFULLY! The Mizan AI website (/api/v1/forecast) will now serve live model forecasts.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
