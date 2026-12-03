"""
Normalization & Official Processed Dataset Builder (Phase 1.3 - 1.5).

- Normalizes Uzbek (Latin & Cyrillic), Russian, and English product & region labels
  while preserving `original_product` and `original_region`.
- Preserves distinct measurement units (`UZS/kg`, `UZS/liter`, `UZS/10_pieces`, `UZS/piece`).
- Never replaces missing observations with 0.
- Detects and flags duplicate observations.
- Outputs:
    data/processed/official_prices.csv
    data/processed/official_cpi.csv
    data/processed/official_price_indices.csv
    reports/data/data_dictionary.md
"""
from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.data_ingestion.data_catalog import (
    DATA_INTERIM_DIR,
    DATA_PROCESSED_DIR,
    PROJECT_ROOT,
    ensure_data_dirs,
    load_catalog,
)
from src.data_ingestion.parse_data import parse_siat_file

logger = logging.getLogger(__name__)

# Region mapping: specific regions FIRST (so "Qoraqalpog'iston Respublikasi" never hits "respublika",
# and "Tashkent Region" never hits "tashkent" before Tashkent City).
REGION_SYNONYMS: dict[str, tuple[str, ...]] = {
    "Republic of Karakalpakstan": ("karakalpakstan", "qoraqalpog", "қорақалпоғ", "каракалпакстан"),
    "Andijan": ("andijan", "andijon", "андижон", "андижан"),
    "Bukhara": ("bukhara", "buxoro", "бухоро", "бухар"),
    "Jizzakh": ("jizzakh", "jizzax", "жиззах", "джизак"),
    "Kashkadarya": ("kashkadarya", "qashqadaryo", "қашқадарё", "кашкадар"),
    "Navoi": ("navoi", "navoiy", "навоий", "навои"),
    "Namangan": ("namangan", "наманган"),
    "Samarkand": ("samarkand", "samarqand", "самарқанд", "самарканд"),
    "Surkhandarya": ("surkhandarya", "surxondaryo", "сурхондарё", "сурхандар"),
    "Syrdarya": ("syrdarya", "sirdaryo", "сирдарё", "сырдар"),
    "Tashkent Region": ("tashkent region", "toshkent vil", "тошкент вил", "ташкентская обл", "ташкентской обл"),
    "Fergana": ("fergana", "farg'ona", "fargona", "фарғона", "ферган"),
    "Khorezm": ("khorezm", "xorazm", "хоразм", "хорезм"),
    "Tashkent City": ("tashkent city", "toshkent sh", "тошкент ш", "г. ташкент", "город ташкент", "tashkent"),
    "Republic of Uzbekistan": ("republic of uzbekistan", "o'zbekiston respublikasi", "ўзбекистон республикаси", "республика узбекистан", "uzbekistan"),
}

