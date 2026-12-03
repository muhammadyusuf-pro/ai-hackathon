from collections import defaultdict
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import require_inspector_key
from app.database import get_db
from app.models import (
    Complaint,
    ComplaintMessage,
    Store,
    User,
    Product,
    Region,
    ShortageAlert,
    Notification,
    CommitteeNotification,
)
from app.services.escalation import (
    sync_overdue_complaints,
    count_store_complaints_30d,
    recalculate_store_rating,
)
from app.services.analytics import compute_analytics_overview
from app.services.committee_notifications import (
    list_committee_notifications,
    sync_committee_notifications,
)
from app.services.fake_discount import (
    analyze_discount_authenticity,
    get_committee_discount_audit_cases,
)

router = APIRouter(
    prefix="/api/inspector",
    tags=["Committee Inspector"],
    dependencies=[Depends(require_inspector_key)],
)


@router.get("/cases")
def list_escalated_cases(db: Session = Depends(get_db)):
    """
    Returns ESCALATED cases ONLY, ranked by (ai_risk_score * complainant trust weight).
    """
    sync_overdue_complaints(db)
    cases = (
        db.query(Complaint)
        .filter(Complaint.is_escalated == True, Complaint.status != "cancelled_by_agreement")
        .order_by(Complaint.created_at.desc())
        .all()
    )
    stores_map = {s.id: s for s in db.query(Store).all()}
    users_map = {u.id: u for u in db.query(User).all()}
    products_map = {p.code: p.name_uz for p in db.query(Product).all()}

    items = []
    for c in cases:
        st = stores_map.get(c.store_id)
        usr = users_map.get(c.user_id)
        trust = usr.trust_score if usr else 70
        # Weighted priority: lower user trust score ranks complaints lower
        priority_score = round(c.ai_risk_score * (0.5 + 0.5 * (trust / 100.0)), 1)
        items.append(
            {
                "id": c.id,
                "store_id": c.store_id,
                "store_name": st.name if st else "",
                "llc_name": st.llc_name if st else "",
                "tax_id": st.tax_id if st else "",
                "district": st.district if st else "",
                "product_name_uz": products_map.get(c.product_code, c.product_code or ""),
                "complaint_type": c.complaint_type,
                "ai_risk_score": c.ai_risk_score,
                "complainant_trust_score": trust,
                "priority_score": priority_score,
                "escalation_reasons": c.escalation_reasons or [],
                "status": c.status,
                "inspector_decision": c.inspector_decision,
                "ai_summary_uz": c.ai_summary_uz,
                "store_complaints_30d": count_store_complaints_30d(db, c.store_id),
                "created_at": c.created_at.isoformat(),
            }
        )

    # Pending inspector action first, then highest priority score
    items.sort(key=lambda x: (x["inspector_decision"] is not None, -x["priority_score"], x["created_at"]))
    return {
        "legal_disclaimer_uz": (
            "Qonuniy eslatma: Sun'iy intellekt hech qachon jazo yoki jarima qo'llamaydi. "
            "Barcha qarorlar qonun asosida Qo'mita inspektori tomonidan qabul qilinadi."
        ),
        "total_escalated": len(items),
        "cases": items,
    }


