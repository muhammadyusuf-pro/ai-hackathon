"""
Competition Committee Real-Time Notification Engine.

Automatically generates, deduplicates, and persists structured Committee notifications for:
1. Multi-factor Cartel Detections (Samarkand wholesale + Retail DBSCAN clusters,
   combining price sync, official SIAT ML forecast divergence, stock withholding,
   control-seller divergence, and market share/complaints)
2. Regional Isolation Forest Price Anomalies (score >= 0.65)
3. Live Store Stock-Out / Artificial Withholding Alerts (triggered immediately when
   store owners mark staple products out of stock, especially alongside price hikes)
4. Official SIAT ML High-Inflation Early Warnings (from trained `models/best_price_forecaster.joblib`)
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.models import (
    CommitteeNotification,
    PriceChangeEvent,
    Product,
    Store,
    StorePrice,
)
from app.services.analytics import (
    _get_ml_forecast_benchmark,
    compute_analytics_overview,
)


def _upsert_alert(
    db: Session,
    *,
    alert_key: str,
    category: str,
    severity: str,
    title_uz: str,
    message_uz: str,
    region_code: str | None = None,
    product_code: str | None = None,
    confidence_score: float | None = None,
    factors_json: dict[str, Any] | None = None,
    reopen_if_changed: bool = False,
) -> CommitteeNotification:
    existing = (
        db.query(CommitteeNotification)
        .filter(CommitteeNotification.alert_key == alert_key)
        .first()
    )
    if existing:
        changed = (
            existing.message_uz != message_uz
            or existing.confidence_score != confidence_score
            or existing.severity != severity
        )
        existing.severity = severity
        existing.title_uz = title_uz
        existing.message_uz = message_uz
        existing.confidence_score = confidence_score
        existing.factors_json = factors_json or {}
        if reopen_if_changed and changed:
            existing.is_read = False
            existing.acknowledged_at = None
            existing.created_at = datetime.utcnow()
        return existing

    row = CommitteeNotification(
        alert_key=alert_key,
        category=category,
        severity=severity,
        title_uz=title_uz,
        message_uz=message_uz,
        region_code=region_code,
        product_code=product_code,
        confidence_score=confidence_score,
        factors_json=factors_json or {},
        is_read=False,
    )
    db.add(row)
    return row


def sync_committee_notifications(db: Session, overview: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    Idempotently synchronizes all active cartel detections, regional anomalies,
    live stock-out anomalies, and official SIAT ML high-inflation alerts into
    `committee_notifications`.
    """
    data = overview or compute_analytics_overview(db)

    # 1. Wholesale Multi-Factor Cartel (Samarkand Sugar)
    cartel = data.get("samarkand_cartel")
    if cartel:
        prec = cartel.get("precision_assessment", {})
        score = prec.get("confidence_score", 90.0)
        _upsert_alert(
            db,
            alert_key=f"cartel:{cartel['case_code']}",
            category="cartel",
            severity="critical",
            title_uz=f"KRITIK KARTEL: {cartel['title_uz']}",
            message_uz=cartel["summary_uz"],
            region_code=cartel.get("region_code"),
            product_code=cartel.get("product_code"),
            confidence_score=score,
            factors_json={
                "case_code": cartel["case_code"],
                "confidence_score": score,
                "verdict_label_uz": prec.get("verdict_label_uz"),
                "observed_jump_pct": cartel.get("avg_jump_pct"),
                "ml_expected_pct": prec.get("ml_expected_pct"),
                "excess_over_ml_pct": prec.get("excess_over_ml_pct"),
                "stock_change_pct": cartel.get("cartel_stock_change_pct"),
                "control_jump_pct": cartel.get("control_jump_pct"),
                "market_share_pct": cartel.get("combined_market_share_pct"),
                "correlation": cartel.get("correlation"),
                "ml_model": (prec.get("ml_benchmark") or {}).get("model_name"),
            },
        )

    # 2. Retail DBSCAN Multi-Factor Collusion Clusters
    for sig in data.get("collusion_signals", []):
        prec = sig.get("precision_assessment", {})
        score = prec.get("confidence_score", 65.0)
        sev = "critical" if score >= 78 else ("high" if score >= 55 else "medium")
        _upsert_alert(
            db,
            alert_key=f"cartel:dbscan:{sig['product_code']}:{sig['event_date']}",
            category="cartel",
            severity=sev,
            title_uz=(
                f"Chakana kartel klasteri: {sig['product_name_uz']} "
                f"({sig['store_count']} ta do'kon, +{sig['avg_pct_increase']}%)"
            ),
            message_uz=sig["summary_uz"],
            region_code="TSH",
            product_code=sig["product_code"],
            confidence_score=score,
            factors_json={
                "algorithm": sig.get("algorithm"),
                "store_count": sig.get("store_count"),
                "confidence_score": score,
                "verdict_label_uz": prec.get("verdict_label_uz"),
                "observed_jump_pct": sig.get("avg_pct_increase"),
                "ml_expected_pct": prec.get("ml_expected_pct"),
                "excess_over_ml_pct": prec.get("excess_over_ml_pct"),
                "flagged_out_of_stock_pct": sig.get("flagged_out_of_stock_pct"),
                "market_out_of_stock_pct": sig.get("market_out_of_stock_pct"),
                "complaints_30d": prec.get("complaints_30d"),
                "ml_model": (prec.get("ml_benchmark") or {}).get("model_name"),
            },
        )

    # 3. Regional Isolation Forest Price Anomalies (score >= 0.65)
    latest_m = data.get("latest_month") or "current"
    for rg in data.get("anomaly_regions", []):
        anom_score = float(rg.get("anomaly_score", 0.0))
        if anom_score < 0.65:
            continue
        sev = "critical" if anom_score >= 0.75 else "high"
        top_prod_code = None
        if rg.get("products"):
            top_item = max(rg["products"], key=lambda x: x.get("pct_change_30d", 0.0))
            top_prod_code = top_item.get("product_code")
        ml_b = _get_ml_forecast_benchmark(top_prod_code or "sugar", rg["code"])
        _upsert_alert(
            db,
            alert_key=f"anomaly:{rg['code']}:{latest_m}",
            category="anomaly",
            severity=sev,
            title_uz=f"Hududiy narx anomaliyasi: {rg['name_uz']} (Isolation Forest {anom_score:.2f})",
            message_uz=(
                f"{rg['name_uz']} hududida Isolation Forest anomaliya indeksi {anom_score:.2f} ga yetdi. "
                f"Asosiy omil: {rg.get('top_driver_uz', 'Nomalum')}. "
                f"Rasmiy SIAT ML modeli ({ml_b.get('model_name') or 'baseline'}) hudud bo'yicha "
                f"{ml_b['expected_pct']:+.2f}% o'zgarish kutgan."
            ),
            region_code=rg["code"],
            product_code=top_prod_code,
            confidence_score=round(anom_score * 100.0, 1),
            factors_json={
                "anomaly_score": anom_score,
                "level": rg.get("level"),
                "top_driver_uz": rg.get("top_driver_uz"),
                "has_cartel_signal": rg.get("has_cartel_signal"),
                "ml_expected_pct": ml_b.get("expected_pct"),
                "ml_model": ml_b.get("model_name"),
            },
        )

    # 4. Official SIAT ML High-Inflation Early Warnings (real trained Lasso model!)
    try:
        from app.services.forecasting_service import forecasting_service

        outlook = forecasting_service.committee_inflation_outlook(horizon=1)
        if outlook.get("ready") and outlook.get("high_inflation_alerts"):
            for item in outlook["high_inflation_alerts"][:3]:
                exp_inf = float(item["expected_inflation_pct"])
                sev = "critical" if exp_inf >= 10.0 else "high"
                _upsert_alert(
                    db,
                    alert_key=f"ml_forecast:{item['product']}:{item['region']}:{item['target_month']}",
                    category="ml_forecast",
                    severity=sev,
                    title_uz=(
                        f"SIAT ML erta ogohlantirish: {item['region']} — {item['product']} "
                        f"({exp_inf:+.1f}% kutilmoqda)"
                    ),
                    message_uz=(
                        f"Rasmiy stat.uz/SIAT ma'lumotlarida o'qitilgan {item['model_name']} modeli "
                        f"{item['region']} hududida {item['product']} narxi {item['target_month']} oyida "
                        f"{item['last_official_price_uzs']:,.0f} so'mdan {item['predicted_price_uzs']:,.0f} so'mgacha "
                        f"({exp_inf:+.1f}%) oshishini prognoz qilmoqda."
                    ),
                    region_code=item["region"],
                    product_code=item["product"],
                    confidence_score=min(95.0, round(60.0 + exp_inf * 1.5, 1)),
                    factors_json={
                        "model_name": item["model_name"],
                        "last_official_price_uzs": item["last_official_price_uzs"],
                        "predicted_price_uzs": item["predicted_price_uzs"],
                        "ml_expected_pct": exp_inf,
                        "target_month": item["target_month"],
                        "unit": item.get("unit"),
                    },
                )
    except Exception:
        pass

    # 5. Live Store Stock-Out Cluster Check across DB (`StorePrice.in_stock`)
    products_map = {p.code: p for p in db.query(Product).all()}
    all_sp = db.query(StorePrice).filter(StorePrice.is_near_expiry == False).all()
    by_prod_total: dict[str, int] = {}
    by_prod_oos: dict[str, int] = {}
    for sp in all_sp:
        by_prod_total[sp.product_code] = by_prod_total.get(sp.product_code, 0) + 1
        if not sp.in_stock:
            by_prod_oos[sp.product_code] = by_prod_oos.get(sp.product_code, 0) + 1

    for p_code, oos_cnt in by_prod_oos.items():
        tot = by_prod_total.get(p_code, 1)
        oos_pct = round((oos_cnt / tot) * 100.0, 1)
        if oos_cnt >= 2 or oos_pct >= 15.0:
            prod = products_map.get(p_code)
            p_name = prod.name_uz if prod else p_code
            ml_b = _get_ml_forecast_benchmark(p_code, "TSH")
            sev = "critical" if oos_pct >= 30.0 else "high"
            _upsert_alert(
                db,
                alert_key=f"stock_cluster:{p_code}",
                category="stock_alert",
                severity=sev,
                title_uz=f"Zaxira tanqisligi / ushlab qolish xavfi: {p_name} ({oos_cnt}/{tot} do'konda tugagan)",
                message_uz=(
                    f"{p_name} mahsuloti {oos_cnt} ta do'konda ({oos_pct}%) 'Tugagan' deb belgilangan. "
                    f"Rasmiy SIAT ML prognozi ({ml_b['expected_pct']:+.2f}%) bilan solishtirganda sun'iy tanqislik "
                    f"yoki narx oshirish oldidan zaxira ushlab qolish holatini tekshirish tavsiya etiladi."
                ),
                region_code="TSH",
                product_code=p_code,
                confidence_score=min(95.0, round(50.0 + oos_pct, 1)),
                factors_json={
                    "out_of_stock_stores": oos_cnt,
                    "total_stores": tot,
                    "out_of_stock_pct": oos_pct,
                    "ml_expected_pct": ml_b.get("expected_pct"),
                    "ml_model": ml_b.get("model_name"),
                },
                reopen_if_changed=True,
            )

    # 6. Potentially Misleading Discount Audits (Historical Was-Price Inflation)
    try:
        from app.services.fake_discount import get_committee_discount_audit_cases

        audit = get_committee_discount_audit_cases(window_days=30)
        for case in audit.get("cases", []):
            if case.get("status") != "potentially_misleading":
                continue
            m = case["metrics"]
            _upsert_alert(
                db,
                alert_key=f"fake_discount:{case['case_id']}",
                category="anomaly",
                severity="high" if m["discount_gap_pp"] < 18 else "critical",
                title_uz=(
                    f"Ehtimoliy chalg'ituvchi chegirma: {case['product_name']} "
                    f"(Reklama -{m['advertised_discount_pct']:.0f}% vs Haqiqiy {m['evidence_based_discount_pct']:+.1f}%)"
                ),
                message_uz=(
                    f"{case['retailer_name']} aksiyadan oldin narxni {m['lowest_prior_price']:,.0f} dan "
                    f"{m['advertised_prev_price']:,.0f} {case['currency']} ga oshirib, "
                    f"-{m['advertised_discount_pct']:.1f}% chegirma e'lon qilgan. "
                    f"30-kunlik eng past narxga nisbatan haqiqiy chegirma atigi {m['evidence_based_discount_pct']:+.1f}% "
                    f"(farq: {m['discount_gap_pp']:+.1f} f.p.)."
                ),
                region_code="TSH",
                product_code=case["case_id"],
                confidence_score=min(96.0, round(65.0 + m["discount_gap_pp"] * 1.3, 1)),
                factors_json={
                    "case_id": case["case_id"],
                    "observed_jump_pct": m["was_price_inflation_vs_low_pct"],
                    "advertised_discount_pct": m["advertised_discount_pct"],
                    "evidence_based_discount_pct": m["evidence_based_discount_pct"],
                    "discount_gap_pp": m["discount_gap_pp"],
                },
            )
    except Exception:
        pass

    db.commit()
    return list_committee_notifications(db, auto_sync=False)


