import math
from datetime import datetime, date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import (
    DEMO_LAT,
    DEMO_LON,
    HONEST_PRICE_THRESHOLD,
    STORE_SLA_HOURS,
    DAILY_COMPLAINT_LIMIT,
)
from app.database import get_db
from app.models import (
    Region,
    Product,
    RegionalPrice,
    Store,
    StorePrice,
    User,
    Complaint,
    ComplaintMessage,
    RewardTransaction,
    SearchEvent,
    Notification,
)
from app.services.privacy import save_sanitized_photo, save_voice_audio
from app.services.escalation import (
    evaluate_escalation,
    sync_overdue_complaints,
    recalculate_store_rating,
    count_store_complaints_30d,
)
from app.services.integrations import verify_soliq_receipt
from app.services.analytics import get_regional_cheapest_products

router = APIRouter(prefix="/api/consumer", tags=["Consumer"])


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return 2 * r * math.asin(math.sqrt(a))


def _parse_basket(products_param: Optional[str], single_product: str) -> list[tuple[str, int]]:
    """Parses `milk:2,bread:1,eggs:1` or falls back to single `product=milk`."""
    if not products_param:
        return [(single_product, 1)]
    parsed: list[tuple[str, int]] = []
    for token in products_param.split(","):
        token = token.strip()
        if not token:
            continue
        if ":" in token:
            code, qty_str = token.split(":", 1)
            try:
                qty = max(1, min(20, int(qty_str)))
            except ValueError:
                qty = 1
        else:
            code, qty = token, 1
        parsed.append((code.strip(), qty))
    return parsed or [(single_product, 1)]