@router.get("/cases/{complaint_id}")
def get_case_evidence_package(complaint_id: int, db: Session = Depends(get_db)):
    sync_overdue_complaints(db)
    c = db.query(Complaint).filter(Complaint.id == complaint_id, Complaint.is_escalated == True).first()
    if not c:
        raise HTTPException(status_code=404, detail="Eskalatsiya qilingan ish topilmadi")

    st = db.query(Store).filter(Store.id == c.store_id).first()
    usr = db.query(User).filter(User.id == c.user_id).first()
    prod = db.query(Product).filter(Product.code == c.product_code).first()

    # Build 30-day store complaint history chart series (grouped into 5-day buckets or daily)
    now = datetime.utcnow()
    since_30d = now - timedelta(days=29)
    hist_rows = (
        db.query(Complaint)
        .filter(Complaint.store_id == c.store_id, Complaint.created_at >= since_30d)
        .all()
    )
    by_day = defaultdict(int)
    for hr in hist_rows:
        by_day[hr.created_at.date().isoformat()] += 1

    history_30d = []
    for offset in range(29, -1, -1):
        d = (now - timedelta(days=offset)).date()
        history_30d.append({"date": d.strftime("%d.%m"), "count": by_day.get(d.isoformat(), 0)})

    chat_msgs = (
        db.query(ComplaintMessage)
        .filter(ComplaintMessage.complaint_id == c.id)
        .order_by(ComplaintMessage.created_at.asc())
        .all()
    )

    return {
        "legal_disclaimer_uz": (
            "Sun'iy intellekt faqat dalillarni tahlil qiladi va xavf ballini hisoblaydi. "
            "3 kunlik do'kon bilan kelishuv amalga oshmagan yoki xavfsizlik/takroriy buzilish holatlarida "
            "yakuniy qaror qonunchilik asosida Raqobat qo'mitasi inspektori / Biznes-ombudsman tomonidan qabul qilinadi."
        ),
        "case": {
            "id": c.id,
            "created_at": c.created_at.isoformat(),
            "status": c.status,
            "complaint_type": c.complaint_type,
            "product_name_uz": prod.name_uz if prod else (c.product_code or ""),
            "description_text": c.description_text,
            "voice_audio_url": c.voice_audio_url,
            "photo_urls": c.photo_urls,
            "has_receipt": c.has_receipt,
            "receipt_code": c.receipt_code,
            "lat": c.lat,
            "lon": c.lon,
            "ai_discount_status": c.ai_discount_status,
            "ai_expiry_status": c.ai_expiry_status,
            "ai_findings": c.ai_findings,
            "ai_risk_score": c.ai_risk_score,
            "ai_summary_uz": c.ai_summary_uz,
            "escalation_reasons": c.escalation_reasons or [],
            "store_resolution_note": c.store_resolution_note,
            "store_resolution_photo_url": c.store_resolution_photo_url,
            "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
            "inspector_decision": c.inspector_decision,
            "inspector_note": c.inspector_note,
            "decided_at": c.decided_at.isoformat() if c.decided_at else None,
            "chat_messages": [
                {
                    "id": m.id,
                    "sender_role": m.sender_role,
                    "sender_label": "Anonim iste'molchi" if m.sender_role == "consumer" else "Do'kon vakili",
                    "message_uz": m.message_uz,
                    "created_at": m.created_at.isoformat(),
                }
                for m in chat_msgs
            ],
        },
        "store": {
            "id": st.id,
            "name": st.name,
            "llc_name": st.llc_name,
            "tax_id": st.tax_id,
            "district": st.district,
            "address": st.address,
            "honest_rating": st.honest_rating,
            "complaints_30d": len(hist_rows),
        },
        "complainant": {
            "anonymized_id": f"USER-{usr.id:04d}" if usr else "ANON",
            "trust_score": usr.trust_score if usr else 70,
        },
        "store_history_30d": history_30d,
    }


class InspectorDecisionRequest(BaseModel):
    decision: str  # warning_sent | inspection_scheduled | closed_unfounded
    note: str = ""


@router.post("/cases/{complaint_id}/decision")
def apply_inspector_decision(
    complaint_id: int,
    payload: InspectorDecisionRequest,
    db: Session = Depends(get_db),
):
    allowed = ("warning_sent", "inspection_scheduled", "closed_unfounded")
    if payload.decision not in allowed:
        raise HTTPException(status_code=400, detail=f"Qaror faqat {allowed} dan biri bo'lishi mumkin.")

    c = db.query(Complaint).filter(Complaint.id == complaint_id, Complaint.is_escalated == True).first()
    if not c:
        raise HTTPException(status_code=404, detail="Ish topilmadi")

    c.inspector_decision = payload.decision
    c.status = payload.decision
    c.inspector_note = payload.note.strip() or {
        "warning_sent": "Do'konga rasmiy ogohlantirish xati yuborildi.",
        "inspection_scheduled": "Qonun asosida joyida tekshiruv tayinlandi.",
        "closed_unfounded": "Dalillar tasdiqlanmadi, ish asossiz deb yopildi.",
    }[payload.decision]
    c.decided_at = datetime.utcnow()

    # Anti-abuse: if closed as unfounded, reduce complainant's trust score
    trust_delta = 0
    if payload.decision == "closed_unfounded":
        usr = db.query(User).filter(User.id == c.user_id).first()
        if usr:
            usr.trust_score = max(10, usr.trust_score - 15)
            trust_delta = -15

    recalculate_store_rating(db, c.store_id)

    db.add(
        Notification(
            user_id=c.user_id,
            role_target="consumer",
            message_uz=f"Qo'mita inspektori #{c.id} murojaatingiz bo'yicha qaror qabul qildi: {c.inspector_note}",
        )
    )
    db.commit()

    return {
        "complaint_id": c.id,
        "decision": c.inspector_decision,
        "inspector_note": c.inspector_note,
        "complainant_trust_delta": trust_delta,
        "message_uz": f"Inspektor qarori rasmiylashtirildi: {c.inspector_note}",
    }