def notify_on_store_stock_change(
    db: Session,
    store_id: int,
    product_code: str,
    in_stock: bool,
) -> dict[str, Any] | None:
    """
    Real-time hook called whenever a store owner marks a product out of stock (`in_stock=False`).
    Cross-checks live out-of-stock ratio across stores, recent price hikes at this store,
    and official SIAT ML expected inflation to fire an immediate Committee alert.
    """
    if in_stock:
        return None

    store = db.query(Store).filter(Store.id == store_id).first()
    prod = db.query(Product).filter(Product.code == product_code).first()
    if not store:
        return None

    all_sp = (
        db.query(StorePrice)
        .filter(StorePrice.product_code == product_code, StorePrice.is_near_expiry == False)
        .all()
    )
    total_stores = max(1, len(all_sp))
    oos_stores = sum(1 for sp in all_sp if not sp.in_stock)
    oos_pct = round((oos_stores / total_stores) * 100.0, 1)

    since_14d = datetime.utcnow().date() - timedelta(days=14)
    recent_hike = (
        db.query(PriceChangeEvent)
        .filter(
            PriceChangeEvent.store_id == store_id,
            PriceChangeEvent.product_code == product_code,
            PriceChangeEvent.event_date >= since_14d,
            PriceChangeEvent.pct_change >= 5.0,
        )
        .order_by(PriceChangeEvent.event_date.desc())
        .first()
    )

    ml_b = _get_ml_forecast_benchmark(product_code, "TSH")
    p_name = prod.name_uz if prod else product_code

    # Alert immediately if store recently hiked price OR out-of-stock spreads across stores
    has_hike = recent_hike is not None
    sev = "critical" if (has_hike or oos_pct >= 25.0) else "medium"
    score = round(min(96.0, 48.0 + oos_pct * 1.1 + (28.0 if has_hike else 0.0)), 1)

    hike_note = (
        f" Diqqat: ushbu do'kon oxirgi 14 kunda narxni +{recent_hike.pct_change}% ga oshirgan (zaxira ushlab qolish belgisi!)."
        if has_hike
        else ""
    )

    row = _upsert_alert(
        db,
        alert_key=f"stock_live:{store_id}:{product_code}",
        category="stock_alert",
        severity=sev,
        title_uz=f"Jonli zaxira o'zgarishi: {store.name} — {p_name} tugagan deb belgilandi",
        message_uz=(
            f"{store.name} ({store.district}) do'konida {p_name} 'Mavjud emas' holatiga o'tkazildi. "
            f"Shahar bo'yicha {oos_stores}/{total_stores} ({oos_pct}%) do'konda zaxira yo'q. "
            f"Rasmiy SIAT ML kutilmasi: {ml_b['expected_pct']:+.2f}%.{hike_note}"
        ),
        region_code="TSH",
        product_code=product_code,
        confidence_score=score,
        factors_json={
            "store_id": store_id,
            "store_name": store.name,
            "district": store.district,
            "out_of_stock_stores": oos_stores,
            "total_stores": total_stores,
            "out_of_stock_pct": oos_pct,
            "recent_price_hike_pct": recent_hike.pct_change if has_hike else 0.0,
            "ml_expected_pct": ml_b.get("expected_pct"),
            "ml_model": ml_b.get("model_name"),
        },
        reopen_if_changed=True,
    )
    row.is_read = False
    row.created_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return _serialize_notification(row)


