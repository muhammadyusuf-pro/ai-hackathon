"""
Source catalog & provenance registry for official Uzbekistan statistical datasets.
Maintains `data/metadata/source_catalog.json` so every observation is traceable
to its exact indicator code, URL, download timestamp, file SHA-256, and update date.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_RAW_DIR = PROJECT_ROOT / "data" / "raw" / "stat_uz"
DATA_INTERIM_DIR = PROJECT_ROOT / "data" / "interim"
DATA_PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
METADATA_DIR = PROJECT_ROOT / "data" / "metadata"
SOURCE_CATALOG_PATH = METADATA_DIR / "source_catalog.json"

# Official verified SIAT indicator definitions (National Statistics Committee of Uzbekistan)
OFFICIAL_SIAT_INDICATORS: list[dict[str, Any]] = [
    {
        "indicator_code": "1.11.03.0001",
        "name_en": "Dynamics of average prices for individual goods in markets and stores",
        "name_uz": "Bozorlar va do'konlardagi ayrim tovarlarning o'rtacha narxlari dinamikasi",
        "name_ru": "Динамика средних цен на отдельные товары на рынках и в магазинах",
        "category": "official_prices",
        "market_type": "markets_and_stores",
        "frequency": "monthly",
        "portal_url": "https://siat.stat.uz/",
        "source_page": "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2",
        "preferred_formats": ["json", "csv", "xlsx"],
        "notes": "National average prices across both dehkan markets and retail stores.",
    },
    {
        "indicator_code": "1.11.03.0002",
        "name_en": "Dynamics of average prices for individual goods in markets",
        "name_uz": "Bozorlardagi ayrim tovarlarning o'rtacha narxlari dinamikasi",
        "name_ru": "Динамика средних цен на отдельные товары на рынках",
        "category": "official_prices",
        "market_type": "markets",
        "frequency": "monthly",
        "portal_url": "https://siat.stat.uz/",
        "source_page": "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2",
        "preferred_formats": ["json", "csv", "xlsx"],
        "notes": "Monthly average prices in dehkan markets.",
    },
    {
        "indicator_code": "1.11.03.0003",
        "name_en": "Dynamics of average prices for individual goods in stores",
        "name_uz": "Do'konlardagi ayrim tovarlarning o'rtacha narxlari dinamikasi",
        "name_ru": "Динамика средних цен на отдельные товары в магазинах",
        "category": "official_prices",
        "market_type": "stores",
        "frequency": "monthly",
        "portal_url": "https://siat.stat.uz/",
        "source_page": "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2",
        "preferred_formats": ["json", "csv", "xlsx"],
        "notes": "Monthly average prices in retail stores.",
    },
    {
        "indicator_code": "1.11.01.0002",
        "name_en": "Dynamics of Consumer Price Index by COICOP-2018 (month-over-month)",
        "name_uz": "COICOP-2018 bo'yicha iste'mol narxlari indeksining dinamikasi (o'tgan oyga nisbatan)",
        "name_ru": "Динамика индекса потребительских цен по КИПЦ-2018 (к предыдущему месяцу)",
        "category": "official_cpi",
        "market_type": "unknown",
        "frequency": "monthly",
        "portal_url": "https://siat.stat.uz/",
        "source_page": "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2",
        "preferred_formats": ["json", "csv", "xlsx"],
        "notes": "Official monthly CPI including Food & Non-Alcoholic Beverages (COICOP 01).",
    },
]


@dataclass
class CatalogEntry:
    indicator_code: str
    source_name: str
    category: str
    market_type: str
    frequency: str
    source_url: str
    local_raw_path: str
    file_format: str
    sha256: str
    downloaded_at_utc: str
    acquisition_method: str  # "automated_api" | "manual_drop_in"
    dataset_updated_at: Optional[str] = None
    geographical_coverage: Optional[str] = None
    historical_start: Optional[str] = None
    historical_end: Optional[str] = None
    row_count: Optional[int] = None
    notes: str = ""


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_data_dirs() -> None:
    for d in (DATA_RAW_DIR, DATA_INTERIM_DIR, DATA_PROCESSED_DIR, METADATA_DIR):
        d.mkdir(parents=True, exist_ok=True)


def load_catalog() -> dict[str, Any]:
    ensure_data_dirs()
    if not SOURCE_CATALOG_PATH.exists():
        return {
            "schema_version": "1.0.0",
            "primary_portal": "https://siat.stat.uz/",
            "secondary_portal": "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2",
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "known_indicators": OFFICIAL_SIAT_INDICATORS,
            "acquired_files": [],
        }
    return json.loads(SOURCE_CATALOG_PATH.read_text(encoding="utf-8"))


def save_catalog(catalog: dict[str, Any]) -> Path:
    ensure_data_dirs()
    catalog["updated_at_utc"] = datetime.now(timezone.utc).isoformat()
    SOURCE_CATALOG_PATH.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
    return SOURCE_CATALOG_PATH


def register_acquired_file(entry: CatalogEntry) -> Path:
    catalog = load_catalog()
    files: list[dict[str, Any]] = catalog.get("acquired_files", [])
    # Replace existing entry for same local_raw_path
    files = [f for f in files if f.get("local_raw_path") != entry.local_raw_path]
    files.append(asdict(entry))
    catalog["acquired_files"] = files
    return save_catalog(catalog)
