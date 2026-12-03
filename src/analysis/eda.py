"""
Phase 2.2 — Exploratory Data Analysis (EDA) for Official Uzbekistan Food Prices.

Generates all 10 required analytical artifacts:
1. Price distributions by product (respecting unit separation)
2. Monthly price trends by product
3. Regional price comparisons
4. Market vs. store price comparisons (where comparable)
5. Monthly percentage price changes (unit-independent dynamics)
6. Seasonal patterns (average monthly % change by calendar month)
7. Price volatility by product (std of monthly % changes)
8. Missing observation patterns
9. Official CPI trends (when available)
10. Cross-product correlation matrix on monthly % changes (never raw prices across units!)

Outputs:
- reports/eda/figures/*.png
- reports/eda/tables/*.csv
- reports/eda/eda_report.md
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from src.analysis.data_quality import audit_prices_dataframe
from src.data_ingestion.data_catalog import DATA_PROCESSED_DIR, PROJECT_ROOT

FIGURES_DIR = PROJECT_ROOT / "reports" / "eda" / "figures"
TABLES_DIR = PROJECT_ROOT / "reports" / "eda" / "tables"
REPORT_PATH = PROJECT_ROOT / "reports" / "eda" / "eda_report.md"


def run_eda(
    prices_csv: Path | None = None,
    cpi_csv: Path | None = None,
) -> dict[str, Any]:
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    TABLES_DIR.mkdir(parents=True, exist_ok=True)

    p_path = prices_csv or (DATA_PROCESSED_DIR / "official_prices.csv")
    c_path = cpi_csv or (DATA_PROCESSED_DIR / "official_cpi.csv")

    if not p_path.exists():
        raise FileNotFoundError(f"Missing official_prices.csv at {p_path}")

    df = pd.read_csv(p_path)
    if df.empty or df["price_uzs"].dropna().empty:
        raise ValueError("official_prices.csv contains no valid price observations for EDA.")

    audit = audit_prices_dataframe(df)
    cdf = audit["classified_df"].copy()
    cdf["date_dt"] = pd.to_datetime(cdf["date"])
    cdf["month"] = cdf["date_dt"].dt.month
    valid = cdf.loc[cdf["price_uzs"].notna()].copy()

    generated_figures: list[str] = []

    # Summary Table 1: Product statistics (grouped by product + unit so units are never conflated)
    prod_stats = (
        valid.groupby(["product", "unit"])
        .agg(
            observations=("price_uzs", "count"),
            mean_uzs=("price_uzs", "mean"),
            median_uzs=("price_uzs", "median"),
            min_uzs=("price_uzs", "min"),
            max_uzs=("price_uzs", "max"),
            std_uzs=("price_uzs", "std"),
            volatility_mom_pct=("mom_pct_change", lambda s: float(s.dropna().std() * 100.0) if len(s.dropna()) > 1 else np.nan),
        )
        .reset_index()
        .sort_values("observations", ascending=False)
    )
    prod_stats.to_csv(TABLES_DIR / "product_summary.csv", index=False)

    # Figure 1: Price distributions by top products (normalized index: first obs = 100 or boxplots per product)
    top_products = prod_stats["product"].head(8).tolist()
    fig, ax = plt.subplots(figsize=(10, 5))
    box_data = [valid.loc[valid["product"] == p, "price_uzs"].values for p in top_products]
    ax.boxplot(box_data, tick_labels=top_products, showfliers=True)
    ax.set_title("Official Price Distributions by Product (UZS — native unit per product)")
    ax.set_ylabel("Price (UZS)")
    ax.tick_params(axis="x", rotation=25)
    fig.tight_layout()
    f1 = FIGURES_DIR / "01_price_distributions.png"
    fig.savefig(f1, dpi=140)
    plt.close(fig)
    generated_figures.append(f1.name)

    # Figure 2: Normalized Monthly Price Index Trends (Base = 100 at each product's first month)
    fig, ax = plt.subplots(figsize=(11, 5))
    for p in top_products[:6]:
        sub = valid.loc[valid["product"] == p].groupby("date_dt")["price_uzs"].mean().sort_index()
        if len(sub) >= 2 and sub.iloc[0] > 0:
            ax.plot(sub.index, (sub / sub.iloc[0]) * 100.0, label=p, linewidth=2)
    ax.set_title("Normalized Monthly Price Trends by Product (First Available Month = 100)")
    ax.set_ylabel("Price Index (Base = 100)")
    ax.legend(ncol=3, fontsize=8)
    ax.grid(alpha=0.3)
    fig.tight_layout()
    f2 = FIGURES_DIR / "02_monthly_normalized_trends.png"
    fig.savefig(f2, dpi=140)
    plt.close(fig)
    generated_figures.append(f2.name)

    # Figure 3: Regional comparison (latest month average % deviation from national average across products)
    reg_summary = (
        valid.groupby(["region", "product"])["price_uzs"]
        .mean()
        .reset_index()
    )
    reg_summary["prod_mean"] = reg_summary.groupby("product")["price_uzs"].transform("mean")
    reg_summary["rel_pct"] = ((reg_summary["price_uzs"] - reg_summary["prod_mean"]) / reg_summary["prod_mean"]) * 100.0
    reg_rank = reg_summary.groupby("region")["rel_pct"].mean().sort_values()
    reg_rank.to_csv(TABLES_DIR / "regional_relative_price_index.csv")

    fig, ax = plt.subplots(figsize=(10, 5))
    reg_rank.plot(kind="barh", ax=ax, color="#059669")
    ax.axvline(0, color="#64748b", linestyle="--", linewidth=1)
    ax.set_title("Regional Relative Price Level (% Deviation from Multi-Product Mean)")
    ax.set_xlabel("Average % Deviation")
    fig.tight_layout()
    f3 = FIGURES_DIR / "03_regional_comparison.png"
    fig.savefig(f3, dpi=140)
    plt.close(fig)
    generated_figures.append(f3.name)

    # Figure 4: Market vs Store comparison (where both channels exist for same product)
    ms = valid.loc[valid["market_type"].isin(["markets", "stores"])]
    if not ms.empty:
        piv = ms.pivot_table(index="product", columns="market_type", values="price_uzs", aggfunc="mean").dropna()
        if not piv.empty:
            piv["store_vs_market_pct"] = ((piv["stores"] - piv["markets"]) / piv["markets"]) * 100.0
            piv.to_csv(TABLES_DIR / "market_vs_store_comparison.csv")
            fig, ax = plt.subplots(figsize=(9, 4.5))
            piv["store_vs_market_pct"].sort_values().plot(kind="barh", ax=ax, color="#2563eb")
            ax.axvline(0, color="#64748b", linestyle="--")
            ax.set_title("Store vs. Market Average Price Gap (% Difference)")
            ax.set_xlabel("(Store - Market) / Market %")
            fig.tight_layout()
            f4 = FIGURES_DIR / "04_market_vs_store.png"
            fig.savefig(f4, dpi=140)
            plt.close(fig)
            generated_figures.append(f4.name)

    # Figure 5 & 7: Monthly % Change Distribution & Volatility by Product
    vol_df = prod_stats.dropna(subset=["volatility_mom_pct"]).sort_values("volatility_mom_pct", ascending=True)
    if not vol_df.empty:
        fig, ax = plt.subplots(figsize=(9, 4.5))
        ax.barh(vol_df["product"], vol_df["volatility_mom_pct"], color="#e11d48")
        ax.set_title("Monthly Price Volatility by Product (Std Dev of MoM % Change)")
        ax.set_xlabel("MoM Volatility (%)")
        fig.tight_layout()
        f5 = FIGURES_DIR / "05_volatility_by_product.png"
        fig.savefig(f5, dpi=140)
        plt.close(fig)
        generated_figures.append(f5.name)

    # Figure 6: Seasonal pattern (mean MoM % change by calendar month 1..12)
    seasonal = valid.dropna(subset=["mom_pct_change"]).groupby("month")["mom_pct_change"].mean() * 100.0
    seasonal.to_csv(TABLES_DIR / "seasonal_mom_pattern.csv")
    if not seasonal.empty:
        fig, ax = plt.subplots(figsize=(9, 4))
        seasonal.plot(kind="bar", ax=ax, color="#0d9488")
        ax.axhline(0, color="#64748b", linestyle="--")
        ax.set_title("Seasonal Pattern: Mean Month-over-Month Price Change by Calendar Month")
        ax.set_xlabel("Calendar Month (1=Jan .. 12=Dec)")
        ax.set_ylabel("Mean MoM Change (%)")
        fig.tight_layout()
        f6 = FIGURES_DIR / "06_seasonal_pattern.png"
        fig.savefig(f6, dpi=140)
        plt.close(fig)
        generated_figures.append(f6.name)

    # Figure 8: Missing Observation Pattern by Product
    miss_by_prod = cdf.groupby("product")["price_uzs"].apply(lambda s: float(s.isna().mean() * 100.0)).sort_values(ascending=False)
    miss_by_prod.to_csv(TABLES_DIR / "missingness_by_product.csv")
    fig, ax = plt.subplots(figsize=(9, 4))
    miss_by_prod.head(12).plot(kind="bar", ax=ax, color="#f59e0b")
    ax.set_title("Missing Price Observation Rate by Product (%)")
    ax.set_ylabel("Missing Rate (%)")
    ax.tick_params(axis="x", rotation=25)
    fig.tight_layout()
    f8 = FIGURES_DIR / "08_missingness_pattern.png"
    fig.savefig(f8, dpi=140)
    plt.close(fig)
    generated_figures.append(f8.name)

    # Figure 9: Official CPI Trends (if available)
    if c_path.exists():
        cpi_df = pd.read_csv(c_path)
        if not cpi_df.empty and "cpi_value" in cpi_df.columns:
            cpi_df["date_dt"] = pd.to_datetime(cpi_df["date"], errors="coerce")
            cpi_series = cpi_df.dropna(subset=["cpi_value", "date_dt"]).groupby("date_dt")["cpi_value"].mean().sort_index()
            if len(cpi_series) >= 2:
                fig, ax = plt.subplots(figsize=(10, 4))
                ax.plot(cpi_series.index, cpi_series.values, color="#4f46e5", linewidth=2)
                ax.set_title("Official Monthly CPI Trend (SIAT)")
                ax.set_ylabel("CPI Value")
                ax.grid(alpha=0.3)
                fig.tight_layout()
                f9 = FIGURES_DIR / "09_cpi_trend.png"
                fig.savefig(f9, dpi=140)
                plt.close(fig)
                generated_figures.append(f9.name)

    # Figure 10: Cross-Product Correlation Matrix on MoM % Changes (unit-independent)
    mom_pivot = valid.pivot_table(index="date_dt", columns="product", values="mom_pct_change", aggfunc="mean")
    if mom_pivot.shape[1] >= 2 and mom_pivot.shape[0] >= 4:
        corr = mom_pivot.corr(min_periods=3)
        corr.to_csv(TABLES_DIR / "product_mom_correlation.csv")
        fig, ax = plt.subplots(figsize=(8, 6))
        im = ax.imshow(corr.fillna(0).values, cmap="coolwarm", vmin=-1, vmax=1)
        ax.set_xticks(range(len(corr.columns)))
        ax.set_yticks(range(len(corr.index)))
        ax.set_xticklabels(corr.columns, rotation=45, ha="right", fontsize=8)
        ax.set_yticklabels(corr.index, fontsize=8)
        fig.colorbar(im, ax=ax, label="Pearson r (MoM % Change)")
        ax.set_title("Cross-Product Correlation Matrix (Monthly % Price Changes)")
        fig.tight_layout()
        f10 = FIGURES_DIR / "10_mom_correlation_matrix.png"
        fig.savefig(f10, dpi=140)
        plt.close(fig)
        generated_figures.append(f10.name)

    # Write Markdown EDA Report
    lines = [
        "# Exploratory Data Analysis Report — Uzbekistan Official Food Prices",
        "",
        "## Dataset Overview",
        f"- Total rows audited: **{audit['total_rows']}**",
        f"- Valid non-null price observations: **{audit['valid_price_rows']}**",
        f"- Missing price observations: **{audit['missing_price_rows']}** ({audit['missing_rate_pct']}%)",
        f"- Duplicate key rows detected: **{audit['duplicate_rows']}**",
        f"- Distinct products: **{audit['distinct_products']}**",
        f"- Distinct regions: **{audit['distinct_regions']}**",
        f"- Date range: **{audit['date_min']}** to **{audit['date_max']}**",
        "",
        "## Data Quality Classifications (No Observations Auto-Deleted)",
    ]
    for cls_name, cnt in audit["dq_classification_counts"].items():
        lines.append(f"- `{cls_name}`: **{cnt}**")
    lines += [
        "",
        "## Generated Visual Artifacts (`reports/eda/figures/`)",
    ]
    for fn in generated_figures:
        lines.append(f"- `{fn}`")
    lines += [
        "",
        "## Methodological Note",
        "Raw UZS levels are never compared across incompatible units (`UZS/kg`, `UZS/liter`, `UZS/10_pieces`). "
        "Cross-product comparisons, seasonal curves, volatility, and correlation matrices strictly use "
        "month-over-month percentage changes or base-100 normalized indices.",
        "",
    ]
    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")

    return {
        "eda_report": str(REPORT_PATH),
        "figures_generated": generated_figures,
        "tables_dir": str(TABLES_DIR),
    }


if __name__ == "__main__":
    print(run_eda())
