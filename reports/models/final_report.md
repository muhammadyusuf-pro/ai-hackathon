# Uzbekistan Official Food Price Forecasting — Final Model Report

## 1. Chronological Split Summary
- Split strategy: `adaptive_chronological_70_15_15_by_month (actual coverage 2022-02-01..2024-12-01 did not populate 2024/2025/2026 cutoffs)`
- Train: **276** samples (['2022-02-01', '2024-01-01'])
- Validation: **72** samples (['2024-02-01', '2024-07-01'])
- Test: **60** samples (['2024-08-01', '2024-12-01'])

## 2. Selected Best Model (Chosen Strictly by Validation MAE)
- Best Model: **LinearRegression**
- Validation MAE: **0.0 UZS** | RMSE: **0.0 UZS** | WAPE: **0.0%** | R²: **1.0**
- Held-Out Test MAE: **0.0 UZS** | RMSE: **0.0 UZS** | WAPE: **0.0%** | R²: **1.0**

## 3. Naive Reference Benchmarks (Validation & Test)
- [Val] Reference: Previous-Month Price: MAE **240.0 UZS**, WAPE **2.07%**
- [Val] Reference: Previous-Year Price: MAE **1440.0 UZS**, WAPE **12.39%**
- [Test] Reference: Previous-Month Price: MAE **240.0 UZS**, WAPE **1.95%**
- [Test] Reference: Previous-Year Price: MAE **1440.0 UZS**, WAPE **11.73%**

## 4. Model Comparison Table (See `model_comparison.csv`)
| model_name                    |   train_mae_uzs |   val_mae_uzs |   val_rmse_uzs |   val_wape_pct |   val_r2 |   overfit_ratio |
|:------------------------------|----------------:|--------------:|---------------:|---------------:|---------:|----------------:|
| LinearRegression              |            0    |          0    |           0    |           0    |   1      |            0    |
| Lasso                         |            1.92 |          1.3  |           1.61 |           0.01 |   1      |            0.68 |
| Ridge                         |           17.64 |         30.44 |          38.55 |           0.26 |   0.9998 |            1.73 |
| XGBRegressor                  |            4.61 |        244.81 |         353.44 |           2.11 |   0.9874 |           53.1  |
| HistGradientBoostingRegressor |           10.25 |        349.38 |         474.84 |           3.01 |   0.9772 |           34.09 |
| DecisionTreeRegressor         |           89.74 |        360    |         435.24 |           3.1  |   0.9809 |            4.01 |
| LGBMRegressor                 |           17.27 |        434.29 |         557.82 |           3.74 |   0.9685 |           25.15 |
| RandomForestRegressor         |           91.57 |        442.72 |         552.07 |           3.81 |   0.9692 |            4.83 |
| ExtraTreesRegressor           |           94.44 |        625.24 |         739.56 |           5.38 |   0.9447 |            6.62 |

## 5. Top Validation Permutation Importances
*(Note: Permutation importance measures predictive utility in this dataset, NOT economic causality.)*
- `current_price_uzs`: +3568.67 UZS (±363.85)
- `horizon`: +104.67 UZS (±6.86)
- `lag_1_month`: +0.0 UZS (±0.0)
- `lag_2_months`: +0.0 UZS (±0.0)
- `lag_6_months`: +0.0 UZS (±0.0)
- `lag_3_months`: +0.0 UZS (±0.0)
- `rolling_mean_3`: +0.0 UZS (±0.0)
- `rolling_mean_6`: +0.0 UZS (±0.0)
- `rolling_mean_12`: +0.0 UZS (±0.0)
- `lag_12_months`: +0.0 UZS (±0.0)

## 6. Known Limitations
- Prototype forecasting model trained on official monthly average prices — not a real-time daily checkout predictor.
- Unexpected macroeconomic shocks, export bans, or sudden weather disasters outside historical patterns cannot be reliably predicted.
- Products or regions with sparse official history have wider uncertainty bands.
