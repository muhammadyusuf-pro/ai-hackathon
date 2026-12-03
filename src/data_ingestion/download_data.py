"""
CLI entrypoint for downloading official Uzbekistan statistical datasets
(SIAT prices & CPI + CBU USD/UZS exchange rates) with documented manual fallback.
"""
from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

from src.data_ingestion.data_catalog import (
    PROJECT_ROOT,
    ensure_data_dirs,
    load_catalog,
    save_catalog,
)
from src.data_ingestion.stat_uz_client import (
    STAT_UZ_PRICES_URL,
    StatUzClient,
    StatUzDownloadError,
    classify_dataset_text,
    print_manual_download_instructions,
)
from src.data_ingestion.additional_indicators import fetch_cbu_monthly_usd_uzs

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def run_download(
    explicit_urls_file: Path | None = None,
    fetch_cbu: bool = True,
    cbu_start_year: int = 2020,
    force_refresh: bool = False,
) -> dict[str, Any]:
    ensure_data_dirs()
    client = StatUzClient()
    catalog = load_catalog()
    existing_urls = {
        item.get("source_url"): PROJECT_ROOT / item["local_raw_path"]
        for item in catalog.get("acquired_files", [])
        if item.get("source_url") and item.get("local_raw_path")
    }

    summary: dict[str, Any] = {
        "automated_downloads": [],
        "reused_cached_downloads": [],
        "manual_files_registered": [],
        "discovered_datasets_total": 0,
        "matched_datasets_count": 0,
        "errors": [],
        "cbu_fx_path": None,
    }

    # 1. If user supplied verified SIAT SDMX URLs in a JSON config file, download them directly
    if explicit_urls_file and explicit_urls_file.exists():
        url_specs = json.loads(explicit_urls_file.read_text(encoding="utf-8"))
        for spec in url_specs:
            try:
                p = client.download_direct_url(
                    url=spec["url"],
                    indicator_code=spec["indicator_code"],
                    source_name=spec.get("source_name", spec["indicator_code"]),
                    category=spec.get("category", "official_prices"),
                    market_type=spec.get("market_type", "unknown"),
                    geographical_coverage=spec.get("geographical_coverage"),
                    dataset_updated_at=spec.get("dataset_updated_at"),
                )
                summary["automated_downloads"].append(str(p))
            except StatUzDownloadError as exc:
                summary["errors"].append(str(exc))

    # 2. Primary automated discovery: official stat.uz Prices & Indexes portal
    try:
        discovered = client.discover_sdmx_links_from_page(STAT_UZ_PRICES_URL)
        summary["discovered_datasets_total"] = len(discovered)

        matched = [d for d in discovered if d.get("category") in ("official_prices", "official_cpi")]

        # If HTML context lacked keywords, inspect SIAT JSON metadata blocks directly
        if not matched and discovered:
            logger.info(
                "HTML context matched 0 datasets out of %d; inspecting official SIAT JSON metadata...",
                len(discovered),
            )
            for d in discovered:
                json_url = d.get("urls_by_format", {}).get("json")
                if not json_url:
                    continue
                meta = client.peek_json_metadata(json_url)
                if not meta:
                    continue
                meta_text = " ".join(
                    str(meta.get(k, ""))
                    for k in ("code", "name_en", "name_uz", "name_ru")
                    if meta.get(k)
                )
                cls = classify_dataset_text(meta_text, json_url)
                if cls["category"] in ("official_prices", "official_cpi"):
                    d.update(cls)
                    d["title"] = str(meta.get("name_en") or meta.get("name_uz") or meta.get("name_ru") or d["title"])
                    d["preferred_url"] = json_url
                    d["preferred_format"] = "json"
                    matched.append(d)

        summary["matched_datasets_count"] = len(matched)
        logger.info(
            "Matched %d official food-price / CPI datasets out of %d discovered on %s",
            len(matched),
            len(discovered),
            STAT_UZ_PRICES_URL,
        )

        for ds in matched:
            url = ds["preferred_url"]
            if not force_refresh and url in existing_urls and existing_urls[url].exists():
                summary["reused_cached_downloads"].append(str(existing_urls[url]))
                continue
            try:
                p = client.download_direct_url(
                    url=url,
                    indicator_code=ds["indicator_code"],
                    source_name=ds["title"],
                    category=ds["category"],
                    market_type=ds["market_type"],
                    geographical_coverage=ds.get("geographical_coverage"),
                )
                summary["automated_downloads"].append(str(p))
            except StatUzDownloadError as exc:
                summary["errors"].append(str(exc))

    except StatUzDownloadError as exc:
        summary["errors"].append(str(exc))

    # 3. Register any official raw files placed manually under data/raw/stat_uz/
    manual_files = client.scan_manual_downloads()
    summary["manual_files_registered"] = [str(p) for p in manual_files]

    # 4. Fetch official Central Bank of Uzbekistan USD/UZS monthly exchange rates (cached if up-to-date)
    if fetch_cbu:
        try:
            fx_path = fetch_cbu_monthly_usd_uzs(start_year=cbu_start_year, force_refresh=force_refresh)
            summary["cbu_fx_path"] = str(fx_path)
        except Exception as exc:
            summary["errors"].append(f"CBU USD/UZS fetch failed: {exc}")

    # Ensure source_catalog.json always exists
    save_catalog(load_catalog())

    has_siat = bool(
        summary["automated_downloads"]
        or summary["reused_cached_downloads"]
        or summary["manual_files_registered"]
    )
    if not has_siat:
        logger.warning("No official SIAT files acquired yet.\n%s", print_manual_download_instructions())

    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Download official SIAT / stat.uz & CBU datasets.")
    parser.add_argument("--urls-file", type=Path, default=None, help="Optional JSON list of verified SIAT URLs.")
    parser.add_argument("--no-cbu", action="store_true", help="Skip Central Bank of Uzbekistan FX download.")
    parser.add_argument("--cbu-start-year", type=int, default=2020)
    args = parser.parse_args()
    res = run_download(explicit_urls_file=args.urls_file, fetch_cbu=not args.no_cbu, cbu_start_year=args.cbu_start_year)
    print(json.dumps(res, indent=2, ensure_ascii=False))
