# Official Food Price Forecasting — Data Dictionary

## `data/processed/official_prices.csv`

| Column | Type | Description |
|---|---|---|
| `date` | `YYYY-MM-01` | Canonical monthly observation date (monthly average price). |
| `region` | `string` | Normalized Uzbekistan region name (or `Republic of Uzbekistan`). |
| `product` | `string` | Normalized food product identifier (e.g., `potato`, `milk`, `beef`). |
| `price_uzs` | `float` (nullable) | Official average price in UZS. Missing observations stay `NaN` (never filled with `0`). |
| `unit` | `string` | Preserved measurement unit (`UZS/kg`, `UZS/liter`, `UZS/10_pieces`, `UZS/piece`). |
| `market_type` | `string` | Channel category (`markets`, `stores`, `markets_and_stores`, `unknown`). |
| `source_indicator_code` | `string` | Official SIAT indicator code (e.g., `1.11.03.0001`). |
| `source_name` | `string` | Official dataset title for full provenance. |
| `observation_status` | `string` | `observed`, `missing`, `invalid`, or `invalid_non_positive`. |
| `original_region` | `string` | Untouched region string from the official raw file. |
| `original_product` | `string` | Untouched product string from the official raw file. |

## Coverage Summary (Current Run)
- Official price rows: **95440** (valid non-null: **82414**)
- Distinct products: **38**
- Distinct regions: **15**
- Official CPI rows: **4886**