@router.get("/products")
def list_products(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    return [
        {"code": p.code, "name_uz": p.name_uz, "unit_uz": p.unit_uz, "icon": p.icon}
        for p in products
    ]


@router.get("/regional-prices")
def get_regional_prices(
    product: str = Query("milk"),
    lat: Optional[float] = Query(None),
    lon: Optional[float] = Query(None),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.code == product).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    regions = db.query(Region).all()
    rows = db.query(RegionalPrice).filter(RegionalPrice.product_code == product).all()
    months = sorted({r.month for r in rows})
    latest_m = months[-1] if months else ""
    prev_m = months[-2] if len(months) >= 2 else latest_m

    by_reg_month = {(r.region_code, r.month): r.avg_price_uzs for r in rows}
    latest_prices = [by_reg_month[(rg.code, latest_m)] for rg in regions if (rg.code, latest_m) in by_reg_month]
    national_avg = int(round(sum(latest_prices) / len(latest_prices))) if latest_prices else 0

    # Determine the user's current region from GPS coordinates (fallback: Toshkent sh. TSH)
    u_lat = lat if lat is not None else DEMO_LAT
    u_lon = lon if lon is not None else DEMO_LON
    nearest_rg = min(regions, key=lambda rg: _haversine_km(u_lat, u_lon, rg.lat, rg.lon)) if regions else None
    user_region_code = nearest_rg.code if nearest_rg else "TSH"

    region_items = []
    for rg in regions:
        cur = by_reg_month.get((rg.code, latest_m), 0)
        prev = by_reg_month.get((rg.code, prev_m), cur or 1)
        pct_30d = round(((cur - prev) / prev) * 100.0, 1) if prev else 0.0
        vs_nat_pct = round(((cur - national_avg) / national_avg) * 100.0, 1) if national_avg else 0.0
        region_items.append(
            {
                "code": rg.code,
                "name_uz": rg.name_uz,
                "tile_row": rg.tile_row,
                "tile_col": rg.tile_col,
                "lat": rg.lat,
                "lon": rg.lon,
                "avg_price_uzs": cur,
                "vs_national_pct": vs_nat_pct,
                "pct_change_30d": pct_30d,
                "is_user_region": rg.code == user_region_code,
            }
        )

    # Always place the user's current region FIRST
    region_items.sort(key=lambda r: (not r["is_user_region"], r["name_uz"]))

    monthly_trend = []
    for m in months:
        vals = [by_reg_month[(rg.code, m)] for rg in regions if (rg.code, m) in by_reg_month]
        monthly_trend.append(
            {"month": m, "national_avg_uzs": int(round(sum(vals) / len(vals))) if vals else 0}
        )

    return {
        "product": {"code": prod.code, "name_uz": prod.name_uz, "unit_uz": prod.unit_uz, "icon": prod.icon},
        "latest_month": latest_m,
        "national_avg_uzs": national_avg,
        "user_region_code": user_region_code,
        "regions": region_items,
        "monthly_trend": monthly_trend,
    }


@router.get("/regional-cheapest")
def get_consumer_regional_cheapest(
    region: Optional[str] = Query(None, description="Region code e.g. TSH, SAM; omit for all 14"),
    db: Session = Depends(get_db),
):
    """Cheapest location & price range for each product in each region (narx.stat.uz style)."""
    return get_regional_cheapest_products(db, region)


@router.get("/stores/nearby")
def get_nearby_stores(
    product: str = Query("milk"),
    products: Optional[str] = Query(None, description="Multi-product basket: milk:2,bread:1,eggs:1"),
    lat: float = Query(DEMO_LAT),
    lon: float = Query(DEMO_LON),
    radius_km: float = Query(2.0),
    min_rating: int = Query(0, ge=0, le=100, description="Minimum store rating (0-100)"),
    discounts_only: bool = Query(False, description="Only stores offering discounts on basket items"),
    sort: str = Query(
        "total_asc",
        description="total_asc (default) | distance_asc | rating_desc | discount_desc | total_desc",
    ),
    db: Session = Depends(get_db),
):
    """
    Compares the total sum of ALL consumer-selected basket products across nearby stores.
    Supports descending / ascending total sum, descending savings, and distance sorting.
    """
    basket = _parse_basket(products, product)
    basket_codes = [c for c, _ in basket]

    stores = db.query(Store).all()
    products_map = {p.code: p for p in db.query(Product).all()}
    price_rows = (
        db.query(StorePrice)
        .filter(
            StorePrice.product_code.in_(basket_codes),
            StorePrice.is_near_expiry == False,
            StorePrice.in_stock == True,
        )
        .all()
    )
    price_lookup = {(p.store_id, p.product_code): p for p in price_rows}

    results = []
    for st in stores:
        dist = _haversine_km(lat, lon, st.lat, st.lon)
        if dist > radius_km:
            continue

        item_breakdown = []
        basket_regular_total = 0
        basket_discounted_total = 0
        missing_any = False

        for code, qty in basket:
            sp = price_lookup.get((st.id, code))
            if not sp:
                missing_any = True
                break
            prod_obj = products_map.get(code)
            line_reg = sp.regular_price_uzs * qty
            line_disc = sp.discounted_price_uzs * qty
            basket_regular_total += line_reg
            basket_discounted_total += line_disc
            item_breakdown.append(
                {
                    "product_code": code,
                    "product_name_uz": prod_obj.name_uz if prod_obj else code,
                    "icon": prod_obj.icon if prod_obj else "📦",
                    "qty": qty,
                    "unit_regular_price_uzs": sp.regular_price_uzs,
                    "unit_discounted_price_uzs": sp.discounted_price_uzs,
                    "discount_percent": sp.discount_percent,
                    "line_total_uzs": line_disc,
                }
            )

        if missing_any:
            continue

        first_item = item_breakdown[0]
        complaints_30d = count_store_complaints_30d(db, st.id)
        max_disc_pct = max((it["discount_percent"] for it in item_breakdown), default=0)
        basket_discount_uzs = basket_regular_total - basket_discounted_total

        # Apply consumer filters: min_rating & discounts_only
        if st.honest_rating < min_rating:
            continue
        if discounts_only and basket_discount_uzs <= 0:
            continue

        results.append(
            {
                "store_id": st.id,
                "name": st.name,
                "llc_name": st.llc_name,
                "tax_id": st.tax_id,
                "district": st.district,
                "address": st.address,
                "lat": st.lat,
                "lon": st.lon,
                "distance_km": round(dist, 2),
                "honest_rating": st.honest_rating,
                "complaints_30d": complaints_30d,
                "is_honest_price": st.honest_rating >= HONEST_PRICE_THRESHOLD,
                # Multi-product basket totals
                "basket_regular_total_uzs": basket_regular_total,
                "basket_total_uzs": basket_discounted_total,
                "basket_discount_uzs": basket_discount_uzs,
                "items": item_breakdown,
                # Backward-compatible single-item fields
                "regular_price_uzs": first_item["unit_regular_price_uzs"],
                "discount_percent": max_disc_pct,
                "discounted_price_uzs": basket_discounted_total,
                "google_maps_url": f"https://www.google.com/maps/dir/?api=1&destination={st.lat},{st.lon}",
                "yandex_maps_url": f"https://yandex.uz/maps/?rtext=~{st.lat},{st.lon}&rtt=auto",
            }
        )

    max_basket = max((r["basket_total_uzs"] for r in results), default=0)
    min_basket = min((r["basket_total_uzs"] for r in results), default=0)
    for r in results:
        r["savings_vs_max_uzs"] = max(0, max_basket - r["basket_total_uzs"])
        r["is_cheapest"] = r["basket_total_uzs"] == min_basket and len(results) > 0

    if sort == "total_desc":
        results.sort(key=lambda x: (-x["basket_total_uzs"], x["distance_km"]))
    elif sort == "distance_asc":
        results.sort(key=lambda x: (x["distance_km"], x["basket_total_uzs"]))
    elif sort == "rating_desc":
        results.sort(key=lambda x: (-x["honest_rating"], x["basket_total_uzs"]))
    elif sort == "discount_desc":
        results.sort(key=lambda x: (-x["basket_discount_uzs"], x["basket_total_uzs"]))
    else:
        # Default: ascending least total basket price
        results.sort(key=lambda x: (x["basket_total_uzs"], x["distance_km"]))

    return {
        "origin": {"lat": lat, "lon": lon},
        "basket": [{"product_code": c, "qty": q} for c, q in basket],
        "product_code": basket_codes[0],
        "radius_km": radius_km,
        "min_rating": min_rating,
        "discounts_only": discounts_only,
        "sort": sort,
        "min_basket_uzs": min_basket,
        "max_basket_uzs": max_basket,
        "count": len(results),
        "stores": results,
    }


@router.get("/stores/all")
def list_all_stores(db: Session = Depends(get_db)):
    stores = db.query(Store).order_by(Store.id.asc()).all()
    return [
        {
            "store_id": s.id,
            "name": s.name,
            "llc_name": s.llc_name,
            "tax_id": s.tax_id,
            "district": s.district,
            "address": s.address,
            "honest_rating": s.honest_rating,
            "complaints_30d": count_store_complaints_30d(db, s.id),
            "is_honest_price": s.honest_rating >= HONEST_PRICE_THRESHOLD,
        }
        for s in stores
    ]


@router.post("/stores/{store_id}/view")
def track_store_view(store_id: int, product_code: str = Query("milk"), db: Session = Depends(get_db)):
    st = db.query(Store).filter(Store.id == store_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")
    st.app_views += 1
    ev = (
        db.query(SearchEvent)
        .filter(SearchEvent.district == st.district, SearchEvent.product_code == product_code)
        .first()
    )
    if ev:
        ev.query_count += 1
    db.commit()
    return {"store_id": st.id, "app_views": st.app_views}


@router.get("/discounts")
def get_discounts_feed(db: Session = Depends(get_db)):
    stores_map = {s.id: s for s in db.query(Store).all()}
    products_map = {p.code: p for p in db.query(Product).all()}
    today = date.today()

    items = (
        db.query(StorePrice)
        .filter(StorePrice.discount_percent > 0, StorePrice.in_stock == True)
        .all()
    )

    active_discounts = []
    near_expiry_deals = []

    for sp in items:
        st = stores_map.get(sp.store_id)
        prod = products_map.get(sp.product_code)
        if not st or not prod:
            continue
        days_left = (sp.expires_at - today).days if sp.expires_at else None
        payload = {
            "id": sp.id,
            "store_id": st.id,
            "store_name": st.name,
            "district": st.district,
            "address": st.address,
            "lat": st.lat,
            "lon": st.lon,
            "honest_rating": st.honest_rating,
            "is_honest_price": st.honest_rating >= HONEST_PRICE_THRESHOLD,
            "product_code": prod.code,
            "product_name_uz": sp.item_label_uz or f"{prod.name_uz} ({prod.unit_uz})",
            "icon": prod.icon,
            "regular_price_uzs": sp.regular_price_uzs,
            "discount_percent": sp.discount_percent,
            "discounted_price_uzs": sp.discounted_price_uzs,
            "is_near_expiry": sp.is_near_expiry,
            "expires_at": sp.expires_at.isoformat() if sp.expires_at else None,
            "days_left": days_left,
        }
        if sp.is_near_expiry:
            near_expiry_deals.append(payload)
        else:
            active_discounts.append(payload)

    near_expiry_deals.sort(key=lambda x: (x["days_left"] if x["days_left"] is not None else 99, -x["discount_percent"]))
    active_discounts.sort(key=lambda x: (-x["discount_percent"], x["discounted_price_uzs"]))

    return {
        "near_expiry_deals": near_expiry_deals,
        "active_discounts": active_discounts[:30],
    }


@router.get("/wallet")
def get_wallet(user_id: int = Query(1), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")

    today = date.today()
    used_today = user.daily_complaint_count if user.last_complaint_date == today else 0

    txs = (
        db.query(RewardTransaction)
        .filter(RewardTransaction.user_id == user.id)
        .order_by(RewardTransaction.created_at.desc())
        .all()
    )
    notifs = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.role_target == "consumer")
        .order_by(Notification.created_at.desc())
        .limit(10)
        .all()
    )
    honest_stores = (
        db.query(Store)
        .filter(Store.honest_rating >= HONEST_PRICE_THRESHOLD)
        .order_by(Store.honest_rating.desc())
        .limit(6)
        .all()
    )

    return {
        "user": {
            "id": user.id,
            "display_name": user.display_name,
            "phone_masked": user.phone_masked,
            "trust_score": user.trust_score,
            "points_balance": user.points_balance,
            "points_value_uzs": user.points_balance * 10,
            "daily_complaint_limit": DAILY_COMPLAINT_LIMIT,
            "daily_complaints_used": used_today,
        },
        "policy_note_uz": (
            "Keshbek ballari faqat 'Adolatli narx' do'konlarida qilingan xaridlar uchun beriladi. "
            "Shikoyat yuborish uchun hech qachon ball berilmaydi."
        ),
        "transactions": [
            {
                "id": t.id,
                "tx_type": t.tx_type,
                "points": t.points,
                "receipt_code": t.receipt_code,
                "amount_uzs": t.amount_uzs,
                "description_uz": t.description_uz,
                "created_at": t.created_at.isoformat(),
            }
            for t in txs
        ],
        "notifications": [
            {"id": n.id, "message_uz": n.message_uz, "created_at": n.created_at.isoformat()}
            for n in notifs
        ],
        "partner_honest_stores": [
            {"store_id": s.id, "name": s.name, "district": s.district, "honest_rating": s.honest_rating}
            for s in honest_stores
        ],
    }


class ScanReceiptRequest(BaseModel):
    user_id: int = 1
    qr_code: str = "SLQ-2026-FAIR-7741"
    store_id: Optional[int] = None


@router.post("/rewards/scan-receipt")
def scan_receipt(payload: ScanReceiptRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")

    existing = (
        db.query(RewardTransaction)
        .filter(
            RewardTransaction.user_id == user.id,
            RewardTransaction.receipt_code == payload.qr_code.strip().upper(),
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Ushbu chek avval skanerlangan.")

    verified = verify_soliq_receipt(db, payload.qr_code, payload.store_id)
    if not verified["is_honest_price_store"]:
        return {
            "awarded": False,
            "verified_receipt": verified,
            "points_earned": 0,
            "new_balance": user.points_balance,
            "message_uz": (
                f"{verified['store_name']} hozircha 'Adolatli narx' (80+) reytingiga ega emas "
                f"(reyting: {verified['honest_rating']}). Keshbek faqat 'Adolatli narx' do'konlarida beriladi."
            ),
        }

    points_earned = max(50, int(round(verified["paid_total_uzs"] / 100.0)))
    user.points_balance += points_earned

    st = db.query(Store).filter(Store.id == verified["store_id"]).first()
    if st:
        st.app_purchases += 1

    tx = RewardTransaction(
        user_id=user.id,
        store_id=verified["store_id"],
        tx_type="earn_purchase",
        points=points_earned,
        receipt_code=verified["receipt_code"],
        amount_uzs=verified["paid_total_uzs"],
        description_uz=f"{verified['store_name']} (Adolatli narx) xarid cheki orqali keshbek",
    )
    db.add(tx)
    db.add(
        Notification(
            user_id=user.id,
            role_target="consumer",
            message_uz=f"Tabriklaymiz! {verified['store_name']} xaridi uchun +{points_earned} ball qo'shildi.",
        )
    )
    db.commit()

    return {
        "awarded": True,
        "verified_receipt": verified,
        "points_earned": points_earned,
        "new_balance": user.points_balance,
        "message_uz": (
            f"Chek tasdiqlandi ({verified['llc_name']}, STIR {verified['tax_id']}). "
            f"+{points_earned} keshbek balli hisobingizga o'tkazildi!"
        ),
    }


class RedeemPointsRequest(BaseModel):
    user_id: int = 1
    store_id: int
    points: int = 500


@router.post("/rewards/redeem")
def redeem_points(payload: RedeemPointsRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == payload.user_id).first()
    store = db.query(Store).filter(Store.id == payload.store_id).first()
    if not user or not store:
        raise HTTPException(status_code=404, detail="Foydalanuvchi yoki do'kon topilmadi")
    if store.honest_rating < HONEST_PRICE_THRESHOLD:
        raise HTTPException(status_code=400, detail="Ballarni faqat 'Adolatli narx' hamkor do'konlarida ishlatish mumkin.")
    if payload.points <= 0 or payload.points > user.points_balance:
        raise HTTPException(status_code=400, detail="Yetarli ball mavjud emas.")

    discount_uzs = payload.points * 10
    user.points_balance -= payload.points
    voucher_code = f"MZN-{store.id:02d}-{int(datetime.utcnow().timestamp()) % 100000}"

    db.add(
        RewardTransaction(
            user_id=user.id,
            store_id=store.id,
            tx_type="redeem_discount",
            points=-payload.points,
            amount_uzs=discount_uzs,
            description_uz=f"{store.name} do'konida {discount_uzs:,} so'm chegirma kuponi ({voucher_code})",
        )
    )
    db.commit()

    return {
        "voucher_code": voucher_code,
        "store_name": store.name,
        "points_spent": payload.points,
        "discount_uzs": discount_uzs,
        "new_balance": user.points_balance,
        "message_uz": f"{store.name} uchun {discount_uzs:,} so'mlik chegirma kuponi yaratildi: {voucher_code}",
    }


@router.post("/complaints")
async def create_complaint(
    user_id: int = Form(1),
    store_id: int = Form(...),
    product_code: str = Form("milk"),
    complaint_type: str = Form("discount_not_honored"),
    description_text: str = Form(""),
    receipt_code: str = Form(""),
    mygov_verified: bool = Form(True),
    lat: Optional[float] = Form(None),
    lon: Optional[float] = Form(None),
    use_demo_photos: bool = Form(False),
    use_demo_audio: bool = Form(False),
    photos: list[UploadFile] = File(default=[]),
    voice_audio: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
):
    """
    Direct consumer complaint submission (NO external Vision LLM or STT/TTS APIs).
    Photos (face-blurred) + direct audio attachment + receipt proof go straight to the
    store owner's private 3-day anonymous mediation inbox.
    """
    user = db.query(User).filter(User.id == user_id).first()
    store = db.query(Store).filter(Store.id == store_id).first()
    if not user or not store:
        raise HTTPException(status_code=404, detail="Foydalanuvchi yoki do'kon topilmadi")

    if not mygov_verified:
        raise HTTPException(
            status_code=403,
            detail="Shikoyat yuborish uchun my.gov.uz (OneID) orqali kirish talab etiladi (demo konsepsiya).",
        )

    has_receipt = bool(receipt_code and receipt_code.strip())
    if not has_receipt:
        raise HTTPException(
            status_code=400,
            detail="Shikoyat yuborish uchun dalil sifatida xarid cheki raqami (QR / fiskal chek) kiritilishi shart.",
        )

    today = date.today()
    if user.last_complaint_date == today and user.daily_complaint_count >= DAILY_COMPLAINT_LIMIT:
        raise HTTPException(
            status_code=429,
            detail=f"Kunlik murojaat limiti ({DAILY_COMPLAINT_LIMIT} ta) tugadi. Ertaga qayta urinib ko'ring.",
        )

    # Direct audio attachment (no STT / TTS API — saved as playable audio for store owner & inspector)
    voice_audio_url = None
    if voice_audio is not None:
        raw_audio = await voice_audio.read()
        if raw_audio:
            voice_audio_url = save_voice_audio(raw_audio, voice_audio.filename or "voice.webm")
    elif use_demo_audio:
        voice_audio_url = "/uploads/seed/demo_voice.wav"

    # Photo privacy sanitization (face blur + EXIF strip; no external CV/Vision API)
    saved_urls: list[str] = []
    for up in photos:
        raw_img = await up.read()
        if raw_img:
            saved_urls.append(save_sanitized_photo(raw_img, prefix="complaint"))

    if not saved_urls and use_demo_photos:
        saved_urls = ["/uploads/seed/shelf_no_discount.png", "/uploads/seed/expired_yogurt.png"]

    # Internal feature-based risk scoring (no external LLM API)
    recent_store_complaints = count_store_complaints_30d(db, store.id)
    base_risk = {
        "expired_product": 78,
        "discount_not_honored": 62,
        "price_mismatch": 60,
        "other": 45,
    }.get(complaint_type, 50)
    repeat_boost = min(22, recent_store_complaints * 2)
    evidence_boost = (5 if saved_urls else 0) + (3 if voice_audio_url else 0)
    risk_score = min(98, base_risk + repeat_boost + evidence_boost)

    findings = [
        f"Chek dalili biriktirilgan: {receipt_code.strip().upper()}",
        f"Subyekt: {store.llc_name} (STIR: {store.tax_id})",
    ]
    if recent_store_complaints >= 10:
        findings.append(f"Takroriy holat: so'nggi 30 kunda {recent_store_complaints} ta faol shikoyat")
    if saved_urls:
        findings.append(f"{len(saved_urls)} ta dalil fotosurati yuborildi (yuzlar xiralashtirilgan)")
    if voice_audio_url:
        findings.append("Iste'molchi ovozli xabari (audio) biriktirilgan")

    now = datetime.utcnow()
    complaint = Complaint(
        user_id=user.id,
        store_id=store.id,
        product_code=product_code,
        complaint_type=complaint_type,
        description_text=description_text.strip(),
        voice_audio_url=voice_audio_url,
        photo_urls=saved_urls,
        has_receipt=True,
        receipt_code=receipt_code.strip().upper(),
        lat=lat,
        lon=lon,
        ai_discount_status="missing" if complaint_type == "discount_not_honored" else "unclear",
        ai_expiry_status="expired" if complaint_type == "expired_product" else "valid",
        ai_findings=findings,
        ai_risk_score=risk_score,
        ai_summary_uz=f"{store.llc_name} (STIR {store.tax_id}) bo'yicha chek dalilli murojaat do'kon egasiga yuborildi.",
        ai_reply_uz="Murojaatingiz qabul qilindi va do'kon egasiga 3 kunlik maxfiy kelishuv uchun yuborildi.",
        status="open_store",
        store_deadline_at=now + timedelta(hours=STORE_SLA_HOURS),
        created_at=now,
    )
    db.add(complaint)
    db.flush()

    opening_msg = description_text.strip() or (
        f"Chek ({complaint.receipt_code}) va ovozli xabar bilan murojaat yuborildi."
        if voice_audio_url
        else f"Chek ({complaint.receipt_code}) bo'yicha murojaat yuborildi."
    )
    db.add(
        ComplaintMessage(
            complaint_id=complaint.id,
            sender_role="consumer",
            message_uz=opening_msg,
            created_at=now,
        )
    )

    if user.last_complaint_date == today:
        user.daily_complaint_count += 1
    else:
        user.last_complaint_date = today
        user.daily_complaint_count = 1

    reasons = evaluate_escalation(db, complaint)
    recalculate_store_rating(db, store.id)

    db.add(
        Notification(
            store_id=store.id,
            role_target="store",
            message_uz=(
                f"Yangi maxfiy murojaat #{complaint.id} (chek: {complaint.receipt_code}) keldi. "
                f"3 kun ichida anonim chatda kelishilsa, davlat organlariga yuborilmaydi."
            ),
        )
    )
    db.commit()
    db.refresh(complaint)

    return {
        "complaint_id": complaint.id,
        "receipt_code": complaint.receipt_code,
        "mediation_days": 3,
        "store": {
            "id": store.id,
            "name": store.name,
            "llc_name": store.llc_name,
            "tax_id": store.tax_id,
        },
        "status": complaint.status,
        "is_escalated": complaint.is_escalated,
        "escalation_reasons": reasons,
        "store_deadline_at": complaint.store_deadline_at.isoformat(),
        "voice_audio_url": complaint.voice_audio_url,
        "photo_urls": complaint.photo_urls,
        "risk_score": risk_score,
        "findings": findings,
        "message_uz": "Murojaatingiz qabul qilindi va dalillar (rasm/audio/chek) to'g'ridan-to'g'ri do'kon egasiga 3 kunlik kelishuv uchun yuborildi.",
        "points_awarded": 0,
        "points_policy_uz": "Eslatma: shikoyat yuborish uchun ball berilmaydi (shaffof tizim prinsipi).",
    }


class ChatMessageRequest(BaseModel):
    message_uz: str


@router.post("/complaints/{complaint_id}/messages")
def send_consumer_chat_message(
    complaint_id: int,
    payload: ChatMessageRequest,
    user_id: int = Query(1),
    db: Session = Depends(get_db),
):
    c = db.query(Complaint).filter(Complaint.id == complaint_id, Complaint.user_id == user_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Murojaat topilmadi")
    text = payload.message_uz.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Xabar matni bo'sh bo'lishi mumkin emas")
    msg = ComplaintMessage(complaint_id=c.id, sender_role="consumer", message_uz=text)
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return {
        "id": msg.id,
        "sender_role": msg.sender_role,
        "sender_label": "Siz (Do'konga: Anonim iste'molchi)",
        "message_uz": msg.message_uz,
        "created_at": msg.created_at.isoformat(),
    }


@router.post("/complaints/{complaint_id}/cancel")
def cancel_complaint_by_agreement(
    complaint_id: int,
    user_id: int = Query(1),
    db: Session = Depends(get_db),
):
    """
    Consumer and store agreed during the 3-day mediation window -> consumer cancels complaint.
    Nothing happens: removed from escalation queue and does NOT affect store rating.
    """
    c = db.query(Complaint).filter(Complaint.id == complaint_id, Complaint.user_id == user_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Murojaat topilmadi")

    c.status = "cancelled_by_agreement"
    c.is_escalated = False
    c.escalation_reasons = []
    c.resolved_at = datetime.utcnow()
    c.store_resolution_note = c.store_resolution_note or "Tomonlar 3 kunlik muddat ichida kelishdi; iste'molchi shikoyatni bekor qildi."

    db.add(
        ComplaintMessage(
            complaint_id=c.id,
            sender_role="consumer",
            message_uz="✅ Do'kon bilan kelishdik. Shikoyatimni bekor qilaman — davlat organlariga yuborilmasin.",
        )
    )
    new_rating = recalculate_store_rating(db, c.store_id)
    db.commit()

    return {
        "complaint_id": c.id,
        "status": c.status,
        "is_escalated": False,
        "store_new_rating": new_rating,
        "message_uz": "Shikoyat kelishuv asosida bekor qilindi. Do'konga hech qanday chora ko'rilmaydi va reyting tiklandi.",
    }


@router.get("/complaints")
def list_user_complaints(user_id: int = Query(1), db: Session = Depends(get_db)):
    sync_overdue_complaints(db)
    stores_map = {s.id: s for s in db.query(Store).all()}
    items = (
        db.query(Complaint)
        .filter(Complaint.user_id == user_id)
        .order_by(Complaint.created_at.desc())
        .limit(20)
        .all()
    )
    now = datetime.utcnow()
    result = []
    for c in items:
        msgs = (
            db.query(ComplaintMessage)
            .filter(ComplaintMessage.complaint_id == c.id)
            .order_by(ComplaintMessage.created_at.asc())
            .all()
        )
        rem_sec = max(0, int((c.store_deadline_at - now).total_seconds()))
        result.append(
            {
                "id": c.id,
                "store_id": c.store_id,
                "store_name": stores_map[c.store_id].name if c.store_id in stores_map else "",
                "llc_name": stores_map[c.store_id].llc_name if c.store_id in stores_map else "",
                "receipt_code": c.receipt_code,
                "complaint_type": c.complaint_type,
                "description_text": c.description_text,
                "voice_audio_url": c.voice_audio_url,
                "photo_urls": c.photo_urls,
                "ai_risk_score": c.ai_risk_score,
                "ai_findings": c.ai_findings,
                "ai_reply_uz": c.ai_reply_uz,
                "status": c.status,
                "is_escalated": c.is_escalated,
                "escalation_reasons": c.escalation_reasons,
                "remaining_seconds": rem_sec,
                "store_resolution_note": c.store_resolution_note,
                "store_resolution_photo_url": c.store_resolution_photo_url,
                "messages": [
                    {
                        "id": m.id,
                        "sender_role": m.sender_role,
                        "sender_label": "Siz (Anonim)" if m.sender_role == "consumer" else "Do'kon vakili",
                        "message_uz": m.message_uz,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in msgs
                ],
                "created_at": c.created_at.isoformat(),
            }
        )
    return result
