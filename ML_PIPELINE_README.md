# Uzbekistan Official Food Price Forecasting — End-to-End ML Pipeline (Mizan AI)

Complete, leak-free, reproducible machine learning pipeline for forecasting monthly average retail/market food prices across Uzbekistan using **real official data from the National Statistics Committee of Uzbekistan (`stat.uz` / `siat.stat.uz`)** and the **Central Bank of Uzbekistan (`cbu.uz`)**.

> **Methodological Integrity:** This pipeline **never** trains on synthetic demo retail prices, **never** invents historical observations, and **never** interpolates missing target prices. If official SIAT data has not yet been downloaded, the pipeline stops cleanly with exact download instructions.

---

## 1. Project Architecture

```text
ai-hackathon/
├── ml_requirements.txt                 # ML & data-engineering Python dependencies
├── run_ml_pipeline.py                  # One-command Phases 1 -> 7 orchestrator
├── data/
│   ├── raw/stat_uz/                    # Untouched official SIAT & CBU raw files
│   ├── interim/                        # Parsed per-file intermediate CSVs
│   ├── processed/                      # official_prices.csv, official_cpi.csv, train/val/test CSVs
│   └── metadata/                       # source_catalog.json, split_metadata.json
├── src/
│   ├── data_ingestion/
│   │   ├── data_catalog.py             # Provenance registry & official indicator definitions
│   │   ├── stat_uz_client.py           # Official SIAT/stat.uz client + manual drop-in scanner
│   │   ├── download_data.py            # CLI downloader (SIAT + CBU USD/UZS)
│   │   ├── parse_data.py               # JSON/CSV/XLSX parser (Uzbek/Russian/English, decimal commas)
│   │   ├── normalize_data.py           # Canonical product/region/unit normalizer + data dictionary
│   │   └── additional_indicators.py    # Official CBU USD/UZS API & publication-lag registry
│   ├── analysis/
│   │   ├── data_quality.py             # Missingness, duplicates, unit & jump classification
│   │   └── eda.py                      # 10 EDA figures, summary tables & eda_report.md
│   ├── preprocessing/
│   │   └── build_dataset.py            # Safe many-to-one merges & strict chronological splits
│   ├── features/
│   │   └── build_features.py           # Per-series lags, shift(1) rolling stats & direct horizons 1..3
│   └── models/
│       ├── preprocessing.py            # scikit-learn ColumnTransformer (linear vs tree)
│       ├── model_registry.py           # 9 classic ML models + hyperparameter search spaces
│       ├── train_models.py             # Chronological TimeSeriesSplit tuning & joblib serialization
│       ├── evaluate_models.py          # MAE/RMSE/WAPE/R², breakdowns, permutation importance & report
│       └── predict.py                  # Exact inference reproducing training feature schema
├── models/                             # best_price_forecaster.joblib + model_metadata.json
├── reports/                            # data_dictionary.md, eda/, models/final_report.md
├── backend/app/
│   ├── schemas.py                      # ForecastRequest / ForecastResponse schemas
│   ├── services/forecasting_service.py # Unified single-model service (Consumer price + Committee inflation)
│   └── routers/forecast.py             # POST /api/v1/forecast, /status, /trajectory, /committee-outlook
└── tests/                              # Automated pytest suite (ingestion, leakage, models, API)
```

---

## 2. Official Data Sources

