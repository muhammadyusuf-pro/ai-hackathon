"""
Official client for National Statistics Committee of Uzbekistan (siat.stat.uz & stat.uz).

Design principles:
- NEVER invent API URLs or fabricate official data.
- Discovers real SIAT report IDs by querying the official SIAT portal HTML/API search
  or accepting verified SDMX export URLs (`https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_{id}.{fmt}`).
- If automated download fails (offline, firewall, or SIAT frontend changes), raises a clear
  diagnostic error and provides explicit manual download instructions for `data/raw/stat_uz/`.
"""
from __future__ import annotations

import html as html_lib
import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import requests

from src.data_ingestion.data_catalog import (
    DATA_RAW_DIR,
    METADATA_DIR,
    CatalogEntry,
    OFFICIAL_SIAT_INDICATORS,
    compute_sha256,
    ensure_data_dirs,
    load_catalog,
    register_acquired_file,
)
from src.data_ingestion.parse_data import extract_siat_json_metadata

logger = logging.getLogger(__name__)

SIAT_BASE_URL = "https://siat.stat.uz"
SIAT_API_BASE = "https://api.siat.stat.uz"
STAT_UZ_PRICES_URL = "https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2"
STAT_UZ_PRICES_URL_EN = "https://stat.uz/en/official-statistics/prices-and-indexes"

FORMAT_PRIORITY = ("json", "csv", "xlsx", "xls")

REGION_DETECTION_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Republic of Karakalpakstan", ("qoraqalpog", "karakalpak", "қорақалпоғ", "каракалпак")),
    ("Andijan", ("andijon", "andijan", "андижон", "андижан")),
    ("Bukhara", ("buxoro", "bukhara", "бухоро", "бухар")),
    ("Jizzakh", ("jizzax", "jizzakh", "жиззах", "джизак")),
    ("Kashkadarya", ("qashqadaryo", "kashkadarya", "қашқадарё", "кашкадар")),
    ("Navoi", ("navoiy", "navoi", "навоий", "навои")),
    ("Namangan", ("namangan", "наманган")),
    ("Samarkand", ("samarqand", "samarkand", "самарқанд", "самарканд")),
    ("Surkhandarya", ("surxondaryo", "surkhandarya", "сурхондарё", "сурхандар")),
    ("Syrdarya", ("sirdaryo", "syrdarya", "сирдарё", "сырдар")),
    ("Tashkent Region", ("toshkent vil", "tashkent region", "тошкент вил", "ташкентская обл", "ташкентской обл")),
    ("Fergana", ("farg'ona", "fargona", "fergana", "фарғона", "ферган")),
    ("Khorezm", ("xorazm", "khorezm", "хоразм", "хорезм")),
    ("Tashkent City", ("toshkent sh", "tashkent city", "тошкент ш", "г. ташкент", "город ташкент")),
)


def _normalize_text(text: str) -> str:
    s = html_lib.unescape(text or "")
    s = s.replace("ʻ", "'").replace("’", "'").replace("‘", "'").replace("`", "'")
    return re.sub(r"\s+", " ", s).strip()


def _strip_html_tags(snippet: str) -> str:
    no_script = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", snippet, flags=re.IGNORECASE | re.DOTALL)
    no_tags = re.sub(r"<[^>]+>", " ", no_script)
    return _normalize_text(no_tags)


def infer_region_from_text(text: str) -> str:
    low = _normalize_text(text).lower()
    for canon, tokens in REGION_DETECTION_RULES:
        if any(tok in low for tok in tokens):
            return canon
    return "Republic of Uzbekistan"