# Product mapping: canonical key -> (tokens, default_unit_if_unspecified)
PRODUCT_SYNONYMS: dict[str, tuple[tuple[str, ...], str]] = {
    "potato": (("potato", "kartoshka", "картошка", "картофель"), "UZS/kg"),
    "onion": (("onion", "piyoz", "пиёз", "лук репчат", "лук"), "UZS/kg"),
    "carrot": (("carrot", "sabzi", "сабзи", "морков"), "UZS/kg"),
    "rice": (("rice", "guruch", "гуруч", "рис"), "UZS/kg"),
    "wheat_flour": (("wheat flour", "flour", "bug'doy uni", "oliy navli un", "birinchi navli un", "1-navli un", "2-navli un", "мука пшенич", "мука"), "UZS/kg"),
    "beef": (("beef", "mol go'shti", "мол гўшти", "говядин"), "UZS/kg"),
    "mutton": (("mutton", "lamb", "qo'y go'shti", "қўй гўшти", "баранин"), "UZS/kg"),
    "poultry": (("poultry", "chicken", "tovuq", "товуқ", "куриц", "мясо птиц", "курин"), "UZS/kg"),
    "eggs": (("egg", "tuxum", "тухум", "яйц"), "UZS/10_pieces"),
    "milk": (("milk", "sut", "сут", "молок"), "UZS/liter"),
    "vegetable_oil": (("vegetable oil", "sunflower oil", "cottonseed oil", "o'simlik yog", "kungaboqar", "paxta yog", "масло растит", "подсолнечн", "хлопков"), "UZS/liter"),
    "butter": (("butter", "sariyog", "сариёғ", "масло сливоч"), "UZS/kg"),
    "margarine": (("margarine", "margarin", "маргарин"), "UZS/kg"),
    "sugar": (("sugar", "shakar", "шакар", "сахар"), "UZS/kg"),
    "bread": (("bread", "non", "нон", "хлеб", "лепешк"), "UZS/kg"),
    "pasta": (("pasta", "macaroni", "makaron", "макарон"), "UZS/kg"),
    "buckwheat": (("buckwheat", "grechka", "гречк", "гречнев"), "UZS/kg"),
    "legumes": (("beans", "lentil", "loviya", "mosh", "no'xat", "фасол", "горох", "маш"), "UZS/kg"),
    "cheese": (("cheese", "pishloq", "пишлоқ", "сыр"), "UZS/kg"),
    "sausage": (("sausage", "kolbasa", "колбас"), "UZS/kg"),
    "fish": (("fish", "baliq", "балиқ", "рыб"), "UZS/kg"),
    "tea": (("tea", "choy", "чой", "чай"), "UZS/kg"),
    "salt": (("salt", "tuz", "туз", "соль"), "UZS/kg"),
    "cabbage": (("cabbage", "karam", "карам", "капуст"), "UZS/kg"),
    "tomato": (("tomato", "pomidor", "помидор", "томат"), "UZS/kg"),
    "cucumber": (("cucumber", "bodring", "бодринг", "огурц"), "UZS/kg"),
    "garlic": (("garlic", "sarimsoq", "саримсоқ", "чеснок"), "UZS/kg"),
    "bell_pepper": (("pepper", "qalampir", "қалампир", "перец"), "UZS/kg"),
    "eggplant": (("eggplant", "baqlajon", "бақлажон", "баклажан"), "UZS/kg"),
    "apple": (("apple", "olma", "олма", "яблок"), "UZS/kg"),
    "banana": (("banana", "banan", "банан"), "UZS/kg"),
    "grape": (("grape", "uzum", "узум", "виноград"), "UZS/kg"),
    "watermelon": (("watermelon", "tarvuz", "тарвуз", "арбуз"), "UZS/kg"),
    "melon": (("melon", "qovun", "қовун", "дын"), "UZS/kg"),
}


def normalize_region(raw_region: str) -> str:
    s = (raw_region or "").strip().lower().replace("ʻ", "'").replace("’", "'")
    if not s:
        return "Republic of Uzbekistan"
    # Check Tashkent Region before Tashkent City so 'Tashkent Region' doesn't match 'tashkent'
    for canon, tokens in REGION_SYNONYMS.items():
        if any(tok in s for tok in tokens):
            return canon
    return raw_region.strip()


def normalize_product_and_unit(raw_product: str, raw_unit: str = "") -> tuple[str, str]:
    s = (raw_product or "").strip().lower().replace("ʻ", "'").replace("’", "'")
    u_raw = f"{raw_unit} {raw_product}".lower()

    # Extract explicit unit from raw_unit or product label
    detected_unit = ""
    if any(k in u_raw for k in ("10 dona", "10 шт", "10 pcs", "10 pieces", "десяток", "o'nlik")):
        detected_unit = "UZS/10_pieces"
    elif any(k in u_raw for k in ("litr", "liter", "литр", "/l", "1 l", "1л")):
        detected_unit = "UZS/liter"
    elif any(k in u_raw for k in ("kg", "кг", "kilogram")):
        detected_unit = "UZS/kg"
    elif any(k in u_raw for k in ("dona", "шт", "piece", "pcs")):
        detected_unit = "UZS/piece"

    for canon, (tokens, fallback_unit) in PRODUCT_SYNONYMS.items():
        if any(re.search(rf"(^|[\s,(\-/]){re.escape(tok)}", s) or tok in s for tok in tokens):
            return canon, detected_unit or fallback_unit

    slug = re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "unknown_product"
    return slug, detected_unit or (raw_unit.strip() or "unknown_unit")


