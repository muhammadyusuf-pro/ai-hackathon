"""
Phase 3 — Additional Official Economic Indicators.

Official sources supported:
1. Central Bank of Uzbekistan (CBU) Official USD/UZS Exchange Rate API:
   https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/YYYY-MM-DD/
   - Frequency: Daily (aggregated to end-of-month / monthly reference)
   - Publication lag: 0 months (published daily in real time -> safely available at forecast_origin!)
2. Official SIAT Food CPI (`data/processed/official_cpi.csv`):
   - Publication lag: conservative 1-month lag (published ~early next month -> lagged by 1 month at forecast_origin).
3. Other macro indicators (fuel, electricity tariffs, PPI, import/export, agriculture, weather):
   - Documented explicitly in `ADDITIONAL_INDICATORS_REGISTRY` as unavailable unless official files
     are supplied under `data/raw/stat_uz/`. NEVER fabricated with random numbers.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import requests

from src.data_ingestion.data_catalog import (
    DATA_PROCESSED_DIR,
    DATA_RAW_DIR,
    CatalogEntry,
    compute_sha256,
    ensure_data_dirs,
    register_acquired_file,
)

logger = logging.getLogger(__name__)

CBU_USD_ENDPOINT = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/{date_str}/"

ADDITIONAL_INDICATORS_REGISTRY: list[dict[str, Any]] = [
    {
        "indicator": "usd_uzs_rate",
        "source": "Central Bank of Uzbekistan (cbu.uz)",
        "url_pattern": CBU_USD_ENDPOINT,
        "frequency": "monthly (sampled on 1st of month from official daily archive)",
        "unit": "UZS per 1 USD",
        "geographical_coverage": "National (Republic of Uzbekistan)",
        "publication_lag_months": 0,
        "availability_assumption": "Published daily by CBU; month-start rate is known at forecast_origin.",
    },
    {
        "indicator": "food_cpi_mom",
        "source": "National Statistics Committee of Uzbekistan (SIAT 1.11.01.0002)",
        "url_pattern": "https://siat.stat.uz/",
        "frequency": "monthly",
        "unit": "index (prev month = 100)",
        "geographical_coverage": "National / Regional where published",
        "publication_lag_months": 1,
        "availability_assumption": "Published early in the following month; lagged by 1 month to avoid leakage.",
    },
    {
        "indicator": "fuel_electricity_ppi_trade_agri_weather",
        "source": "National Statistics Committee / Uzhydromet",
        "url_pattern": "https://siat.stat.uz/",
        "frequency": "monthly / quarterly",
        "unit": "varies",
        "geographical_coverage": "National / Regional",
        "publication_lag_months": 1,
        "availability_assumption": (
            "Excluded by default unless official raw files are downloaded and validated. "
            "Never fabricated or randomly generated."
        ),
    },
]


def fetch_cbu_monthly_usd_uzs(
    start_year: int = 2020,
    end_date: date | None = None,
    force_refresh: bool = False,
) -> Path:
    """
    Fetches official monthly USD/UZS exchange rates from the Central Bank of Uzbekistan
    using the 1st of each month (`YYYY-MM-01`), ensuring zero look-ahead leakage.
    Reuses an existing up-to-date local official CSV unless `force_refresh=True`.
    """
    ensure_data_dirs()
    today = end_date or date.today()
    raw_path = DATA_RAW_DIR / "cbu_usd_uzs_monthly.csv"
    proc_path = DATA_PROCESSED_DIR / "official_cbu_usd_uzs.csv"
    expected_latest = f"{today.year:04d}-{today.month:02d}-01"

    if not force_refresh and proc_path.exists() and raw_path.exists():
        try:
            existing = pd.read_csv(proc_path)
            if not existing.empty and str(existing["date"].max()) >= expected_latest:
                logger.info("Reusing up-to-date official CBU USD/UZS dataset (%d rows, latest %s).", len(existing), existing["date"].max())
                return proc_path
        except Exception:
            pass

    rows: list[dict[str, Any]] = []
    session = requests.Session()
    session.headers.update({"User-Agent": "MizanAI-Research-Pipeline/1.0"})

    y, m = start_year, 1
    while (y, m) <= (today.year, today.month):
        d_str = f"{y:04d}-{m:02d}-01"
        url = CBU_USD_ENDPOINT.format(date_str=d_str)
        resp = session.get(url, timeout=15)
        resp.raise_for_status()
        payload = resp.json()
        if isinstance(payload, list) and payload:
            rec = payload[0]
            rows.append(
                {
                    "date": d_str,
                    "usd_uzs_rate": float(rec["Rate"]),
                    "cbu_rate_date": rec.get("Date", ""),
                    "source": "Central Bank of Uzbekistan (cbu.uz)",
                    "publication_lag_months": 0,
                }
            )
        m += 1
        if m > 12:
            m = 1
            y += 1

    df = pd.DataFrame(rows)
    df.to_csv(raw_path, index=False)
    df.to_csv(proc_path, index=False)

    register_acquired_file(
        CatalogEntry(
            indicator_code="CBU-USD-UZS",
            source_name="Central Bank of Uzbekistan Official USD/UZS Exchange Rate",
            category="macro_fx",
            market_type="unknown",
            frequency="monthly",
            source_url="https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/",
            local_raw_path=str(raw_path.relative_to(DATA_RAW_DIR.parents[2])),
            file_format="csv",
            sha256=compute_sha256(raw_path),
            downloaded_at_utc=datetime.now(timezone.utc).isoformat(),
            acquisition_method="automated_api",
            geographical_coverage="Republic of Uzbekistan",
            historical_start=df["date"].min() if not df.empty else None,
            historical_end=df["date"].max() if not df.empty else None,
            row_count=len(df),
            notes="Official CBU monthly USD/UZS sampled on the 1st of each month (0-month publication lag).",
        )
    )
    return proc_path


def load_available_macro_indicators() -> dict[str, pd.DataFrame]:
    """Loads verified official macro CSVs if present on disk; returns empty frames if unavailable."""
    out: dict[str, pd.DataFrame] = {}
    fx_path = DATA_PROCESSED_DIR / "official_cbu_usd_uzs.csv"
    if fx_path.exists():
        out["usd_uzs"] = pd.read_csv(fx_path)
    cpi_path = DATA_PROCESSED_DIR / "official_cpi.csv"
    if cpi_path.exists():
        df_cpi = pd.read_csv(cpi_path)
        if not df_cpi.empty:
            out["cpi"] = df_cpi
    return out