def classify_dataset_text(text: str, url: str = "") -> dict[str, str]:
    """
    Classifies an official stat.uz / SIAT dataset from its official title/context/metadata.
    Returns {category, market_type, geographical_coverage, indicator_code}.
    """
    norm = _normalize_text(text)
    low = norm.lower()
    url_low = (url or "").lower()
    combined = f"{low} {url_low}"

    code_match = re.search(r"(\d+\.\d+\.\d+\.\d+)", norm)
    if code_match:
        indicator_code = code_match.group(1)
    else:
        sdmx_match = re.search(r"(sdmx_data_\d+)", url_low)
        if sdmx_match:
            indicator_code = sdmx_match.group(1)
        else:
            stem = Path(url_low.split("?")[0]).stem
            indicator_code = re.sub(r"[^0-9A-Za-z._-]+", "_", stem)[:48] or "stat_uz_dataset"

    region = infer_region_from_text(norm)

    has_market = any(k in low for k in ("bozor", "market", "рынк", "рынок", "бозор"))
    has_store = any(k in low for k in ("do'kon", "dokon", "store", "магазин", "дўкон", "дукон"))
    if has_market and has_store:
        market_type = "markets_and_stores"
    elif has_store:
        market_type = "stores"
    elif has_market:
        market_type = "markets"
    else:
        market_type = "unknown"

    # Explicit non-food exclusions
    non_food_tokens = (
        "uy-joy", "kvartira", "ko'chmas mulk", "avtomobil", "qurilish", "yuk tashish",
        "ishlab chiqaruvchi", "sanoat mahsulot", "qishloq xo'jaligi ishlab",
        "housing", "real estate", "apartment", "construction", "producer price", "freight",
        "недвижимост", "квартир", "строител", "производител", "грузоперевоз",
    )
    is_non_food = any(k in low for k in non_food_tokens)

    # 1. Average prices (1.11.03.* or explicit average-price keywords)
    is_avg_price = (
        indicator_code.startswith("1.11.03.")
        or any(
            k in low
            for k in (
                "o'rtacha narx",
                "ortacha narx",
                "ўртача нарх",
                "средних цен",
                "средние цены",
                "средняя цена",
                "average price",
                "ayrim tovarlarning",
                "отдельные товары",
                "individual goods",
            )
        )
    )
    is_index = any(k in low for k in ("indeks", "index", "индекс", "coicop", "кипц"))

    # 2. Monthly Consumer Price Index (1.11.01.* or CPI keywords)
    is_cpi = (
        indicator_code.startswith("1.11.01.")
        or (
            any(
                k in low
                for k in (
                    "iste'mol narxlari indeksi",
                    "istemol narxlari indeksi",
                    "истеъмол нархлари индекси",
                    "индекс потребительских цен",
                    "consumer price index",
                    "coicop",
                )
            )
        )
    )

    if indicator_code.startswith("1.11.03."):
        category = "official_prices"
    elif is_avg_price and not is_non_food:
        category = "official_prices"
    elif is_cpi and not is_non_food:
        category = "official_cpi"
    else:
        category = "other"

    return {
        "category": category,
        "market_type": market_type,
        "geographical_coverage": region,
        "indicator_code": indicator_code,
    }


class StatUzDownloadError(RuntimeError):
    """Raised when an official SIAT/stat.uz resource cannot be downloaded automatically."""


