"""
Integration-ready mock adapters for Uzbekistan government systems:
1) Soliq (Tax Committee) Fiscal Receipt QR Verification
2) Digital Product Marking (Asl Belgisi style) Expiry & Authenticity Check
All responses clearly indicate synthetic demo mode while matching production contract shape.
"""
from datetime import datetime, date, timedelta
from sqlalchemy.orm import Session
from app.models import Store


def verify_soliq_receipt(db: Session, qr_code: str, store_id: int | None = None) -> dict:
    """
    Mock Tax Committee fiscal receipt QR verifier.
    Returns verified paid price, store LLC name, STIR (tax_id), and Honest Price eligibility.
    """
    code = (qr_code or "").strip().upper()
    store = None

    if store_id:
        store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        # Match Adolat Savdo by default for consumer cashback demo, or Namuna if code starts with NM
        if "NM" in code or "NAMUNA" in code:
            store = db.query(Store).filter(Store.tax_id == "309100001").first()
        else:
            store = db.query(Store).filter(Store.tax_id == "309100002").first()

    if not store:
        store = db.query(Store).first()

    # Deterministic realistic receipt totals based on code hash
    total_uzs = 84500 if ("FAIR" in code or "HALOL" in code or "2026" in code) else 42000 + (sum(ord(c) for c in code) % 7) * 9500

    return {
        "integration_status": "mock_integration_ready",
        "source": "Soliq Fiskal Chek API (Demo Mock)",
        "verified": True,
        "receipt_code": code or "SLQ-2026-FAIR-7741",
        "store_id": store.id,
        "store_name": store.name,
        "llc_name": store.llc_name,
        "tax_id": store.tax_id,
        "honest_rating": store.honest_rating,
        "is_honest_price_store": store.honest_rating >= 80,
        "paid_total_uzs": total_uzs,
        "items": [
            {"name_uz": "Sut 1L (tabiiy)", "qty": 2, "unit_price_uzs": 11600, "line_total_uzs": 23200},
            {"name_uz": "Non (issiq)", "qty": 2, "unit_price_uzs": 4000, "line_total_uzs": 8000},
            {"name_uz": "Tuxum 10 dona", "qty": 1, "unit_price_uzs": 16500, "line_total_uzs": 16500},
            {"name_uz": "Guruch 1kg", "qty": 2, "unit_price_uzs": 18400, "line_total_uzs": 36800},
        ],
        "issued_at": datetime.utcnow().isoformat(),
    }


def verify_product_marking(marking_code: str) -> dict:
    """
    Mock Digital Marking verifier: checks product authenticity and expiry date.
    Codes containing 'EXP' or 'YOG' return an expired batch for demo inspection.
    """
    code = (marking_code or "UZ-MARK-YOG-EXP-003").strip().upper()
    today = date.today()

    if "EXP" in code or "YOG" in code:
        expiry = today - timedelta(days=3)
        return {
            "integration_status": "mock_integration_ready",
            "source": "Raqamli Markirovka API (Demo Mock)",
            "marking_code": code,
            "authentic": True,
            "product_name_uz": "Yogurt 400g (shaftolili)",
            "manufacturer_uz": '"Namuna Sut Mahsulotlari" MChJ (sintetik)',
            "batch_number": "B-2026-0318",
            "expiry_date": expiry.isoformat(),
            "expiry_status": "expired",
            "days_diff": -3,
            "status_note_uz": "DIQQAT: Ushbu partiyaning yaroqlilik muddati 3 kun oldin tugagan!",
        }

    expiry = today + timedelta(days=14)
    return {
        "integration_status": "mock_integration_ready",
        "source": "Raqamli Markirovka API (Demo Mock)",
        "marking_code": code,
        "authentic": True,
        "product_name_uz": "Sut 1L (2.5%)",
        "manufacturer_uz": '"Sof Sut Agro" MChJ (sintetik)',
        "batch_number": "B-2026-0411",
        "expiry_date": expiry.isoformat(),
        "expiry_status": "valid",
        "days_diff": 14,
        "status_note_uz": "Mahsulot asl va yaroqlilik muddati amalda (14 kun qolgan).",
    }
