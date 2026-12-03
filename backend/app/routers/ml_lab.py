"""
Hidden Judge ML Lab API — Interactive Live Model Verification Playground.

Allows hackathon judges to test every ML model in Mizan AI independently with
their OWN custom input values:
  1. POST /api/ml-lab/isolation-forest  — Regional price anomaly detection (60-tree Isolation Forest)
  2. POST /api/ml-lab/dbscan            — Same-day synchronized cartel clustering (DBSCAN + 5-factor ML filter)
  3. POST /api/ml-lab/lasso-price       — Real serialized official SIAT Lasso food price predictor
  4. POST /api/ml-lab/lasso-inflation   — Real serialized official SIAT Lasso 1-3m inflation simulator
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from typing import Any, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Product, Region, RegionalPrice
from app.services.analytics import (
    _compute_multifactor_cartel_assessment,
    _dbscan_1d,
    _get_ml_forecast_benchmark,
    _isolation_forest_scores,
)
from app.services.forecasting_service import forecasting_service
from app.services.fake_discount import analyze_discount_authenticity

router = APIRouter(prefix="/api/ml-lab", tags=["Judge ML Lab (Hidden Demo)"])


@router.get("/metadata")
def get_ml_lab_metadata():
    status = forecasting_service.get_status()
    return {
        "lasso_ready": bool(status.get("ready")),
        "model_name": status.get("model_name", "Lasso"),
        "validation_metrics": status.get("validation_metrics"),
        "test_metrics": status.get("test_metrics"),
        "products": status.get("products", []),
        "regions": status.get("regions", []),
        "market_types": status.get("market_types", ["markets", "stores", "markets_and_stores"]),
    }


@router.get("/series-defaults")
def get_series_defaults(
    product: str = Query("beef"),
    region: str = Query("Samarkand"),
    market_type: str = Query("markets"),
):
    """Returns the latest official SIAT lag values for (product, region) to pre-fill the judge form."""
    f = forecasting_service._get_forecaster()
    if not f.is_ready():
        raise HTTPException(status_code=503, detail="Trained official SIAT model is not ready.")
    origin_df = f._get_origin_df()
    sub = origin_df.loc[
        (origin_df["product"].str.lower() == product.strip().lower())
        & (origin_df["region"].str.lower() == region.strip().lower())
        & (origin_df["current_price_uzs"].notna())
    ]
    m_sub = sub.loc[sub["market_type"].str.lower() == market_type.strip().lower()]
    if not m_sub.empty:
        sub = m_sub
    if sub.empty:
        raise HTTPException(status_code=404, detail=f"No official SIAT series found for {product} / {region}.")

    row = sub.sort_values("date_dt").iloc[-1]
    curr = float(row["current_price_uzs"])

    def _safe(col: str, fallback: float) -> float:
        v = row.get(col)
        return round(float(v), 2) if pd.notna(v) and np.isfinite(float(v)) else round(fallback, 2)

    return {
        "product": str(row["product"]),
        "region": str(row["region"]),
        "market_type": str(row["market_type"]),
        "unit": str(row["unit"]),
        "origin_month": pd.Timestamp(row["date_dt"]).strftime("%Y-%m"),
        "current_price_uzs": round(curr, 0),
        "lag_1_month": _safe("lag_1_month", curr * 0.99),
        "lag_2_months": _safe("lag_2_months", curr * 0.98),
        "lag_3_months": _safe("lag_3_months", curr * 0.97),
        "lag_6_months": _safe("lag_6_months", curr * 0.95),
        "lag_12_months": _safe("lag_12_months", curr * 0.90),
        "usd_uzs_rate": _safe("usd_uzs_rate", 12029.0),
        "food_cpi_mom_lag1": _safe("food_cpi_mom_lag1", 100.8),
    }


# ---------------------------------------------------------------------------
# 1. ISOLATION FOREST DEMO
# ---------------------------------------------------------------------------
class IsolationForestTestRequest(BaseModel):
    region_name: str = Field(default="Test Hudud (Hakam)", min_length=1, max_length=80)
    max_jump_pct: float = Field(default=14.5, ge=-50.0, le=200.0)
    mean_jump_pct: float = Field(default=5.8, ge=-50.0, le=200.0)
    cartel_signal: float = Field(default=2.5, ge=0.0, le=5.0)


@router.post("/isolation-forest")
def test_isolation_forest(payload: IsolationForestTestRequest, db: Session = Depends(get_db)):
    regions = db.query(Region).all()
    products = db.query(Product).all()
    all_rp = db.query(RegionalPrice).all()
    months = sorted({r.month for r in all_rp})
    latest_m = months[-1] if months else ""
    prev_m = months[-2] if len(months) >= 2 else latest_m
    rp_map = {(r.region_code, r.product_code, r.month): r.avg_price_uzs for r in all_rp}

    features: dict[str, list[float]] = {}
    labels_map: dict[str, str] = {}
    for rg in regions:
        pcts = []
        for p in products:
            cur = rp_map.get((rg.code, p.code, latest_m), 0)
            prev = rp_map.get((rg.code, p.code, prev_m), cur or 1)
            pcts.append(round(((cur - prev) / prev) * 100.0, 2) if prev else 0.0)
        max_j = max(pcts) if pcts else 0.0
        mean_j = sum(pcts) / len(pcts) if pcts else 0.0
        c_flag = 3.5 if rg.code == "SAM" else (1.4 if rg.code == "TSH" else 0.0)
        features[rg.code] = [max_j, mean_j, c_flag]
        labels_map[rg.code] = rg.name_uz

    custom_key = "CUSTOM_JUDGE"
    features[custom_key] = [
        float(payload.max_jump_pct),
        float(payload.mean_jump_pct),
        float(payload.cartel_signal),
    ]
    labels_map[custom_key] = payload.region_name.strip()

    scores = _isolation_forest_scores(features)
    custom_score = scores[custom_key]
    level = "critical" if custom_score >= 0.75 else ("elevated" if custom_score >= 0.58 else "normal")
    verdict_uz = {
        "critical": "KRITIK ANOMALIYA (>= 0.75) — Qo'mita tekshiruvi tavsiya etiladi",
        "elevated": "EHTIYOT / KUZATUV (0.58 – 0.74) — Narx o'sishi odatdagidan yuqori",
        "normal": "NORMAL HOLAT (< 0.58) — Hududiy narxlar barqaror oraliqda",
    }[level]

    ranked = sorted(
        [
            {
                "key": k,
                "name": labels_map[k],
                "score": scores[k],
                "is_custom": k == custom_key,
                "max_jump_pct": round(features[k][0], 2),
                "mean_jump_pct": round(features[k][1], 2),
                "cartel_signal": round(features[k][2], 2),
            }
            for k in scores
        ],
        key=lambda x: -x["score"],
    )
    rank_pos = next((i + 1 for i, r in enumerate(ranked) if r["is_custom"]), 1)

    return {
        "algorithm": "Isolation Forest (60 deterministic isolation trees, z-scored 3D features)",
        "input": payload.model_dump(),
        "anomaly_score": custom_score,
        "level": level,
        "verdict_uz": verdict_uz,
        "rank": rank_pos,
        "total_compared": len(ranked),
        "comparison": ranked,
    }


# ---------------------------------------------------------------------------
# 2. DBSCAN CARTEL CLUSTERING DEMO
# ---------------------------------------------------------------------------
class DbscanStoreInput(BaseModel):
    name: str
    pct_change: float


class DbscanTestRequest(BaseModel):
    product_code: str = "sugar"
    region_code: str = "SAM"
    eps: float = Field(default=1.5, ge=0.1, le=20.0)
    min_samples: int = Field(default=4, ge=2, le=20)
    stock_drop_pct: float = Field(default=30.0, ge=0.0, le=100.0)
    market_share_pct: float = Field(default=75.0, ge=5.0, le=100.0)
    stores: list[DbscanStoreInput]


@router.post("/dbscan")
def test_dbscan(payload: DbscanTestRequest):
    if len(payload.stores) < 2:
        raise HTTPException(status_code=400, detail="Kamida 2 ta sotuvchi kiriting.")

    pts = [(i, float(s.pct_change)) for i, s in enumerate(payload.stores)]
    raw_clusters = _dbscan_1d(pts, eps=float(payload.eps), min_pts=int(payload.min_samples))

    store_cluster_map: dict[int, int] = {}
    for cid, idxs in enumerate(raw_clusters, start=1):
        for i in idxs:
            store_cluster_map[i] = cid

    ml_bench = _get_ml_forecast_benchmark(payload.product_code, payload.region_code)

    cluster_cards = []
    for cid, idxs in enumerate(raw_clusters, start=1):
        members = [payload.stores[i] for i in idxs]
        pcts = [float(m.pct_change) for m in members]
        avg_pct = round(sum(pcts) / len(pcts), 2)
        spread = max(pcts) - min(pcts)
        sync_strength = max(0.5, min(0.99, 1.0 - (spread / 10.0)))

        non_members = [float(s.pct_change) for idx, s in enumerate(payload.stores) if idx not in idxs]
        control_jump = round(sum(non_members) / len(non_members), 2) if non_members else 1.0

        precision = _compute_multifactor_cartel_assessment(
            observed_jump_pct=avg_pct,
            sync_strength=sync_strength,
            ml_benchmark=ml_bench,
            stock_withholding_pct=float(payload.stock_drop_pct),
            control_jump_pct=control_jump,
            market_share_pct=float(payload.market_share_pct),
            complaints_30d=2 if avg_pct >= 10 else 0,
            demand_spike_pct=8.0 if payload.stock_drop_pct >= 20 else 0.0,
        )
        cluster_cards.append(
            {
                "cluster_id": cid,
                "store_count": len(members),
                "avg_pct": avg_pct,
                "min_pct": round(min(pcts), 2),
                "max_pct": round(max(pcts), 2),
                "spread_pct": round(spread, 2),
                "stores": [m.model_dump() for m in members],
                "precision_assessment": precision,
            }
        )

    labeled_stores = [
        {
            "name": s.name,
            "pct_change": float(s.pct_change),
            "cluster_id": store_cluster_map.get(i, -1),
            "status_uz": f"Klaster #{store_cluster_map[i]}" if i in store_cluster_map else "Mustaqil (Noise / -1)",
        }
        for i, s in enumerate(payload.stores)
    ]

    return {
        "algorithm": f"DBSCAN (eps={payload.eps}%, min_samples={payload.min_samples}) + SIAT ML & Zaxira tahlili",
        "clusters_found": len(cluster_cards),
        "cartel_detected": len(cluster_cards) > 0,
        "ml_benchmark": ml_bench,
        "clusters": cluster_cards,
        "labeled_stores": labeled_stores,
    }


# ---------------------------------------------------------------------------
# 3 & 4. REAL SERIALIZED LASSO MODEL — CUSTOM PRICE & INFLATION PREDICTORS
# ---------------------------------------------------------------------------
def _build_lasso_feature_row(
    *,
    feature_cols: list[str],
    product: str,
    region: str,
    market_type: str,
    unit: str,
    horizon: int,
    origin_month: int,
    origin_year: int,
    current_price_uzs: float,
    lag_1_month: Optional[float],
    lag_2_months: Optional[float],
    lag_3_months: Optional[float],
    lag_6_months: Optional[float],
    lag_12_months: Optional[float],
    usd_uzs_rate: Optional[float],
    usd_uzs_pct_change_1m: float,
    food_cpi_mom_lag1: Optional[float],
) -> tuple[pd.DataFrame, dict[str, Any]]:
    curr = float(current_price_uzs)
    l1 = float(lag_1_month) if lag_1_month and lag_1_month > 0 else curr
    l2 = float(lag_2_months) if lag_2_months and lag_2_months > 0 else l1
    l3 = float(lag_3_months) if lag_3_months and lag_3_months > 0 else l2
    l6 = float(lag_6_months) if lag_6_months and lag_6_months > 0 else l3
    l12 = float(lag_12_months) if lag_12_months and lag_12_months > 0 else l6

    w3 = np.array([l1, l2, l3], dtype=float)
    w6 = np.array([l1, l2, l3, (l3 + l6) / 2.0, l6, l6], dtype=float)
    w12 = np.array([l1, l2, l3, l6, l12], dtype=float)

    t_month = ((origin_month - 1 + horizon) % 12) + 1
    row_dict: dict[str, Any] = {
        "current_price_uzs": curr,
        "lag_1_month": l1,
        "lag_2_months": l2,
        "lag_3_months": l3,
        "lag_6_months": l6,
        "lag_12_months": l12,
        "rolling_mean_3": float(np.mean(w3)),
        "rolling_mean_6": float(np.mean(w6)),
        "rolling_mean_12": float(np.mean(w12)),
        "rolling_std_3": float(np.std(w3, ddof=1)) if len(w3) > 1 else 0.0,
        "rolling_std_6": float(np.std(w6, ddof=1)) if len(w6) > 1 else 0.0,
        "rolling_std_12": float(np.std(w12, ddof=1)) if len(w12) > 1 else 0.0,
        "pct_change_1m": ((curr - l1) / l1) if l1 > 0 else 0.0,
        "pct_change_3m": ((curr - l3) / l3) if l3 > 0 else 0.0,
        "pct_change_6m": ((curr - l6) / l6) if l6 > 0 else 0.0,
        "pct_change_12m": ((curr - l12) / l12) if l12 > 0 else 0.0,
        "month": int(origin_month),
        "quarter": int((origin_month - 1) // 3 + 1),
        "year": int(origin_year),
        "month_sin": math.sin(2.0 * math.pi * origin_month / 12.0),
        "month_cos": math.cos(2.0 * math.pi * origin_month / 12.0),
        "target_month": int(t_month),
        "target_month_sin": math.sin(2.0 * math.pi * t_month / 12.0),
        "target_month_cos": math.cos(2.0 * math.pi * t_month / 12.0),
        "horizon": int(horizon),
        "usd_uzs_rate": float(usd_uzs_rate) if usd_uzs_rate else np.nan,
        "usd_uzs_pct_change_1m": float(usd_uzs_pct_change_1m) / 100.0,
        "usd_uzs_missing": 0 if usd_uzs_rate else 1,
        "food_cpi_mom_lag1": float(food_cpi_mom_lag1) if food_cpi_mom_lag1 else np.nan,
        "food_cpi_missing": 0 if food_cpi_mom_lag1 else 1,
        "product": product,
        "region": region,
        "market_type": market_type,
        "unit": unit,
    }
    X_df = pd.DataFrame([{c: row_dict.get(c, np.nan) for c in feature_cols}])
    return X_df, row_dict


class LassoPriceTestRequest(BaseModel):
    product: str = "beef"
    region: str = "Samarkand"
    market_type: str = "markets"
    unit: str = "UZS/kg"
    horizon: int = Field(default=1, ge=1, le=3)
    origin_month: int = Field(default=10, ge=1, le=12)
    origin_year: int = Field(default=2026, ge=2015, le=2030)
    current_price_uzs: float = Field(..., gt=0)
    lag_1_month: Optional[float] = Field(default=None, gt=0)
    lag_2_months: Optional[float] = Field(default=None, gt=0)
    lag_3_months: Optional[float] = Field(default=None, gt=0)
    lag_6_months: Optional[float] = Field(default=None, gt=0)
    lag_12_months: Optional[float] = Field(default=None, gt=0)
    usd_uzs_rate: Optional[float] = Field(default=12029.0, gt=0)
    usd_uzs_pct_change_1m: float = Field(default=0.2, ge=-50.0, le=50.0)
    food_cpi_mom_lag1: Optional[float] = Field(default=100.8, gt=50.0, lt=200.0)


@router.post("/lasso-price")
def test_lasso_price_prediction(payload: LassoPriceTestRequest):
    f = forecasting_service._get_forecaster()
    if not f.is_ready():
        raise HTTPException(status_code=503, detail="Rasmiy SIAT Lasso modeli hali o'qitilmagan.")
    pipeline, meta = f.load()

    X_df, feat_dict = _build_lasso_feature_row(
        feature_cols=meta["feature_list"],
        product=payload.product,
        region=payload.region,
        market_type=payload.market_type,
        unit=payload.unit,
        horizon=payload.horizon,
        origin_month=payload.origin_month,
        origin_year=payload.origin_year,
        current_price_uzs=payload.current_price_uzs,
        lag_1_month=payload.lag_1_month,
        lag_2_months=payload.lag_2_months,
        lag_3_months=payload.lag_3_months,
        lag_6_months=payload.lag_6_months,
        lag_12_months=payload.lag_12_months,
        usd_uzs_rate=payload.usd_uzs_rate,
        usd_uzs_pct_change_1m=payload.usd_uzs_pct_change_1m,
        food_cpi_mom_lag1=payload.food_cpi_mom_lag1,
    )
    pred = float(np.clip(pipeline.predict(X_df)[0], 1.0, None))
    diff_uzs = round(pred - payload.current_price_uzs, 0)
    pct_change = round(((pred - payload.current_price_uzs) / payload.current_price_uzs) * 100.0, 2)

    p90 = float(meta.get("validation_p90_abs_error_by_horizon", {}).get(str(payload.horizon), 0.0))
    return {
        "model_name": meta["model_name"],
        "model_version": meta.get("version", "1.0.0"),
        "test_metrics": meta.get("test_metrics"),
        "product": payload.product,
        "region": payload.region,
        "market_type": payload.market_type,
        "unit": payload.unit,
        "horizon": payload.horizon,
        "target_month": feat_dict["target_month"],
        "current_price_uzs": round(payload.current_price_uzs, 0),
        "predicted_price_uzs": round(pred, 0),
        "delta_uzs": diff_uzs,
        "expected_change_pct": pct_change,
        "prediction_interval_90_uzs": [max(1.0, round(pred - p90, 0)), round(pred + p90, 0)] if p90 > 0 else None,
        "derived_features": {
            "rolling_mean_3": round(feat_dict["rolling_mean_3"], 1),
            "rolling_mean_12": round(feat_dict["rolling_mean_12"], 1),
            "pct_change_1m": round(feat_dict["pct_change_1m"] * 100.0, 2),
            "pct_change_6m": round(feat_dict["pct_change_6m"] * 100.0, 2),
            "pct_change_12m": round(feat_dict["pct_change_12m"] * 100.0, 2),
        },
    }


class LassoInflationTestRequest(BaseModel):
    product: str = "sugar"
    region: str = "Samarkand"
    market_type: str = "markets"
    unit: str = "UZS/kg"
    origin_month: int = Field(default=10, ge=1, le=12)
    origin_year: int = Field(default=2026, ge=2015, le=2030)
    current_price_uzs: float = Field(..., gt=0)
    lag_1_month: Optional[float] = Field(default=None, gt=0)
    lag_3_months: Optional[float] = Field(default=None, gt=0)
    lag_6_months: Optional[float] = Field(default=None, gt=0)
    lag_12_months: Optional[float] = Field(default=None, gt=0)
    usd_uzs_rate: float = Field(default=12029.0, gt=0)
    usd_shock_pct: float = Field(default=0.0, ge=-30.0, le=50.0)
    food_cpi_mom_lag1: float = Field(default=100.8, gt=80.0, lt=150.0)


@router.post("/lasso-inflation")
def test_lasso_inflation_prediction(payload: LassoInflationTestRequest):
    f = forecasting_service._get_forecaster()
    if not f.is_ready():
        raise HTTPException(status_code=503, detail="Rasmiy SIAT Lasso modeli hali o'qitilmagan.")
    pipeline, meta = f.load()

    shocked_fx = payload.usd_uzs_rate * (1.0 + payload.usd_shock_pct / 100.0)
    horizons_out = []
    for h in (1, 2, 3):
        X_base, fd = _build_lasso_feature_row(
            feature_cols=meta["feature_list"],
            product=payload.product,
            region=payload.region,
            market_type=payload.market_type,
            unit=payload.unit,
            horizon=h,
            origin_month=payload.origin_month,
            origin_year=payload.origin_year,
            current_price_uzs=payload.current_price_uzs,
            lag_1_month=payload.lag_1_month,
            lag_2_months=payload.lag_1_month,
            lag_3_months=payload.lag_3_months,
            lag_6_months=payload.lag_6_months,
            lag_12_months=payload.lag_12_months,
            usd_uzs_rate=shocked_fx,
            usd_uzs_pct_change_1m=payload.usd_shock_pct,
            food_cpi_mom_lag1=payload.food_cpi_mom_lag1,
        )
        pred = float(np.clip(pipeline.predict(X_base)[0], 1.0, None))
        inf_pct = round(((pred - payload.current_price_uzs) / payload.current_price_uzs) * 100.0, 2)
        annualized_pct = round((((pred / payload.current_price_uzs) ** (12.0 / h)) - 1.0) * 100.0, 2)
        risk = "high" if inf_pct >= 4.0 else ("moderate" if inf_pct >= 2.0 else "stable")
        horizons_out.append(
            {
                "horizon": h,
                "label": f"+{h} oy ({fd['target_month']:02d}-oy)",
                "predicted_price_uzs": round(pred, 0),
                "inflation_pct": inf_pct,
                "annualized_inflation_pct": annualized_pct,
                "risk_level": risk,
            }
        )

    h3_inf = horizons_out[-1]["inflation_pct"]
    overall_risk_uz = (
        "Yuqori inflyatsiya xavfi (>= +4%)"
        if h3_inf >= 4.0
        else ("O'rtacha narx bosimi (+2% .. +4%)" if h3_inf >= 2.0 else "Barqaror narx dinamikasi (< +2%)")
    )

    return {
        "model_name": meta["model_name"],
        "product": payload.product,
        "region": payload.region,
        "unit": payload.unit,
        "current_price_uzs": round(payload.current_price_uzs, 0),
        "effective_usd_uzs": round(shocked_fx, 1),
        "overall_risk_uz": overall_risk_uz,
        "horizons": horizons_out,
        "test_metrics": meta.get("test_metrics"),
    }


# ---------------------------------------------------------------------------
# 5. POTENTIALLY MISLEADING DISCOUNT (FAKE DISCOUNT) DETECTOR DEMO
# ---------------------------------------------------------------------------
class DiscountHistoryPoint(BaseModel):
    date: str
    price: float


class FakeDiscountTestRequest(BaseModel):
    product_name: str = "Noutbuk ProBook 15"
    retailer_name: str = '"Demo Retail" MChJ'
    currency: str = "USD"
    window_days: int = Field(default=30, ge=7, le=180)
    pre_promo_spike_days: int = Field(default=7, ge=1, le=30)
    normal_price: float = Field(default=800.0, gt=0)
    pre_promo_inflated_price: float = Field(default=1000.0, gt=0)
    spike_days_before_promo: int = Field(default=4, ge=0, le=29)
    advertised_prev_price: float = Field(default=1000.0, gt=0)
    current_promo_price: float = Field(default=800.0, gt=0)
    custom_history: Optional[list[DiscountHistoryPoint]] = None


@router.post("/fake-discount")
def test_fake_discount_detector(payload: FakeDiscountTestRequest):
    """
    Allows judges & inspectors to test the explainable historical discount detector
    with custom normal/pre-promo/promotional prices or an explicit daily price history.
    """
    promo_dt = date.today()
    promo_iso = promo_dt.isoformat()

    if payload.custom_history and len(payload.custom_history) >= 2:
        history = [pt.model_dump() for pt in payload.custom_history]
    else:
        # Synthesize clean daily trajectory from the judge's custom parameters
        history = []
        lookback = max(payload.window_days + 5, 35)
        for d_ago in range(lookback, 0, -2):
            dt_str = (promo_dt - timedelta(days=d_ago)).isoformat()
            if payload.spike_days_before_promo > 0 and d_ago <= payload.spike_days_before_promo:
                p = float(payload.pre_promo_inflated_price)
            else:
                p = float(payload.normal_price)
            history.append({"date": dt_str, "price": p})
        if payload.spike_days_before_promo > 0:
            spike_dt = (promo_dt - timedelta(days=payload.spike_days_before_promo)).isoformat()
            if not any(h["date"] == spike_dt for h in history):
                history.append({"date": spike_dt, "price": float(payload.pre_promo_inflated_price)})
        history.append({"date": promo_iso, "price": float(payload.current_promo_price)})

    return analyze_discount_authenticity(
        product_name=payload.product_name,
        retailer_name=payload.retailer_name,
        price_history=history,
        promo_start_date=promo_iso,
        advertised_prev_price=payload.advertised_prev_price,
        current_promo_price=payload.current_promo_price,
        window_days=payload.window_days,
        pre_promo_spike_days=payload.pre_promo_spike_days,
        currency=payload.currency,
    )