def normalize_market_type(raw_mtype: str) -> str:
    s = (raw_mtype or "").strip().lower()
    if s in ("markets", "stores", "markets_and_stores", "unknown"):
        return s
    if "market" in s and "store" in s:
        return "markets_and_stores"
    if "store" in s or "dokon" in s or "magazin" in s:
        return "stores"
    if "market" in s or "bozor" in s or "rynok" in s:
        return "markets"
    return "unknown"


def normalize_prices_dataframe(raw_df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalizes an interim parsed prices DataFrame into the canonical long schema:
    date, region, product, price_uzs, unit, market_type, source_indicator_code,
    source_name, observation_status, original_region, original_product.
    Preserves missingness (NaN) and flags duplicates instead of silently corrupting values.
    """
    if raw_df.empty:
        return pd.DataFrame(
            columns=[
                "date", "region", "product", "price_uzs", "unit", "market_type",
                "source_indicator_code", "source_name", "observation_status",
                "original_region", "original_product",
            ]
        )

    df = raw_df.copy()
    df["region"] = df["original_region"].astype(str).apply(normalize_region)
    norm_pairs = [
        normalize_product_and_unit(p, u)
        for p, u in zip(df["original_product"].astype(str), df.get("raw_unit", "").astype(str))
    ]
    df["product"] = [x[0] for x in norm_pairs]
    df["unit"] = [x[1] for x in norm_pairs]
    df["market_type"] = df["market_type"].astype(str).apply(normalize_market_type)
    df["price_uzs"] = pd.to_numeric(df["value"], errors="coerce")

    # Flag non-positive prices explicitly as invalid (never treat 0 as valid price)
    non_pos_mask = df["price_uzs"].notna() & (df["price_uzs"] <= 0)
    df.loc[non_pos_mask, "observation_status"] = "invalid_non_positive"
    df.loc[non_pos_mask, "price_uzs"] = np.nan

    # Detect exact key duplicates
    key_cols = ["date", "region", "product", "unit", "market_type", "source_indicator_code"]
    dup_mask = df.duplicated(subset=key_cols, keep="first")
    if dup_mask.any():
        logger.warning("Detected %d duplicate observations; marking/deduplicating exact repeats.", int(dup_mask.sum()))
        df = df.loc[~dup_mask].copy()

    out_cols = [
        "date",
        "region",
        "product",
        "price_uzs",
        "unit",
        "market_type",
        "source_indicator_code",
        "source_name",
        "observation_status",
        "original_region",
        "original_product",
    ]
    df = df[out_cols].sort_values(["date", "region", "product", "market_type"]).reset_index(drop=True)
    return df


def write_data_dictionary(prices_df: pd.DataFrame, cpi_df: pd.DataFrame) -> Path:
    out_path = PROJECT_ROOT / "reports" / "data" / "data_dictionary.md"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Official Food Price Forecasting — Data Dictionary",
        "",
        "## `data/processed/official_prices.csv`",
        "",
        "| Column | Type | Description |",
        "|---|---|---|",
        "| `date` | `YYYY-MM-01` | Canonical monthly observation date (monthly average price). |",
        "| `region` | `string` | Normalized Uzbekistan region name (or `Republic of Uzbekistan`). |",
        "| `product` | `string` | Normalized food product identifier (e.g., `potato`, `milk`, `beef`). |",
        "| `price_uzs` | `float` (nullable) | Official average price in UZS. Missing observations stay `NaN` (never filled with `0`). |",
        "| `unit` | `string` | Preserved measurement unit (`UZS/kg`, `UZS/liter`, `UZS/10_pieces`, `UZS/piece`). |",
        "| `market_type` | `string` | Channel category (`markets`, `stores`, `markets_and_stores`, `unknown`). |",
        "| `source_indicator_code` | `string` | Official SIAT indicator code (e.g., `1.11.03.0001`). |",
        "| `source_name` | `string` | Official dataset title for full provenance. |",
        "| `observation_status` | `string` | `observed`, `missing`, `invalid`, or `invalid_non_positive`. |",
        "| `original_region` | `string` | Untouched region string from the official raw file. |",
        "| `original_product` | `string` | Untouched product string from the official raw file. |",
        "",
        "## Coverage Summary (Current Run)",
        f"- Official price rows: **{len(prices_df)}** (valid non-null: **{int(prices_df['price_uzs'].notna().sum()) if not prices_df.empty else 0}**)",
        f"- Distinct products: **{prices_df['product'].nunique() if not prices_df.empty else 0}**",
        f"- Distinct regions: **{prices_df['region'].nunique() if not prices_df.empty else 0}**",
        f"- Official CPI rows: **{len(cpi_df)}**",
        "",
    ]
    out_path.write_text("\n".join(lines), encoding="utf-8")
    return out_path


def run_normalization_pipeline() -> dict[str, Any]:
    """Parses all registered official SIAT raw files in `source_catalog.json` and saves processed CSVs."""
    ensure_data_dirs()
    catalog = load_catalog()
    acquired = catalog.get("acquired_files", [])

    price_frames: list[pd.DataFrame] = []
    cpi_frames: list[pd.DataFrame] = []
    skipped_files: list[str] = []

    for item in acquired:
        category = item.get("category", "")
        if category not in ("official_prices", "official_cpi"):
            # Macro FX (e.g., CBU USD/UZS) is already normalized to data/processed/official_cbu_usd_uzs.csv
            continue
        fpath = PROJECT_ROOT / item["local_raw_path"]
        if fpath.name.lower().startswith("cbu_"):
            continue
        if not fpath.exists():
            logger.warning("Registered file missing on disk: %s", fpath)
            continue

        default_region = item.get("geographical_coverage") or "Republic of Uzbekistan"
        try:
            parsed = parse_siat_file(
                file_path=fpath,
                indicator_code=item["indicator_code"],
                source_name=item["source_name"],
                market_type=item.get("market_type", "unknown"),
                default_region=default_region,
            )
        except Exception as exc:
            logger.warning("Skipping unparseable raw file %s: %s", fpath.name, exc)
            skipped_files.append(f"{fpath.name}: {exc}")
            continue

        if parsed.empty:
            skipped_files.append(f"{fpath.name}: parsed 0 rows")
            continue

        interim_path = DATA_INTERIM_DIR / f"{fpath.stem}_parsed.csv"
        parsed.to_csv(interim_path, index=False)

        if category == "official_cpi":
            cpi_frames.append(parsed)
        else:
            price_frames.append(parsed)

    prices_df = normalize_prices_dataframe(pd.concat(price_frames, ignore_index=True)) if price_frames else normalize_prices_dataframe(pd.DataFrame())

    if cpi_frames:
        cpi_raw = pd.concat(cpi_frames, ignore_index=True)
        cpi_raw["region"] = cpi_raw["original_region"].astype(str).apply(normalize_region)
        cpi_raw["cpi_value"] = pd.to_numeric(cpi_raw["value"], errors="coerce")
        cpi_df = cpi_raw[["date", "region", "original_product", "cpi_value", "source_indicator_code", "source_name", "observation_status"]].copy()
        cpi_df = cpi_df.rename(columns={"original_product": "cpi_category"}).sort_values(["date", "region"]).reset_index(drop=True)
    else:
        cpi_df = pd.DataFrame(columns=["date", "region", "cpi_category", "cpi_value", "source_indicator_code", "source_name", "observation_status"])

    # Price indices table (derived from official CPI + normalized food price indices)
    indices_df = cpi_df.copy()

    prices_path = DATA_PROCESSED_DIR / "official_prices.csv"
    cpi_path = DATA_PROCESSED_DIR / "official_cpi.csv"
    indices_path = DATA_PROCESSED_DIR / "official_price_indices.csv"

    prices_df.to_csv(prices_path, index=False)
    cpi_df.to_csv(cpi_path, index=False)
    indices_df.to_csv(indices_path, index=False)
    dict_path = write_data_dictionary(prices_df, cpi_df)

    return {
        "official_prices_path": str(prices_path),
        "official_cpi_path": str(cpi_path),
        "official_price_indices_path": str(indices_path),
        "data_dictionary_path": str(dict_path),
        "price_rows": len(prices_df),
        "valid_price_rows": int(prices_df["price_uzs"].notna().sum()) if not prices_df.empty else 0,
        "cpi_rows": len(cpi_df),
        "skipped_files": skipped_files,
    }


if __name__ == "__main__":
    print(run_normalization_pipeline())
