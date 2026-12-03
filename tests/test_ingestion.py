"""Automated tests for Phase 1 & 2: parsing, normalization, units, missing values & duplicates."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from src.data_ingestion.parse_data import parse_month_label, parse_numeric_value, parse_siat_file
from src.data_ingestion.normalize_data import (
    normalize_prices_dataframe,
    normalize_product_and_unit,
    normalize_region,
    run_normalization_pipeline,
)
from src.data_ingestion.stat_uz_client import StatUzClient, classify_dataset_text
from src.analysis.data_quality import audit_prices_dataframe


def test_parse_numeric_handles_decimal_commas_and_preserves_missing():
    val, st = parse_numeric_value("12 500,75")
    assert st == "observed" and abs(val - 12500.75) < 1e-6

    miss_val, miss_st = parse_numeric_value("—")
    assert np.isnan(miss_val) and miss_st == "missing"

    blank_val, blank_st = parse_numeric_value("")
    assert np.isnan(blank_val) and blank_st == "missing"


def test_parse_month_label_formats():
    assert parse_month_label("2024-M03") == "2024-03"
    assert parse_month_label("03.2024") == "2024-03"
    assert parse_month_label("Yanvar 2025") == "2025-01"
    assert parse_month_label("Январь 2023") == "2023-01"
    assert parse_month_label("not_a_date") is None


def test_multilingual_region_and_product_unit_normalization():
    assert normalize_region("Самарқанд вилояти") == "Samarkand"
    assert normalize_region("Toshkent viloyati") == "Tashkent Region"
    assert normalize_region("Toshkent shahri") == "Tashkent City"

    p1, u1 = normalize_product_and_unit("Тухум (10 дона)")
    assert p1 == "eggs" and u1 == "UZS/10_pieces"

    p2, u2 = normalize_product_and_unit("Sut (1 litr)")
    assert p2 == "milk" and u2 == "UZS/liter"

    p3, u3 = normalize_product_and_unit("Картофель, 1 кг")
    assert p3 == "potato" and u3 == "UZS/kg"


def test_wide_siat_json_parsing_duplicates_and_non_positive_flagging(tmp_path: Path):
    sample_siat = [
        {
            "Klassifikator_uz": "Kartoshka (1 kg)",
            "Hudud": "Samarqand viloyati",
            "2024-M01": "4 500,0",
            "2024-M02": "-",
            "2024-M03": "0",
        },
        # Exact duplicate row should be deduplicated
        {
            "Klassifikator_uz": "Kartoshka (1 kg)",
            "Hudud": "Samarqand viloyati",
            "2024-M01": "4 500,0",
            "2024-M02": "-",
            "2024-M03": "0",
        },
    ]
    raw_file = tmp_path / "siat_1.11.03.0002.json"
    raw_file.write_text(json.dumps(sample_siat, ensure_ascii=False), encoding="utf-8")

    parsed = parse_siat_file(raw_file, indicator_code="1.11.03.0002", source_name="SIAT Markets", market_type="markets")
    norm = normalize_prices_dataframe(parsed)

    assert len(norm) == 3  # deduplicated from 6 -> 3
    assert set(norm["region"]) == {"Samarkand"}
    assert set(norm["product"]) == {"potato"}
    assert set(norm["unit"]) == {"UZS/kg"}
    # Original labels preserved
    assert norm["original_product"].iloc[0] == "Kartoshka (1 kg)"
    assert norm["original_region"].iloc[0] == "Samarqand viloyati"
    # Missing stays NaN and 0 is flagged invalid_non_positive -> NaN
    m01 = norm.loc[norm["date"] == "2024-01-01"].iloc[0]
    m02 = norm.loc[norm["date"] == "2024-02-01"].iloc[0]
    m03 = norm.loc[norm["date"] == "2024-03-01"].iloc[0]
    assert m01["price_uzs"] == 4500.0
    assert pd.isna(m02["price_uzs"]) and m02["observation_status"] == "missing"
    assert pd.isna(m03["price_uzs"]) and m03["observation_status"] == "invalid_non_positive"

    audit = audit_prices_dataframe(norm)
    assert audit["duplicate_rows"] == 0
    assert audit["missing_price_rows"] == 2


def test_region_karakalpakstan_sunflower_oil_and_excel_timestamps():
    assert normalize_region("Qoraqalpog'iston Respublikasi") == "Republic of Karakalpakstan"
    assert normalize_region("O'zbekiston Respublikasi") == "Republic of Uzbekistan"

    p_oil, u_oil = normalize_product_and_unit("Sunflower oil (1 liter)")
    assert p_oil == "vegetable_oil" and u_oil == "UZS/liter"

    assert parse_month_label("2023-01-01 00:00:00") == "2023-01"


def test_stat_uz_html_discovery_separates_rows_and_prefers_json(monkeypatch, tmp_path: Path):
    import src.data_ingestion.stat_uz_client as client_mod

    monkeypatch.setattr(client_mod, "METADATA_DIR", tmp_path)
    sample_html = """
    <table>
      <tr>
        <td>1.11.01.0002 COICOP-2018 bo'yicha iste'mol narxlari indeksi dinamikasi</td>
        <td>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1001.xml">XML</a>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1001.json">JSON</a>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1001.xlsx">XLSX</a>
        </td>
      </tr>
      <tr>
        <td>1.11.03.0001 Bozorlar va do'konlardagi ayrim tovarlarning o'rtacha narxlari dinamikasi</td>
        <td>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1002.csv">CSV</a>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1002.json">JSON</a>
        </td>
      </tr>
      <tr>
        <td>Samarqand viloyati bozorlaridagi ayrim tovarlarning o'rtacha narxlari dinamikasi</td>
        <td>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1003.xlsx">XLSX</a>
        </td>
      </tr>
      <tr>
        <td>Uy-joy bozoridagi o'rtacha narxlar dinamikasi</td>
        <td>
          <a href="https://api.siat.stat.uz/media/uploads/sdmx/sdmx_data_1004.json">JSON</a>
        </td>
      </tr>
    </table>
    """

    class _FakeResp:
        text = sample_html
        def raise_for_status(self):
            return None

    client = StatUzClient()
    monkeypatch.setattr(client.session, "get", lambda *a, **kw: _FakeResp())
    datasets = client.discover_sdmx_links_from_page("https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2")

    by_id = {d["base_url"].rsplit("/", 1)[-1]: d for d in datasets}
    assert len(by_id) == 4
    assert by_id["sdmx_data_1001"]["category"] == "official_cpi"
    assert by_id["sdmx_data_1001"]["preferred_format"] == "json"

    assert by_id["sdmx_data_1002"]["category"] == "official_prices"
    assert by_id["sdmx_data_1002"]["market_type"] == "markets_and_stores"
    assert by_id["sdmx_data_1002"]["indicator_code"] == "1.11.03.0001"
    assert by_id["sdmx_data_1002"]["preferred_format"] == "json"

    assert by_id["sdmx_data_1003"]["category"] == "official_prices"
    assert by_id["sdmx_data_1003"]["market_type"] == "markets"
    assert by_id["sdmx_data_1003"]["geographical_coverage"] == "Samarkand"
    assert by_id["sdmx_data_1003"]["preferred_format"] == "xlsx"

    assert by_id["sdmx_data_1004"]["category"] == "other"


def test_normalization_pipeline_skips_cbu_macro_fx_without_crashing():
    # Uses real data/metadata/source_catalog.json which currently contains CBU-USD-UZS (macro_fx)
    res = run_normalization_pipeline()
    assert "price_rows" in res
    assert "skipped_files" in res