class StatUzClient:
    """HTTP client for discovering and downloading official stat.uz / SIAT datasets."""

    def __init__(self, timeout: int = 30) -> None:
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": "MizanAI-Research-Pipeline/1.0 (+https://stat.uz)",
                "Accept": "application/json, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/html",
            }
        )

    def discover_sdmx_links_from_page(self, page_url: str) -> list[dict[str, Any]]:
        """
        Inspects an official stat.uz or siat.stat.uz page for direct SDMX/CSV/JSON/XLSX download links,
        captures surrounding official titles/context, and groups multi-format links belonging to the
        same dataset (selecting best format: json > csv > xlsx > xls). Never invents URLs.
        """
        try:
            resp = self.session.get(page_url, timeout=self.timeout)
            resp.raise_for_status()
        except requests.RequestException as exc:
            raise StatUzDownloadError(f"Failed to fetch official page {page_url}: {exc}") from exc

        html = resp.text
        pattern = re.compile(
            r"https?://(?:api\.)?(?:siat\.)?stat\.uz/[^\s\"'<>]+\.(?:json|csv|xlsx|xls|xml)",
            flags=re.IGNORECASE,
        )

        groups: dict[str, dict[str, Any]] = {}
        raw_count = 0
        last_other_base_end = 0
        prev_base_url: Optional[str] = None
        for m in pattern.finditer(html):
            url = m.group(0)
            raw_count += 1
            ext = url.rsplit(".", 1)[-1].lower()
            base_url = url.rsplit(".", 1)[0]

            if prev_base_url is not None and base_url != prev_base_url:
                # Advance boundary past the previous dataset's download link so its title cannot bleed in
                close_a = html.find("</a>", last_other_base_end, m.start())
                if close_a != -1:
                    last_other_base_end = close_a + 4

            if base_url not in groups:
                start_pos = max(last_other_base_end, m.start() - 900)
                raw_before = html[start_pos : m.start()]
                boundary_matches = list(
                    re.finditer(r"</(?:tr|li|article|section)>|<tr\b|<li\b", raw_before, flags=re.IGNORECASE)
                )
                if boundary_matches:
                    raw_before = raw_before[boundary_matches[-1].end() :]
                before_text = _strip_html_tags(raw_before)
                after_text = _strip_html_tags(html[m.end() : min(len(html), m.end() + 180)])
                context_snippet = before_text[-260:].strip()
                if after_text and len(context_snippet) < 25:
                    context_snippet = f"{context_snippet} {after_text[:120]}".strip()

                cls = classify_dataset_text(context_snippet, url)
                groups[base_url] = {
                    "base_url": base_url,
                    "title": context_snippet[-180:] if context_snippet else Path(base_url).name,
                    "context": context_snippet,
                    "urls_by_format": {},
                    "preferred_url": None,
                    "preferred_format": None,
                    "category": cls["category"],
                    "market_type": cls["market_type"],
                    "geographical_coverage": cls["geographical_coverage"],
                    "indicator_code": cls["indicator_code"],
                    "source_page": page_url,
                }
            groups[base_url]["urls_by_format"][ext] = url
            prev_base_url = base_url
            last_other_base_end = m.end()

        results: list[dict[str, Any]] = []
        for grp in groups.values():
            for fmt in FORMAT_PRIORITY:
                if fmt in grp["urls_by_format"]:
                    grp["preferred_url"] = grp["urls_by_format"][fmt]
                    grp["preferred_format"] = fmt
                    break
            if grp["preferred_url"]:
                results.append(grp)

        # Save complete discovery log for full provenance & auditability
        ensure_data_dirs()
        disc_path = METADATA_DIR / "discovered_stat_uz_links.json"
        disc_path.write_text(
            json.dumps(
                {
                    "page_url": page_url,
                    "discovered_at_utc": datetime.now(timezone.utc).isoformat(),
                    "raw_link_count": raw_count,
                    "unique_dataset_count": len(results),
                    "datasets": results,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        logger.info(
            "Discovered %d raw links (%d unique datasets) on %s -> saved %s",
            raw_count,
            len(results),
            page_url,
            disc_path,
        )
        return results

    def peek_json_metadata(self, url: str) -> dict[str, Any]:
        """Downloads a JSON URL in memory and extracts its SIAT `metadata` block if present."""
        try:
            resp = self.session.get(url, timeout=self.timeout)
            resp.raise_for_status()
            payload = resp.json()
        except Exception:
            return {}
        meta_obj: Any = None
        if isinstance(payload, list) and payload and isinstance(payload[0], dict):
            meta_obj = payload[0].get("metadata")
        elif isinstance(payload, dict):
            meta_obj = payload.get("metadata")
        if isinstance(meta_obj, list) and meta_obj and isinstance(meta_obj[0], dict):
            return meta_obj[0]
        if isinstance(meta_obj, dict):
            return meta_obj
        return {}

    def search_siat_indicator(self, query: str) -> list[dict[str, Any]]:
        """
        Queries SIAT public catalog/search endpoints to resolve indicator codes to official URLs.
        """
        candidate_endpoints = [
            f"{SIAT_API_BASE}/api/v1/reports/",
            f"{SIAT_BASE_URL}/api/v1/reports/",
        ]
        last_err: Optional[Exception] = None
        for url in candidate_endpoints:
            try:
                resp = self.session.get(url, params={"search": query}, timeout=self.timeout)
                if resp.status_code == 200:
                    payload = resp.json()
                    if isinstance(payload, dict) and "results" in payload:
                        return payload["results"]
                    if isinstance(payload, list):
                        return payload
            except Exception as exc:
                last_err = exc
                continue
        raise StatUzDownloadError(
            f"Could not query SIAT catalog for '{query}'. "
            f"Last error: {last_err}. Use stat.uz page discovery or manual fallback from https://siat.stat.uz/."
        )

    def download_direct_url(
        self,
        url: str,
        indicator_code: str,
        source_name: str,
        category: str = "official_prices",
        market_type: str = "unknown",
        geographical_coverage: Optional[str] = None,
        dataset_updated_at: Optional[str] = None,
    ) -> Path:
        """
        Downloads an official file from a verified URL, preserves the original raw bytes
        under `data/raw/stat_uz/`, enriches metadata from SIAT JSON headers when present,
        and registers provenance in `data/metadata/source_catalog.json`.
        """
        ensure_data_dirs()
        try:
            resp = self.session.get(url, timeout=self.timeout)
            resp.raise_for_status()
        except requests.RequestException as exc:
            raise StatUzDownloadError(f"Download failed for {indicator_code} ({url}): {exc}") from exc

        ext = "json"
        lower_url = url.lower().split("?")[0]
        for cand in ("json", "csv", "xlsx", "xls", "xml"):
            if lower_url.endswith(f".{cand}"):
                ext = cand
                break

        safe_code = re.sub(r"[^0-9A-Za-z._-]+", "_", indicator_code)
        sdmx_match = re.search(r"(sdmx_data_\d+)", lower_url)
        suffix_id = f"_{sdmx_match.group(1)}" if sdmx_match and sdmx_match.group(1) not in safe_code else ""
        dest = DATA_RAW_DIR / f"siat_{safe_code}{suffix_id}.{ext}"
        dest.write_bytes(resp.content)

        # Enrich from official SIAT JSON metadata block when available
        final_code = indicator_code
        final_name = source_name
        final_category = category
        final_market_type = market_type
        final_region = geographical_coverage or "Republic of Uzbekistan"
        final_updated = dataset_updated_at

        if ext == "json":
            meta = extract_siat_json_metadata(dest)
            if meta:
                meta_title = " | ".join(
                    str(meta.get(k)).strip()
                    for k in ("name_en", "name_uz", "name_ru")
                    if meta.get(k)
                )
                if meta_title:
                    final_name = str(meta.get("name_en") or meta.get("name_uz") or meta.get("name_ru"))
                    meta_cls = classify_dataset_text(f"{meta.get('code', '')} {meta_title}", url)
                    if meta_cls["indicator_code"] and re.match(r"\d+\.\d+\.\d+\.\d+", meta_cls["indicator_code"]):
                        final_code = meta_cls["indicator_code"]
                    if meta_cls["category"] != "other":
                        final_category = meta_cls["category"]
                    if final_market_type == "unknown" and meta_cls["market_type"] != "unknown":
                        final_market_type = meta_cls["market_type"]
                    if final_region == "Republic of Uzbekistan" and meta_cls["geographical_coverage"] != "Republic of Uzbekistan":
                        final_region = meta_cls["geographical_coverage"]
                final_updated = final_updated or meta.get("updated_at") or meta.get("date_updated")

        entry = CatalogEntry(
            indicator_code=final_code,
            source_name=final_name,
            category=final_category,
            market_type=final_market_type,
            frequency="monthly",
            source_url=url,
            local_raw_path=str(dest.relative_to(DATA_RAW_DIR.parents[2])),
            file_format=ext,
            sha256=compute_sha256(dest),
            downloaded_at_utc=datetime.now(timezone.utc).isoformat(),
            acquisition_method="automated_api",
            dataset_updated_at=final_updated,
            geographical_coverage=final_region,
        )
        register_acquired_file(entry)
        logger.info("Downloaded %s (%s, %s) -> %s", final_code, final_category, final_region, dest.name)
        return dest

    def scan_manual_downloads(self) -> list[Path]:
        """
        Manual fallback: discovers official CSV/JSON/XLSX files placed manually by the user
        into `data/raw/stat_uz/` (downloaded from https://siat.stat.uz/) and registers them
        in `data/metadata/source_catalog.json`. Skips CBU macro files and already-registered
        automated downloads.
        """
        ensure_data_dirs()
        known_by_code = {item["indicator_code"]: item for item in OFFICIAL_SIAT_INDICATORS}
        catalog = load_catalog()
        existing_auto = {
            (str(Path(item["local_raw_path"])), item.get("sha256"))
            for item in catalog.get("acquired_files", [])
            if item.get("acquisition_method") == "automated_api"
        }
        discovered: list[Path] = []

        for path in sorted(DATA_RAW_DIR.glob("*")):
            if not path.is_file():
                continue
            fname_low = path.name.lower()
            if fname_low.startswith("cbu_"):
                continue
            ext = path.suffix.lower().lstrip(".")
            if ext not in ("csv", "json", "xlsx", "xls"):
                continue

            rel_path = str(path.relative_to(DATA_RAW_DIR.parents[2]))
            file_hash = compute_sha256(path)
            if (rel_path, file_hash) in existing_auto:
                # Preserve existing automated download metadata
                continue

            # Infer indicator code from filename if present (e.g., 1.11.03.0001)
            code_match = re.search(r"(\d+\.\d+\.\d+\.\d+)", path.name)
            code = code_match.group(1) if code_match else path.stem
            meta = known_by_code.get(code, {})
            inferred_region = infer_region_from_text(path.name)

            if meta:
                category = meta["category"]
                market_type = meta["market_type"]
                source_name = meta["name_en"]
            elif any(k in fname_low for k in ("cpi", "ini", "ipc", "index", "indeks")):
                category = "official_cpi"
                market_type = "unknown"
                source_name = f"Official SIAT CPI ({path.name})"
            else:
                category = "official_prices"
                if "store" in fname_low or "dokon" in fname_low or "magazin" in fname_low:
                    market_type = "stores"
                elif "market" in fname_low or "bozor" in fname_low or "rynok" in fname_low:
                    market_type = "markets"
                else:
                    market_type = "markets_and_stores"
                source_name = f"Official SIAT dataset ({path.name})"

            entry = CatalogEntry(
                indicator_code=code,
                source_name=source_name,
                category=category,
                market_type=market_type,
                frequency="monthly",
                source_url="https://siat.stat.uz/ (manual official download)",
                local_raw_path=rel_path,
                file_format=ext,
                sha256=file_hash,
                downloaded_at_utc=datetime.now(timezone.utc).isoformat(),
                acquisition_method="manual_drop_in",
                geographical_coverage=inferred_region,
                notes="Verified local raw file placed under data/raw/stat_uz/.",
            )
            register_acquired_file(entry)
            discovered.append(path)

        return discovered


def print_manual_download_instructions() -> str:
    return (
        "MANUAL OFFICIAL DOWNLOAD INSTRUCTIONS (siat.stat.uz):\n"
        "1. Open https://siat.stat.uz/ (or https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2)\n"
        "2. Search and download CSV, JSON, or XLSX for:\n"
        "   - 1.11.03.0001 (Markets & stores average prices)\n"
        "   - 1.11.03.0002 (Markets average prices)\n"
        "   - 1.11.03.0003 (Stores average prices)\n"
        "   - Regional average-price series (e.g., Samarkand, Tashkent, Bukhara, Fergana, etc.)\n"
        "   - 1.11.01.0002 (Monthly CPI by COICOP-2018)\n"
        "3. Save the untouched official files into: data/raw/stat_uz/\n"
        "   (Keep the indicator code in the filename, e.g. siat_1.11.03.0001.json or siat_1.11.03.0002.csv)\n"
        "4. Re-run: python run_ml_pipeline.py\n"
    )
