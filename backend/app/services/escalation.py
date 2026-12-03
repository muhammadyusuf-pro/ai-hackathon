"""
Escalation & Complaint-Based Rating + Restoration Engine for Mizan AI.

1. 3-Day Private Mediation Window:
   - Every complaint first goes privately to the store owner for 3 days (72h).
   - While open in the 3-day window (`open_store`), it does NOT reduce the store rating.
   - If resolved privately (`resolved_by_store`), cancelled by mutual agreement (`cancelled_by_agreement`),
     or closed by the inspector as unfounded (`closed_unfounded`), penalty = 0.

2. Penalty on Committee Escalation (30-Day Linear Time-Decay):
   - Only complaints that reached the Committee (`escalated`, `warning_sent`, `inspection_scheduled`)
     within the last 30 days reduce the rating.
   - Each complaint starts at -3.0 pts on day 0 and decays smoothly to 0 over 30 days:
       penalty(d) = 3.0 * max(0, 1 - d / 30)

3. Clean-Streak Recovery Bonus:
   - Consecutive complaint-free days (`clean_days_streak`) since the store's last Committee escalation:
       7 days -> +2 pts | 14 days -> +4 pts | 21 days -> +6 pts | 28 days -> +8 pts | 30+ days -> +10 pts
   - Any new Committee escalation resets `clean_days_streak` to 0.
   - Final rating = round(clamp(100 - decayed_penalty + streak_bonus, 10, 100)).
"""
from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.config import REPEAT_OFFENCE_THRESHOLD_30D
from app.models import Complaint, Store

NON_PENALTY_STATUSES = ("cancelled_by_agreement", "closed_unfounded")
RATING_PENALTY_STATUSES = ("escalated", "warning_sent", "inspection_scheduled")
DECAY_WINDOW_DAYS = 30.0
BASE_PENALTY_PER_CASE = 3.0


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


def _get_committee_complaints_30d(db: Session, store_id: int) -> list[Complaint]:
    since = datetime.utcnow() - timedelta(days=30)
    return (
        db.query(Complaint)
        .filter(
            Complaint.store_id == store_id,
            Complaint.created_at >= since,
            Complaint.status.in_(RATING_PENALTY_STATUSES),
        )
        .order_by(Complaint.created_at.desc())
        .all()
    )


def count_escalated_complaints_30d(db: Session, store_id: int) -> int:
    return len(_get_committee_complaints_30d(db, store_id))


def _streak_bonus_points(clean_days: int) -> int:
    if clean_days >= 30:
        return 10
    return (clean_days // 7) * 2


def get_store_rating_breakdown(db: Session, store_id: int) -> dict:
    """Computes full rating breakdown: 30-day decayed penalty + 7-day clean-streak recovery bonus."""
    now = datetime.utcnow()
    cases = _get_committee_complaints_30d(db, store_id)

    decayed_penalty = 0.0
    most_recent_age_days = 30.0

    for c in cases:
        age_days = max(0.0, (now - c.created_at).total_seconds() / 86400.0)
        if age_days < most_recent_age_days:
            most_recent_age_days = age_days
        if age_days < DECAY_WINDOW_DAYS:
            decayed_penalty += BASE_PENALTY_PER_CASE * (1.0 - age_days / DECAY_WINDOW_DAYS)

    clean_days_streak = 30 if not cases else min(30, int(most_recent_age_days))
    streak_bonus = _streak_bonus_points(clean_days_streak)

    raw_rating = 100.0 - decayed_penalty + streak_bonus
    rating = int(round(max(10.0, min(100.0, raw_rating))))

    # Next milestone progress (7 -> 14 -> 21 -> 28 -> 30)
    if clean_days_streak >= 30:
        next_milestone = 30
        days_to_next = 0
        progress_pct = 100
        next_bonus_gain = 0
    elif clean_days_streak >= 28:
        next_milestone = 30
        days_to_next = 30 - clean_days_streak
        progress_pct = int(round((clean_days_streak / 30.0) * 100))
        next_bonus_gain = 2
    else:
        next_milestone = ((clean_days_streak // 7) + 1) * 7
        days_in_cycle = clean_days_streak % 7
        days_to_next = 7 - days_in_cycle
        progress_pct = int(round((days_in_cycle / 7.0) * 100))
        next_bonus_gain = 2

    return {
        "rating": rating,
        "committee_complaints_30d": len(cases),
        "decayed_penalty": round(decayed_penalty, 1),
        "clean_days_streak": clean_days_streak,
        "streak_bonus": streak_bonus,
        "next_milestone_days": next_milestone,
        "days_to_next_bonus": days_to_next,
        "next_bonus_gain": next_bonus_gain,
        "progress_pct": progress_pct,
    }


def evaluate_escalation(db: Session, complaint: Complaint, respect_3day_grace: bool = True) -> list[str]:
    if complaint.status in NON_PENALTY_STATUSES:
        complaint.is_escalated = False
        complaint.escalation_reasons = []
        return []

    reasons = list(complaint.escalation_reasons or [])

    if (
        complaint.status == "open_store"
        and complaint.store_deadline_at <= datetime.utcnow()
        and "sla_timeout_3d" not in reasons
    ):
        reasons.append("sla_timeout_3d")

    recent_count = count_store_complaints_30d(db, complaint.store_id)
    if recent_count >= REPEAT_OFFENCE_THRESHOLD_30D and "repeat_offence_30d" not in reasons:
        reasons.append("repeat_offence_30d")

    if (
        (complaint.complaint_type == "expired_product" or complaint.ai_expiry_status == "expired")
        and "safety_expired_food" not in reasons
    ):
        reasons.append("safety_expired_food")

    if reasons:
        complaint.is_escalated = True
        complaint.escalation_reasons = reasons
        if complaint.status == "open_store" and "sla_timeout_3d" in reasons:
            complaint.status = "escalated"

    return reasons


def sync_overdue_complaints(db: Session) -> int:
    """Checks open complaints whose 3-day mediation timer elapsed, escalates them, and updates store ratings."""
    now = datetime.utcnow()
    overdue = (
        db.query(Complaint)
        .filter(Complaint.status == "open_store", Complaint.store_deadline_at <= now)
        .all()
    )
    count = 0
    affected_stores = set()
    for c in overdue:
        reasons = list(c.escalation_reasons or [])
        if "sla_timeout_3d" not in reasons:
            reasons.append("sla_timeout_3d")
        c.escalation_reasons = reasons
        c.is_escalated = True
        c.status = "escalated"
        affected_stores.add(c.store_id)
        count += 1
    if count:
        for sid in affected_stores:
            recalculate_store_rating(db, sid)
        db.commit()
    return count


def recalculate_store_rating(db: Session, store_id: int) -> int:
    """
    Calculates and persists store rating (10–100) using 30-day penalty time-decay
    plus 7-day clean-streak recovery bonus.
    """
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        return 0
    breakdown = get_store_rating_breakdown(db, store_id)
    store.honest_rating = breakdown["rating"]
    return store.honest_rating