def _serialize_notification(row: CommitteeNotification) -> dict[str, Any]:
    return {
        "id": row.id,
        "alert_key": row.alert_key,
        "category": row.category,
        "severity": row.severity,
        "title_uz": row.title_uz,
        "message_uz": row.message_uz,
        "region_code": row.region_code,
        "product_code": row.product_code,
        "confidence_score": row.confidence_score,
        "factors": row.factors_json or {},
        "is_read": bool(row.is_read),
        "acknowledged_at": row.acknowledged_at.isoformat() if row.acknowledged_at else None,
        "created_at": row.created_at.isoformat(),
    }


def list_committee_notifications(
    db: Session,
    *,
    category: str | None = None,
    unread_only: bool = False,
    auto_sync: bool = True,
) -> dict[str, Any]:
    if auto_sync:
        sync_committee_notifications(db)

    q = db.query(CommitteeNotification)
    all_rows = q.all()
    unread_count = sum(1 for r in all_rows if not r.is_read)
    critical_unread = sum(1 for r in all_rows if not r.is_read and r.severity == "critical")

    if category and category != "all":
        q = q.filter(CommitteeNotification.category == category)
    if unread_only:
        q = q.filter(CommitteeNotification.is_read == False)

    sev_rank = {"critical": 0, "high": 1, "medium": 2}
    rows = q.order_by(CommitteeNotification.created_at.desc()).all()
    rows.sort(key=lambda r: (bool(r.is_read), sev_rank.get(r.severity, 3), -r.created_at.timestamp()))

    return {
        "total": len(all_rows),
        "unread_count": unread_count,
        "critical_unread_count": critical_unread,
        "counts_by_category": {
            "cartel": sum(1 for r in all_rows if r.category == "cartel"),
            "anomaly": sum(1 for r in all_rows if r.category == "anomaly"),
            "stock_alert": sum(1 for r in all_rows if r.category == "stock_alert"),
            "ml_forecast": sum(1 for r in all_rows if r.category == "ml_forecast"),
        },
        "notifications": [_serialize_notification(r) for r in rows],
    }