| Indicator Code | Official Name | Source |
|---|---|---|
| **`1.11.03.0001`** | Dynamics of average prices for individual goods in markets and stores | [siat.stat.uz](https://siat.stat.uz/) |
| **`1.11.03.0002`** | Dynamics of average prices for individual goods in markets (monthly) | [siat.stat.uz](https://siat.stat.uz/) |
| **`1.11.03.0003`** | Dynamics of average prices for individual goods in stores (monthly) | [siat.stat.uz](https://siat.stat.uz/) |
| **Regional Series** | Regional market average prices (Samarkand & other available regions) | [siat.stat.uz](https://siat.stat.uz/) |
| **`1.11.01.0002`** | Monthly CPI by COICOP-2018 (month-over-month, incl. Food) | [siat.stat.uz](https://siat.stat.uz/) |
| **`CBU-USD-UZS`** | Official USD/UZS Exchange Rate (`https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/YYYY-MM-DD/`) | Central Bank of Uzbekistan |

---

## 3. Data Download Instructions

### Automated Download (Online Terminal)
```bash
pip install -r ml_requirements.txt
python -m src.data_ingestion.download_data
```

### Documented Manual Fallback (If SIAT Portal Changes API Routes or Is Rate-Limited)
1. Open **https://siat.stat.uz/** (or **https://stat.uz/uz/rasmiy-statistika/prices-and-indexes-2**).
2. Download official **JSON**, **CSV**, or **XLSX** exports for `1.11.03.0001`, `1.11.03.0002`, `1.11.03.0003`, regional price tables (e.g., Samarkand), and `1.11.01.0002` (CPI).
3. Place the untouched official files into `data/raw/stat_uz/` (keeping the indicator code in the filename, e.g., `siat_1.11.03.0001.json`).
4. Run `python run_ml_pipeline.py --skip-download`.

---

## 4. Feature Engineering & Anti-Leakage Guarantees

- **Per-series monthly grid:** Reindexed per `(product, region, market_type, unit)` onto `freq="MS"` so `lag_1_month` is strictly `t - 1 calendar month`. Missing targets stay `NaN`.
- **Strict `shift(1)` rolling windows:** `rolling_mean_3/6/12` and `rolling_std_3/6/12` apply `.shift(1)` before rolling aggregation.
- **Direct multi-horizon supervision:** `horizon ∈ {1, 2, 3}`, `target_date = forecast_origin + horizon months`, `target = observed price_uzs at target_date`.
- **Macro publication lags:** CBU USD/UZS uses 0-month lag (published daily); SIAT Food CPI uses a conservative 1-month lag (`shift(1)`).
- **Chronological splitting:** Split strictly on `target_date` (`Train <= 2024-12`, `Validation = 2025`, `Test >= 2026`, or adaptive 70%/15%/15% chronological months if official coverage ends earlier). Zero random splitting, zero overlap.

---

## 5. Models & Evaluation Methodology

All **9 classic ML regressors** are trained as pooled panel models with `ColumnTransformer` preprocessing fitted strictly on training data and tuned via chronological `TimeSeriesSplit`:
1. `LinearRegression` · 2. `Ridge` · 3. `Lasso` · 4. `DecisionTreeRegressor` · 5. `RandomForestRegressor` · 6. `ExtraTreesRegressor` · 7. `XGBRegressor` · 8. `LGBMRegressor` · 9. `HistGradientBoostingRegressor`.

- **Selection criterion:** Lowest **Validation MAE (UZS)**.
- **Test discipline:** Held-out test evaluation runs **once** after final model selection.
- **Metrics reported:** MAE (UZS), RMSE (UZS), WAPE (% relative error), $R^2$, train/predict times, breakdowns by product/region/horizon/market_type, validation permutation importance, and naive previous-month / previous-year reference benchmarks.

---

## 6. How to Train, Predict & Test

```bash
# 1. Install ML dependencies
pip install -r ml_requirements.txt

# 2. Run the entire end-to-end pipeline (Phases 1 -> 7)
python run_ml_pipeline.py

# 3. Run automated tests
pytest tests/ -v

# 4. Call the FastAPI prediction endpoint (while backend is running)
curl -X POST http://127.0.0.1:8000/api/v1/forecast \
  -H "Content-Type: application/json" \
  -d '{"product":"potato","region":"Samarkand","horizon":1,"market_type":"markets"}'
```

---

## 7. Unified Model Across Mizan AI Website Roles

One trained model (`models/best_price_forecaster.joblib`) powers **both** roles with distinct decision targets:
- **Consumer (`Iste'molchi → Narx prognozi (ML)`):** Displays 1-, 2-, and 3-month **predicted retail/market price in UZS** with 90% empirical uncertainty intervals (`GET /api/v1/forecast/trajectory`).
- **Competition Committee (`Qo'mita → Inflyatsiya prognozi (ML)`):** Aggregates the same model across all products/regions to display **expected food price inflation (%)** and early-warning risk alerts (`≥ +4%`) (`GET /api/v1/forecast/committee-outlook`).

---

## 8. Known Limitations

- Forecasting prototype built on **monthly official average prices** — not real-time daily checkout prices.
- Cannot reliably anticipate unprecedented macroeconomic shocks, abrupt trade bans, or extreme weather disasters outside historical regimes.
- Series with short official history or high missingness carry wider prediction uncertainty.