@router.get("/analytics/overview")
def get_inspector_analytics(db: Session = Depends(get_db)):
    overview = compute_analytics_overview(db)
    sync_committee_notifications(db, overview=overview)
    return overview


@router.get("/notifications")
def get_committee_notifications(
    category: str | None = None,
    unread_only: bool = False,
    db: Session = Depends(get_db),
):
    """Returns deduplicated real-time Committee alerts (cartels, anomalies, stock shifts, ML forecasts)."""
    return list_committee_notifications(
        db,
        category=category,
        unread_only=unread_only,
        auto_sync=True,
    )


@router.post("/notifications/{notif_id}/read")
def mark_committee_notification_read(notif_id: int, db: Session = Depends(get_db)):
    row = db.query(CommitteeNotification).filter(CommitteeNotification.id == notif_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Bildirishnoma topilmadi")
    row.is_read = True
    row.acknowledged_at = datetime.utcnow()
    db.commit()
    return {"id": row.id, "is_read": True, "message_uz": "Bildirishnoma tasdiqlandi va o'qilgan deb belgilandi."}


@router.post("/notifications/read-all")
def mark_all_committee_notifications_read(db: Session = Depends(get_db)):
    now = datetime.utcnow()
    updated = (
        db.query(CommitteeNotification)
        .filter(CommitteeNotification.is_read == False)
        .update({"is_read": True, "acknowledged_at": now})
    )
    db.commit()
    return {"updated_count": updated, "message_uz": f"Barcha {updated} ta bildirishnoma o'qilgan deb belgilandi."}


@router.get("/discount-audit")
def get_inspector_discount_audit(window_days: int = 30):
    """
    Returns evidence-based historical price discount audits for Competition Committee inspectors.
    `window_days` is a configurable analytical reference window (default 30 days).
    """
    return get_committee_discount_audit_cases(window_days=window_days)


@router.get("/analytics/export-csv")
def export_regional_prices_csv(db: Session = Depends(get_db)):
    """Open-data CSV export inspired by narx.stat.uz."""
    overview = compute_analytics_overview(db)
    lines = ["region_code,region_name,anomaly_score,product_code,product_name,min_uzs,avg_uzs,max_uzs,pct_change_30d,cheapest_store"]
    for rg in overview["anomaly_regions"]:
        for p in rg["products"]:
            safe_store = p["cheapest_store_name"].replace(",", " ")
            lines.append(
                f"{rg['code']},{rg['name_uz']},{rg['anomaly_score']},{p['product_code']},{p['product_name_uz']},"
                f"{p['min_price_uzs']},{p['avg_price_uzs']},{p['max_price_uzs']},{p['pct_change_30d']},{safe_store}"
            )
    return PlainTextResponse("\n".join(lines), media_type="text/csv")


class ShortageAlertRequest(BaseModel):
    region_code: str
    product_code: str


@router.post("/analytics/shortage-alert")
def send_shortage_alert_to_suppliers(payload: ShortageAlertRequest, db: Session = Depends(get_db)):
    """
    Sends ONLY demand/shortage information to suppliers — NEVER shares prices.
    """
    rg = db.query(Region).filter(Region.code == payload.region_code).first()
    prod = db.query(Product).filter(Product.code == payload.product_code).first()
    if not rg or not prod:
        raise HTTPException(status_code=404, detail="Hudud yoki mahsulot topilmadi")

    signal_text = (
        f"Ta'minotchilar uchun tanqislik xabari: {rg.name_uz} hududida {prod.name_uz} "
        f"mahsulotiga yuqori talab va zaxira tanqisligi qayd etildi. "
        f"Hududga qo'shimcha yetkazib berish hajmini yo'naltirish tavsiya etiladi. "
        f"[Raqobat kafolati: hech qanday narx ma'lumoti ulashilmadi.]"
    )
    alert = ShortageAlert(
        region_code=rg.code,
        product_code=prod.code,
        demand_signal_uz=signal_text,
        sent_by="Qo'mita inspektori",
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)

    return {
        "id": alert.id,
        "region_name_uz": rg.name_uz,
        "product_name_uz": prod.name_uz,
        "demand_signal_uz": alert.demand_signal_uz,
        "prices_shared": False,
        "created_at": alert.created_at.isoformat(),
    }
