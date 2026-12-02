"""
Escalation & Complaint-Based Rating Engine for Mizan AI.

Mediation & Escalation Rules:
1) Every complaint first goes PRIVATELY to the store's host for a 3-day (72h) mediation window.
   - During these 3 days, consumer (anonymous) and store host can chat to resolve the issue.
   - If they agree and the consumer cancels the complaint (`cancelled_by_agreement`),
     nothing happens: it is NOT sent to the government / Business Ombudsman and does NOT lower store rating.
2) A case is escalated to the Committee / Business Ombudsman ONLY when:
   (a) They could not agree within 3 days (`sla_timeout_3d`)
   (b) Repeat offence: 10+ active complaints in 30 days (`repeat_offence_30d`)
   (c) Food safety hazard: expired food (`safety_expired_food`)

Store Rating Rule:
- Rating (0–100) is calculated strictly from the store's active complaint count:
  `rating = max(10, 100 - active_complaints_30d * 3)`
- Complaints cancelled by mutual agreement or closed as unfounded do NOT count against rating.
"""
from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.config import REPEAT_OFFENCE_THRESHOLD_30D
from app.models import Complaint, Store

NON_PENALTY_STATUSES = ("cancelled_by_agreement", "closed_unfounded")


def count_store_complaints_30d(db: Session, store_id: int) -> int:
    """Counts active (non-cancelled, non-unfounded) complaints for a store in the last 30 days."""
    since = datetime.utcnow() - timedelta(days=30)
    return (
        db.query(Complaint)
        .filter(
            Complaint.store_id == store_id,
            Complaint.created_at >= since,
            Complaint.status.notin_(NON_PENALTY_STATUSES),
        )
        .count()
    )


def evaluate_escalation(db: Session, complaint: Complaint, respect_3day_grace: bool = True) -> list[str]:
    """
    Evaluates statutory escalation triggers.
    If `respect_3day_grace` is True for a brand-new complaint, non-safety/non-repeat cases stay
    strictly private with the store for 3 days before reaching Committee / Business Ombudsman.
    """
    if complaint.status in NON_PENALTY_STATUSES:
        complaint.is_escalated = False
        complaint.escalation_reasons = []
        return []

    reasons = list(complaint.escalation_reasons or [])

    # (a) 3-day (72h) mediation window expired without agreement
    if (
        complaint.status == "open_store"
        and complaint.store_deadline_at <= datetime.utcnow()
        and "sla_timeout_3d" not in reasons
    ):
        reasons.append("sla_timeout_3d")

    # (b) Repeat offence: 10+ active complaints in 30 days
    recent_count = count_store_complaints_30d(db, complaint.store_id)
    if recent_count >= REPEAT_OFFENCE_THRESHOLD_30D and "repeat_offence_30d" not in reasons:
        reasons.append("repeat_offence_30d")

    # (c) Food safety hazard: expired food
    if (
        (complaint.complaint_type == "expired_product" or complaint.ai_expiry_status == "expired")
        and "safety_expired_food" not in reasons
    ):
        reasons.append("safety_expired_food")

    # During active 3-day window, if only normal complaint (no timeout, no repeat, no expired food),
    # it stays strictly private with the store.
    if reasons:
        complaint.is_escalated = True
        complaint.escalation_reasons = reasons
        if complaint.status == "open_store" and "sla_timeout_3d" in reasons:
            complaint.status = "escalated"

    return reasons


def sync_overdue_complaints(db: Session) -> int:
    """Checks open complaints whose 3-day mediation timer elapsed without agreement and escalates them."""
    now = datetime.utcnow()
    overdue = (
        db.query(Complaint)
        .filter(Complaint.status == "open_store", Complaint.store_deadline_at <= now)
        .all()
    )
    count = 0
    for c in overdue:
        reasons = list(c.escalation_reasons or [])
        if "sla_timeout_3d" not in reasons:
            reasons.append("sla_timeout_3d")
        c.escalation_reasons = reasons
        c.is_escalated = True
        c.status = "escalated"
        count += 1
    if count:
        db.commit()
    return count


def recalculate_store_rating(db: Session, store_id: int) -> int:
    """
    Calculates store rating (0–100) strictly according to the number of active complaints
    (last 30 days). Cancelled-by-agreement and unfounded complaints do not reduce the rating.
    """
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        return 0
    active_count = count_store_complaints_30d(db, store_id)
    new_rating = max(10, min(100, 100 - active_count * 3))
    store.honest_rating = new_rating
    return new_rating
