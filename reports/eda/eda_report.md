# Exploratory Data Analysis Report — Uzbekistan Official Food Prices

## Dataset Overview
- Total rows audited: **92978**
- Valid non-null price observations: **80518**
- Missing price observations: **12460** (13.4%)
- Duplicate key rows detected: **0**
- Distinct products: **38**
- Distinct regions: **15**
- Date range: **2013-01-01** to **2026-10-01**

## Data Quality Classifications (No Observations Auto-Deleted)
- `valid_observation`: **75700**
- `possible_data_error`: **12959**
- `unresolved_anomaly`: **4319**

## Generated Visual Artifacts (`reports/eda/figures/`)
- `01_price_distributions.png`
- `02_monthly_normalized_trends.png`
- `03_regional_comparison.png`
- `04_market_vs_store.png`
- `05_volatility_by_product.png`
- `06_seasonal_pattern.png`
- `08_missingness_pattern.png`
- `09_cpi_trend.png`
- `10_mom_correlation_matrix.png`

## Methodological Note
Raw UZS levels are never compared across incompatible units (`UZS/kg`, `UZS/liter`, `UZS/10_pieces`). Cross-product comparisons, seasonal curves, volatility, and correlation matrices strictly use month-over-month percentage changes or base-100 normalized indices.
