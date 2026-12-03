"""
Parsers for official SIAT / stat.uz raw files (JSON, CSV, XLSX).

Handles:
- SIAT SDMX JSON format (list of dicts with `Klassifikator`, `Klassifikator_ru`, `Klassifikator_en`,
  and monthly columns such as `2022-M01`, `2022-01`, `01.2022`, `2022_01`)
- Wide-format CSV & XLSX tables from stat.uz / siat.stat.uz
- Long-format official CSV/JSON tables
- Decimal commas (`12 500,50`), non-breaking spaces, Uzbek/Russian/English date strings
- Never replaces missing observations with 0 (preserves NaN and marks observation_status)
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional

import numpy as np
import pandas as pd

UZ_MONTHS = {
    "yanvar": 1, "fevral": 2, "mart": 3, "aprel": 4, "may": 5, "iyun": 6,
    "iyul": 7, "avgust": 8, "sentabr": 9, "sentyabr": 9, "oktabr": 10, "oktyabr": 10,
    "noyabr": 11, "dekabr": 12,
    "январь": 1, "февраль": 2, "март": 3, "апрель": 4, "май": 5, "июнь": 6,
    "июль": 7, "август": 8, "сентябрь": 9, "октябрь": 10, "ноябрь": 11, "декабрь": 12,
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8,
    "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

MISSING_TOKENS = {"", "-", "—", "–", "...", "x", "n/a", "na", "null", "none", "nan", ".."}


def parse_numeric_value(val: Any) -> tuple[float, str]:
    """
    Parses official numeric strings with spaces & decimal commas.
    Returns (float_or_nan, observation_status).
    NEVER turns missing values into 0.0.
    """
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return np.nan, "missing"
    if isinstance(val, (int, float, np.number)):
        fval = float(val)
        return (fval, "observed") if np.isfinite(fval) else (np.nan, "missing")

    s = str(val).strip()
    if s.lower() in MISSING_TOKENS:
        return np.nan, "missing"

    # Remove non-breaking spaces, regular spaces, currency suffixes
    cleaned = s.replace("\xa0", "").replace(" ", "").replace("so'm", "").replace("UZS", "")
    # Handle European decimal comma (e.g. "12500,5" or "12.500,50")
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")

    try:
        fval = float(cleaned)
        return (fval, "observed") if np.isfinite(fval) else (np.nan, "invalid")
    except ValueError:
        return np.nan, "invalid"


def parse_month_label(col_or_val: Any) -> Optional[str]:
    """
    Converts inconsistent official period strings to canonical `YYYY-MM`.
    Examples supported:
    - `2023-M01`, `2023-01`, `2023_01`, `2023/01`, `2023-01-01`
    - `01.2023`, `01/2023`, `2023.01`
    - `Yanvar 2023`, `2023 yanvar`, `Январь 2023`, `Jan 2023`
    Returns None if not a valid monthly period.
    """
    if col_or_val is None:
        return None
    s = str(col_or_val).strip()
    if not s:
        return None

    # YYYY-M01 or YYYY-01 or YYYY_01 or YYYY/01 or YYYY.01 (optionally with day & timestamp)
    m = re.match(
        r"^(19\d{2}|20\d{2})[-_/. ]?[Mm]?(\d{1,2})(?:[-/.]\d{1,2})?(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$",
        s,
    )
    if m:
        y, mo = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12:
            return f"{y:04d}-{mo:02d}"

    # DD.MM.YYYY or MM/DD/YYYY (optionally with timestamp)
    m = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](19\d{2}|20\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$", s)
    if m:
        mo, y = int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12:
            return f"{y:04d}-{mo:02d}"

    m = re.match(r"^(\d{1,2})[./-](19\d{2}|20\d{2})$", s)
    if m:
        mo, y = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12:
            return f"{y:04d}-{mo:02d}"

    # Named month + year (Uzbek / Russian / English)
    low = s.lower()
    y_match = re.search(r"(19\d{2}|20\d{2})", low)
    if y_match:
        y = int(y_match.group(1))
        for tok, mo in UZ_MONTHS.items():
            if tok in low:
                return f"{y:04d}-{mo:02d}"

    return None


def extract_siat_json_metadata(file_path: Path) -> dict[str, Any]:
    """
    Extracts official SIAT metadata block from an SDMX JSON file if present.
    Handles both flat dict metadata and SIAT's list of `{name_en, value_en, value_uz, value_ru}` items.
    """
    if file_path.suffix.lower() != ".json":
        return {}
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8-sig"))
    except Exception:
        return {}

    meta_obj: Any = None
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        meta_obj = payload[0].get("metadata")
    elif isinstance(payload, dict):
        meta_obj = payload.get("metadata")

    if isinstance(meta_obj, dict):
        return meta_obj
    if isinstance(meta_obj, list) and meta_obj:
        # SIAT SDMX JSON stores metadata as a list of {name_en, value_en, value_uz, value_ru} pairs
        if all(isinstance(x, dict) and ("value_en" in x or "value_uz" in x) for x in meta_obj):
            out: dict[str, Any] = {}
            for item in meta_obj:
                key_en = str(item.get("name_en") or "").strip().lower()
                val_en = str(item.get("value_en") or "").strip()
                val_uz = str(item.get("value_uz") or "").strip()
                val_ru = str(item.get("value_ru") or "").strip()
                if "identification number" in key_en or "(code)" in key_en:
                    out["code"] = val_en or val_uz
                elif "indicator name" in key_en:
                    out["name_en"] = val_en
                    out["name_uz"] = val_uz
                    out["name_ru"] = val_ru
                elif "last modified" in key_en:
                    out["updated_at"] = val_en or val_uz
                elif "first publication" in key_en:
                    out["published_at"] = val_en or val_uz
                elif "unit of measurement" in key_en:
                    out["unit_en"] = val_en
                    out["unit_uz"] = val_uz
                    out["unit_ru"] = val_ru
                elif "periodicity" in key_en:
                    out["periodicity"] = val_en or val_uz
                elif key_en == "note":
                    out["note_en"] = val_en
            return out
        if isinstance(meta_obj[0], dict):
            return meta_obj[0]
    return {}


def _detect_excel_header_row(raw_df: pd.DataFrame) -> int:
    """Finds the actual header row in stat.uz Excel sheets that start with title banners."""
    max_scan = min(15, len(raw_df))
    best_row = 0
    best_score = -1
    header_tokens = ("klassifikator", "product", "tovar", "mahsulot", "товар", "наименование", "hudud", "region", "date", "sana")
    for idx in range(max_scan):
        vals = [str(v).strip() for v in raw_df.iloc[idx].tolist() if pd.notna(v) and str(v).strip()]
        month_hits = sum(1 for v in vals if parse_month_label(v) is not None)
        tok_hits = sum(1 for v in vals if any(t in v.lower() for t in header_tokens))
        score = month_hits * 3 + tok_hits * 2
        if score > best_score and (month_hits >= 2 or tok_hits >= 1):
            best_score = score
            best_row = idx
    return best_row


def _load_raw_table(file_path: Path) -> pd.DataFrame:
    ext = file_path.suffix.lower()
    if ext == ".json":
        payload = json.loads(file_path.read_text(encoding="utf-8-sig"))
        if isinstance(payload, list):
            # SIAT SDMX JSON is either a list of row dicts or [{"metadata": [...], "data": [...]}]
            if len(payload) == 1 and isinstance(payload[0], dict) and isinstance(payload[0].get("data"), list):
                return pd.DataFrame(payload[0]["data"])
            return pd.DataFrame(payload)
        if isinstance(payload, dict):
            for key in ("data", "results", "items", "records"):
                if isinstance(payload.get(key), list):
                    return pd.DataFrame(payload[key])
            return pd.DataFrame([payload])
        raise ValueError(f"Unsupported JSON root structure in {file_path}")

    if ext == ".csv":
        # Auto-detect separator (',' or ';') and UTF-8 / Windows-1251 encoding
        for enc in ("utf-8-sig", "utf-8", "cp1251"):
            try:
                sample = file_path.read_text(encoding=enc)[:4096]
                sep = ";" if sample.count(";") > sample.count(",") else ","
                return pd.read_csv(file_path, sep=sep, encoding=enc, dtype=str)
            except UnicodeDecodeError:
                continue
        raise ValueError(f"Unable to decode CSV {file_path}")

    if ext in (".xlsx", ".xls"):
        preview = pd.read_excel(file_path, header=None, nrows=15, dtype=str)
        hdr = _detect_excel_header_row(preview)
        return pd.read_excel(file_path, header=hdr, dtype=str)

    raise ValueError(f"Unsupported file extension: {ext}")


def parse_siat_file(
    file_path: Path,
    indicator_code: str,
    source_name: str,
    market_type: str = "unknown",
    default_region: str = "Republic of Uzbekistan",
) -> pd.DataFrame:
    """
    Parses a single raw SIAT file (wide or long format) into a standardized interim DataFrame:
    [date, original_region, original_product, raw_unit, value, observation_status,
     market_type, source_indicator_code, source_name]
    """
    df = _load_raw_table(file_path)
    if df.empty:
        return pd.DataFrame()

    meta = extract_siat_json_metadata(file_path)
    meta_unit = str(meta.get("unit_en") or meta.get("unit_ru") or meta.get("unit_uz") or meta.get("measure_unit") or "").strip()

    cols = list(df.columns)
    lower_map = {c: str(c).strip().lower() for c in cols}

    # Check if wide-format (multiple columns parse as YYYY-MM monthly labels)
    month_cols: dict[str, str] = {}
    for c in cols:
        ym = parse_month_label(c)
        if ym:
            month_cols[c] = ym

    def _find_col(candidates: tuple[str, ...]) -> Optional[str]:
        for cand in candidates:
            for c in cols:
                lc = lower_map[c]
                if cand == lc or cand in lc:
                    return c
        return None

    prod_candidates = [
        c
        for cand in (
            "klassifikator_en",
            "klassifikator_ru",
            "klassifikator",
            "product",
            "tovar",
            "mahsulot",
            "товар",
            "наименование",
            "indicator",
            "name",
        )
        for c in cols
        if cand == lower_map[c] or cand in lower_map[c]
    ]
    # Deduplicate preserving priority order
    prod_cols_ordered = list(dict.fromkeys(prod_candidates))
    reg_col = _find_col(("region", "hudud", "viloyat", "территор", "регион", "област"))
    unit_col = _find_col(("unit", "birlik", "o'lchov", "единиц", "измерен"))

    def _extract_product(row: pd.Series) -> str:
        for pc in prod_cols_ordered:
            v = row.get(pc)
            if pd.notna(v) and str(v).strip() and str(v).strip().lower() != "nan":
                return str(v).strip()
        return ""

    records: list[dict[str, Any]] = []

    if month_cols:
        # Wide SIAT format: unpivot each monthly column cleanly
        for _, row in df.iterrows():
            orig_prod = _extract_product(row)
            orig_reg = str(row[reg_col]).strip() if reg_col and pd.notna(row[reg_col]) else default_region
            raw_unit = str(row[unit_col]).strip() if unit_col and pd.notna(row[unit_col]) else meta_unit
            if not orig_prod:
                continue
            for col_name, ym in month_cols.items():
                val, status = parse_numeric_value(row[col_name])
                records.append(
                    {
                        "date": f"{ym}-01",
                        "original_region": orig_reg,
                        "original_product": orig_prod,
                        "raw_unit": raw_unit,
                        "value": val,
                        "observation_status": status,
                        "market_type": market_type,
                        "source_indicator_code": indicator_code,
                        "source_name": source_name,
                    }
                )
    else:
        # Long format: locate date & value columns
        date_col = _find_col(("date", "month", "period", "sana", "oy", "период", "дата", "месяц"))
        val_col = _find_col(("price", "value", "narx", "cpi", "index", "цена", "значен", "индекс"))
        mtype_col = _find_col(("market_type", "channel", "bozor_turi"))
        if not date_col or not val_col:
            raise ValueError(
                f"Could not detect monthly columns or (date, value) columns in {file_path.name}. "
                f"Columns found: {cols}"
            )
        for _, row in df.iterrows():
            ym = parse_month_label(row[date_col])
            if not ym:
                continue
            val, status = parse_numeric_value(row[val_col])
            orig_prod = _extract_product(row)
            orig_reg = str(row[reg_col]).strip() if reg_col and pd.notna(row[reg_col]) else default_region
            raw_unit = str(row[unit_col]).strip() if unit_col and pd.notna(row[unit_col]) else meta_unit
            mtype = str(row[mtype_col]).strip() if mtype_col and pd.notna(row[mtype_col]) else market_type
            records.append(
                {
                    "date": f"{ym}-01",
                    "original_region": orig_reg,
                    "original_product": orig_prod,
                    "raw_unit": raw_unit,
                    "value": val,
                    "observation_status": status,
                    "market_type": mtype,
                    "source_indicator_code": indicator_code,
                    "source_name": source_name,
                }
            )

    return pd.DataFrame(records)
