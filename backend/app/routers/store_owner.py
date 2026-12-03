import math
from datetime import datetime, date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import HONEST_PRICE_THRESHOLD
from app.database import get_db
from app.models import Store, StorePrice, Complaint, ComplaintMessage, Product, SearchEvent, Notification
from app.services.privacy import save_sanitized_photo
from app.services.escalation import (
    count_store_complaints_30d,
    sync_overdue_complaints,
    recalculate_store_rating,
    get_store_rating_breakdown,
    RATING_PENALTY_STATUSES,
)

router = APIRouter(prefix="/api/store", tags=["Store Owner"])


@router.get("/{store_id}/dashboard")
def get_store_dashboard(store_id: int, db: Session = Depends(get_db)):
    sync_overdue_complaints(db)
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    recalculate_store_rating(db, store.id)
    db.commit()

    open_count = (
        db.query(Complaint)
        .filter(Complaint.store_id == store.id, Complaint.status == "open_store")
        .count()
    )
    resolved_count = (
        db.query(Complaint)
        .filter(
            Complaint.store_id == store.id,
            Complaint.status.in_(("resolved_by_store", "cancelled_by_agreement")),
        )
        .count()
    )
    count_30d = count_store_complaints_30d(db, store.id)
    recovery = get_store_rating_breakdown(db, store.id)

    return {
        "store": {
            "id": store.id,
            "name": store.name,
            "llc_name": store.llc_name,
            "tax_id": store.tax_id,
            "district": store.district,
            "address": store.address,
            "honest_rating": store.honest_rating,
            "is_honest_price": store.honest_rating >= HONEST_PRICE_THRESHOLD,
        },
        "kpis": {
            "honest_rating": store.honest_rating,
            "app_views": store.app_views,
            "app_purchases": store.app_purchases,
            "open_complaints": open_count,
            "resolved_complaints": resolved_count,
            "complaints_30d": count_30d,
            "rating_formula_uz": (
                "Reyting = 100 - (Qo'mitaga o'tgan shikoyatlarning 30 kunlik so'nuvchi jarimasi) + (har 7 shikoyatsiz kun uchun +2 ball). "
                "3 kun ichida hal qilingan shikoyatlar reytingni tushirmaydi."
            ),
        },
        "rating_recovery": recovery,
    }


class SimulateCleanDaysRequest(BaseModel):
    days: int = 7


@router.post("/{store_id}/rating/simulate-clean-days")
def simulate_clean_days(store_id: int, payload: SimulateCleanDaysRequest, db: Session = Depends(get_db)):
    """
    Demo helper: simulates N consecutive complaint-free days passing for this store,
    aging past Committee-escalated complaints (30-day decay) and advancing the 7-day clean streak bonus.
    """
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    days = max(1, min(30, int(payload.days)))
    old_rating = store.honest_rating

    # Age past Committee-escalated complaints by `days` to simulate N clean days without new escalations
    past_cases = (
        db.query(Complaint)
        .filter(
            Complaint.store_id == store_id,
            Complaint.status.in_(RATING_PENALTY_STATUSES),
        )
        .all()
    )
    delta = timedelta(days=days)
    for c in past_cases:
        c.created_at = c.created_at - delta
        if c.decided_at:
            c.decided_at = c.decided_at - delta

    new_rating = recalculate_store_rating(db, store_id)
    breakdown = get_store_rating_breakdown(db, store_id)
    db.commit()

    gain = new_rating - old_rating
    badge_msg = (
        " Tabriklaymiz — 'Adolatli narx' (80+) belgisi tiklandi!"
        if old_rating < HONEST_PRICE_THRESHOLD <= new_rating
        else ""
    )
    return {
        "days_simulated": days,
        "old_rating": old_rating,
        "new_rating": new_rating,
        "gain": gain,
        "rating_recovery": breakdown,
        "message_uz": (
            f"Demo: +{days} shikoyatsiz kun simulyatsiya qilindi. "
            f"Reyting {old_rating} → {new_rating} (+{max(0, gain)} ball, seriya: {breakdown['clean_days_streak']} kun).{badge_msg}"
        ),
    }


@router.get("/{store_id}/complaints")
def get_store_private_inbox(store_id: int, db: Session = Depends(get_db)):
    """
    Private 3-day mediation inbox for the store host.
    PRIVACY RULE: Never reveal complainant's name, phone, or user_id — always 'Anonim iste'molchi'.
    """
    sync_overdue_complaints(db)
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    products_map = {p.code: p.name_uz for p in db.query(Product).all()}
    complaints = (
        db.query(Complaint)
        .filter(Complaint.store_id == store.id)
        .order_by(Complaint.created_at.desc())
        .limit(20)
        .all()
    )
    now = datetime.utcnow()

    result = []
    for c in complaints:
        remaining_sec = max(0, int((c.store_deadline_at - now).total_seconds()))
        msgs = (
            db.query(ComplaintMessage)
            .filter(ComplaintMessage.complaint_id == c.id)
            .order_by(ComplaintMessage.created_at.asc())
            .all()
        )
        result.append(
            {
                "id": c.id,
                "complainant_label": "Anonim iste'molchi (shaxsi himoyalangan)",
                "receipt_code": c.receipt_code,
                "product_code": c.product_code,
                "product_name_uz": products_map.get(c.product_code, c.product_code or ""),
                "complaint_type": c.complaint_type,
                "description_text": c.description_text,
                "voice_audio_url": c.voice_audio_url,
                "photo_urls": c.photo_urls,
                "ai_discount_status": c.ai_discount_status,
                "ai_expiry_status": c.ai_expiry_status,
                "ai_findings": c.ai_findings,
                "ai_risk_score": c.ai_risk_score,
                "ai_summary_uz": c.ai_summary_uz,
                "status": c.status,
                "is_escalated": c.is_escalated,
                "escalation_reasons": c.escalation_reasons,
                "store_deadline_at": c.store_deadline_at.isoformat(),
                "remaining_seconds": remaining_sec,
                "store_resolution_note": c.store_resolution_note,
                "store_resolution_photo_url": c.store_resolution_photo_url,
                "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
                "messages": [
                    {
                        "id": m.id,
                        "sender_role": m.sender_role,
                        "sender_label": "Anonim iste'molchi" if m.sender_role == "consumer" else "Siz (Do'kon vakili)",
                        "message_uz": m.message_uz,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in msgs
                ],
                "created_at": c.created_at.isoformat(),
            }
        )
    return result


class StoreChatRequest(BaseModel):
    message_uz: str


@router.post("/{store_id}/complaints/{complaint_id}/messages")
def send_store_chat_message(
    store_id: int,
    complaint_id: int,
    payload: StoreChatRequest,
    db: Session = Depends(get_db),
):
    c = (
        db.query(Complaint)
        .filter(Complaint.id == complaint_id, Complaint.store_id == store_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Murojaat topilmadi")
    text = payload.message_uz.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Xabar matni bo'sh bo'lishi mumkin emas")

    msg = ComplaintMessage(complaint_id=c.id, sender_role="store", message_uz=text)
    db.add(msg)
    store = db.query(Store).filter(Store.id == store_id).first()
    db.add(
        Notification(
            user_id=c.user_id,
            role_target="consumer",
            message_uz=f"{store.name if store else 'Do\'kon'} #{c.id} anonim chatda javob yozdi: {text}",
        )
    )
    db.commit()
    db.refresh(msg)
    return {
        "id": msg.id,
        "sender_role": msg.sender_role,
        "sender_label": "Siz (Do'kon vakili)",
        "message_uz": msg.message_uz,
        "created_at": msg.created_at.isoformat(),
    }


@router.post("/{store_id}/complaints/{complaint_id}/resolve")
async def resolve_complaint_by_store(
    store_id: int,
    complaint_id: int,
    note: str = Form("Rasta narxi yangilandi, xaridorga chegirma/qaytarim taklif qilindi."),
    photo: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
):
    c = (
        db.query(Complaint)
        .filter(Complaint.id == complaint_id, Complaint.store_id == store_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Murojaat topilmadi")

    if photo is not None:
        raw = await photo.read()
        photo_url = save_sanitized_photo(raw, prefix="resolved") if raw else "/uploads/seed/store_fixed_tag.png"
    else:
        photo_url = "/uploads/seed/store_fixed_tag.png"

    c.store_resolution_note = note.strip()
    c.store_resolution_photo_url = photo_url
    c.resolved_at = datetime.utcnow()
    c.status = "resolved_by_store"

    db.add(
        ComplaintMessage(
            complaint_id=c.id,
            sender_role="store",
            message_uz=f"Do'kon yechim yubordi: {c.store_resolution_note}. Agar rozi bo'lsangiz, shikoyatni bekor qilishingiz mumkin.",
        )
    )

    statutory_reasons = [r for r in (c.escalation_reasons or []) if r in ("repeat_offence_30d", "safety_expired_food")]
    if not statutory_reasons:
        c.is_escalated = False
        c.escalation_reasons = []

    store = db.query(Store).filter(Store.id == store_id).first()
    recalculate_store_rating(db, store_id)

    db.add(
        Notification(
            user_id=c.user_id,
            role_target="consumer",
            message_uz=(
                f"{store.name if store else 'Do\'kon'} #{c.id} murojaatingiz bo'yicha yechim yubordi. "
                f"Kelishsangiz, 'Murojaatlarim' bo'limida shikoyatni bekor qilishingiz mumkin."
            ),
        )
    )
    db.commit()

    return {
        "complaint_id": c.id,
        "status": c.status,
        "is_escalated": c.is_escalated,
        "escalation_reasons": c.escalation_reasons,
        "store_resolution_photo_url": c.store_resolution_photo_url,
        "message_uz": (
            "Yechim yuborildi va anonim iste'molchi xabardor qilindi. "
            "Iste'molchi rozi bo'lib shikoyatni bekor qilsa, hech qanday chora ko'rilmaydi."
        ),
    }


def _do_simulate_3d(store_id: int, complaint_id: int, db: Session):
    c = (
        db.query(Complaint)
        .filter(Complaint.id == complaint_id, Complaint.store_id == store_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Murojaat topilmadi")

    c.store_deadline_at = datetime.utcnow() - timedelta(minutes=5)
    reasons = list(c.escalation_reasons or [])
    if "sla_timeout_3d" not in reasons:
        reasons.append("sla_timeout_3d")
    c.escalation_reasons = reasons
    c.is_escalated = True
    c.status = "escalated"

    recalculate_store_rating(db, store_id)
    db.commit()

    return {
        "complaint_id": c.id,
        "status": c.status,
        "is_escalated": c.is_escalated,
        "escalation_reasons": c.escalation_reasons,
        "message_uz": "Demo: 3 kun ichida kelishuv bo'lmadi. Murojaat Raqobat qo'mitasi va Biznes-ombudsmanga yuborildi.",
    }


@router.post("/{store_id}/complaints/{complaint_id}/simulate-3d")
def simulate_3d_passed(store_id: int, complaint_id: int, db: Session = Depends(get_db)):
    return _do_simulate_3d(store_id, complaint_id, db)


@router.post("/{store_id}/complaints/{complaint_id}/simulate-24h")
def simulate_24h_alias(store_id: int, complaint_id: int, db: Session = Depends(get_db)):
    return _do_simulate_3d(store_id, complaint_id, db)


@router.get("/{store_id}/expiry-items")
def get_expiry_assistant_items(store_id: int, db: Session = Depends(get_db)):
    today = date.today()
    limit_date = today + timedelta(days=3)
    products_map = {p.code: p for p in db.query(Product).all()}

    items = (
        db.query(StorePrice)
        .filter(
            StorePrice.store_id == store_id,
            StorePrice.is_near_expiry == True,
            StorePrice.expires_at != None,
            StorePrice.expires_at <= limit_date,
        )
        .order_by(StorePrice.expires_at.asc())
        .all()
    )

    return [
        {
            "id": it.id,
            "product_code": it.product_code,
            "item_label_uz": it.item_label_uz or products_map[it.product_code].name_uz,
            "icon": products_map[it.product_code].icon if it.product_code in products_map else "📦",
            "regular_price_uzs": it.regular_price_uzs,
            "discount_percent": it.discount_percent,
            "discounted_price_uzs": it.discounted_price_uzs,
            "expires_at": it.expires_at.isoformat(),
            "days_left": (it.expires_at - today).days,
            "is_listed_on_feed": it.discount_percent > 0,
        }
        for it in items
    ]


class PutOnDiscountRequest(BaseModel):
    discount_percent: int = 40


@router.post("/{store_id}/expiry-items/{item_id}/discount")
def put_expiry_item_on_discount(
    store_id: int,
    item_id: int,
    payload: PutOnDiscountRequest,
    db: Session = Depends(get_db),
):
    item = (
        db.query(StorePrice)
        .filter(StorePrice.id == item_id, StorePrice.store_id == store_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    pct = max(10, min(70, payload.discount_percent))
    item.discount_percent = pct
    item.discounted_price_uzs = int(round((item.regular_price_uzs * (100 - pct) / 100.0) / 50.0) * 50)
    item.updated_at = datetime.utcnow()
    db.commit()

    return {
        "id": item.id,
        "item_label_uz": item.item_label_uz,
        "discount_percent": item.discount_percent,
        "discounted_price_uzs": item.discounted_price_uzs,
        "message_uz": f"'{item.item_label_uz}' -{pct}% chegirma bilan iste'molchilarning 'Muddati yaqin' bo'limiga chiqarildi!",
    }


@router.get("/{store_id}/demand-insights")
def get_store_demand_insights(store_id: int, db: Session = Depends(get_db)):
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    products_map = {p.code: p for p in db.query(Product).all()}
    events = (
        db.query(SearchEvent)
        .filter(SearchEvent.district == store.district)
        .order_by(SearchEvent.pct_change_7d.desc())
        .all()
    )
    if not events:
        events = db.query(SearchEvent).order_by(SearchEvent.pct_change_7d.desc()).all()

    signals = []
    for ev in events:
        prod = products_map.get(ev.product_code)
        if not prod:
            continue
        if ev.pct_change_7d >= 10:
            action_uz = f"Hududingizda {prod.name_uz.lower()}ga talab +{ev.pct_change_7d:.0f}%, zaxirani oshiring."
            level = "high"
        elif ev.pct_change_7d >= 5:
            action_uz = f"{prod.name_uz} bo'yicha qidiruvlar +{ev.pct_change_7d:.0f}% o'sdi, qoldiqni tekshiring."
            level = "medium"
        else:
            action_uz = f"{prod.name_uz} bo'yicha talab barqaror."
            level = "stable"

        signals.append(
            {
                "product_code": prod.code,
                "product_name_uz": prod.name_uz,
                "icon": prod.icon,
                "search_queries_7d": ev.query_count,
                "demand_change_pct_7d": ev.pct_change_7d,
                "level": level,
                "stock_signal_uz": action_uz,
            }
        )

    return {
        "district": store.district,
        "anti_collusion_notice_uz": (
            "Raqobat qonunchiligi talabi: ushbu bo'limda raqobatchilar narxlari va narx tavsiyalari "
            "HECH QACHON ko'rsatilmaydi — faqat hududiy talab va zaxira signallari taqdim etiladi."
        ),
        "signals": signals,
    }


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return 2 * r * math.asin(math.sqrt(a))


@router.get("/{store_id}/pricing")
def get_store_pricing_intelligence(store_id: int, db: Session = Depends(get_db)):
    """
    Returns Store Owner pricing table & simulator inputs:
    - My price vs Market average vs Recommended Fair Price (optimal under elasticity = -6)
    - Nearby competitors' prices for each product (for simulator markers & comparison)
    """
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    products = db.query(Product).all()
    all_stores = db.query(Store).all()
    all_prices = db.query(StorePrice).filter(StorePrice.is_near_expiry == False).all()

    price_by_store_prod = {(sp.store_id, sp.product_code): sp for sp in all_prices}

    # Find nearby competitor stores within 2 km (excluding self)
    nearby_competitors = []
    for other in all_stores:
        if other.id == store.id:
            continue
        d = _haversine_km(store.lat, store.lon, other.lat, other.lon)
        if d <= 2.2:
            nearby_competitors.append((other, round(d, 2)))
    nearby_competitors.sort(key=lambda x: x[1])
    nearby_competitors = nearby_competitors[:6]

    baseline_daily_units = {
        "milk": 95,
        "bread": 180,
        "sugar": 70,
        "beef": 28,
        "eggs": 85,
        "oil": 52,
        "flour": 60,
        "rice": 55,
    }

    rows = []
    for p in products:
        my_sp = price_by_store_prod.get((store.id, p.code))
        if not my_sp:
            continue

        market_vals = [
            price_by_store_prod[(s.id, p.code)].discounted_price_uzs
            for s in all_stores
            if (s.id, p.code) in price_by_store_prod
        ]
        market_avg = int(round(sum(market_vals) / len(market_vals) / 50.0) * 50) if market_vals else my_sp.discounted_price_uzs
        unit_cost = int(round((market_avg * 0.80) / 50.0) * 50)

        # Soliq Price Integrity Rule:
        # Base regular_price_uzs comes strictly from Soliq fiscal cash-register data (READ-ONLY).
        # Store owners can ONLY add/adjust a discount % (0%..40%) — never change the Soliq base price!
        soliq_base_price = my_sp.regular_price_uzs
        current_discount_pct = my_sp.discount_percent
        my_effective_price = my_sp.discounted_price_uzs

        # Optimal fair price under constant elasticity E = -6: P* = C * (6/5) = 1.2 * C
        best_fair_price = int(round((unit_cost * (6.0 / 5.0)) / 50.0) * 50)
        target_price = min(soliq_base_price, best_fair_price, int(round((market_avg * 0.98) / 50.0) * 50))
        recommended_discount_pct = (
            max(0, min(30, int(round(((soliq_base_price - target_price) / soliq_base_price) * 100.0))))
            if soliq_base_price > 0
            else 0
        )
        recommended_effective_price = int(
            round((soliq_base_price * (100 - recommended_discount_pct) / 100.0) / 50.0) * 50
        )
        best_fair_discount_pct = (
            max(0, min(30, int(round(((soliq_base_price - min(soliq_base_price, best_fair_price)) / soliq_base_price) * 100.0))))
            if soliq_base_price > 0
            else 0
        )

        competitor_markers = []
        for comp, dist_km in nearby_competitors:
            csp = price_by_store_prod.get((comp.id, p.code))
            if csp:
                competitor_markers.append(
                    {
                        "store_id": comp.id,
                        "store_name": comp.name,
                        "distance_km": dist_km,
                        "honest_rating": comp.honest_rating,
                        "price_uzs": csp.discounted_price_uzs,
                        "discount_percent": csp.discount_percent,
                    }
                )
        competitor_markers.sort(key=lambda x: x["price_uzs"])

        diff_pct = round(((my_effective_price - market_avg) / market_avg) * 100.0, 1) if market_avg else 0.0

        rows.append(
            {
                "store_price_id": my_sp.id,
                "product_code": p.code,
                "product_name_uz": p.name_uz,
                "unit_uz": p.unit_uz,
                "icon": p.icon,
                "soliq_base_price_uzs": soliq_base_price,
                "my_regular_price_uzs": soliq_base_price,
                "discount_percent": current_discount_pct,
                "my_price_uzs": my_effective_price,
                "in_stock": bool(my_sp.in_stock),
                "market_avg_uzs": market_avg,
                "unit_cost_uzs": unit_cost,
                "recommended_discount_percent": recommended_discount_pct,
                "recommended_price_uzs": recommended_effective_price,
                "best_fair_discount_percent": best_fair_discount_pct,
                "best_fair_price_uzs": int(round((soliq_base_price * (100 - best_fair_discount_pct) / 100.0) / 50.0) * 50),
                "diff_vs_market_pct": diff_pct,
                "baseline_daily_units": baseline_daily_units.get(p.code, 60),
                "elasticity": -6,
                "max_discount_percent": 30,
                "slider_min_uzs": int(round((soliq_base_price * 0.70) / 50.0) * 50),
                "slider_max_uzs": soliq_base_price,
                "competitors": competitor_markers,
            }
        )

    return {
        "store_id": store.id,
        "store_name": store.name,
        "elasticity": -6,
        "soliq_price_policy_uz": (
            "Asosiy narxlar Soliq fiskal tizimidan avtomatik olinadi va o'zgartirilmaydi. "
            "Do'kon faqat chegirma (%) qo'shishi mumkin — shu sabab Soliq, do'kon va Mizan AI narxlari har doim bir xil bo'ladi."
        ),
        "items": rows,
    }


class ApplyDiscountRequest(BaseModel):
    product_code: str
    discount_percent: int


@router.post("/{store_id}/pricing/apply")
def apply_single_discount(store_id: int, payload: ApplyDiscountRequest, db: Session = Depends(get_db)):
    """
    Applies a discount % ONLY. Never mutates Soliq's `regular_price_uzs`.
    """
    sp = (
        db.query(StorePrice)
        .filter(
            StorePrice.store_id == store_id,
            StorePrice.product_code == payload.product_code,
            StorePrice.is_near_expiry == False,
        )
        .first()
    )
    if not sp:
        raise HTTPException(status_code=404, detail="Mahsulot narxi topilmadi")

    pct = max(0, min(50, int(payload.discount_percent)))
    # NEVER change sp.regular_price_uzs (locked to Soliq fiscal base price!)
    sp.discount_percent = pct
    sp.discounted_price_uzs = int(round((sp.regular_price_uzs * (100 - pct) / 100.0) / 50.0) * 50)
    sp.updated_at = datetime.utcnow()
    db.commit()
    return {
        "product_code": sp.product_code,
        "soliq_base_price_uzs": sp.regular_price_uzs,
        "discount_percent": sp.discount_percent,
        "new_price_uzs": sp.discounted_price_uzs,
        "message_uz": (
            f"Soliq asosiy narxi ({sp.regular_price_uzs:,} so'm) o'zgarmadi; "
            f"-{pct}% chegirma qo'llanildi → sotuv narxi: {sp.discounted_price_uzs:,} so'm!"
        ),
    }


class ToggleStockRequest(BaseModel):
    product_code: str
    in_stock: bool


@router.post("/{store_id}/pricing/availability")
def toggle_product_availability(store_id: int, payload: ToggleStockRequest, db: Session = Depends(get_db)):
    """Allows the store owner to mark a product as in stock (Bor) or out of stock (Tugagan)."""
    rows = (
        db.query(StorePrice)
        .filter(
            StorePrice.store_id == store_id,
            StorePrice.product_code == payload.product_code,
            StorePrice.is_near_expiry == False,
        )
        .all()
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    for sp in rows:
        sp.in_stock = bool(payload.in_stock)
        sp.updated_at = datetime.utcnow()
    db.commit()

    # Live Competition Committee stock-withholding monitor
    committee_alert = None
    if not payload.in_stock:
        try:
            from app.services.committee_notifications import notify_on_store_stock_change

            committee_alert = notify_on_store_stock_change(
                db,
                store_id=store_id,
                product_code=payload.product_code,
                in_stock=False,
            )
        except Exception:
            committee_alert = None

    prod = db.query(Product).filter(Product.code == payload.product_code).first()
    p_name = prod.name_uz if prod else payload.product_code
    msg = (
        f"{p_name}: do'konda mavjud (Bor) deb belgilandi — iste'molchilarga ko'rinadi."
        if payload.in_stock
        else f"{p_name}: tugagan (Mavjud emas) deb belgilandi — iste'molchilar savatidan yashirildi."
    )
    return {
        "product_code": payload.product_code,
        "in_stock": bool(payload.in_stock),
        "committee_notified": committee_alert is not None,
        "message_uz": msg,
    }


@router.post("/{store_id}/pricing/apply-all")
def apply_all_recommended_discounts(store_id: int, db: Session = Depends(get_db)):
    """Applies recommended fair discount % across all items while keeping Soliq base prices locked."""
    pricing = get_store_pricing_intelligence(store_id, db)
    updated_count = 0
    for item in pricing["items"]:
        sp = db.query(StorePrice).filter(StorePrice.id == item["store_price_id"]).first()
        if sp:
            pct = item["recommended_discount_percent"]
            sp.discount_percent = pct
            sp.discounted_price_uzs = int(round((sp.regular_price_uzs * (100 - pct) / 100.0) / 50.0) * 50)
            sp.updated_at = datetime.utcnow()
            updated_count += 1
    db.commit()
    return {
        "updated_count": updated_count,
        "message_uz": f"Barcha {updated_count} ta mahsulot uchun tavsiya etilgan chegirmalar (%) qo'llanildi (Soliq asosiy narxlari o'zgarmadi)!",
    }
