"""
Deterministic synthetic seed data generator for Mizan AI.
All store names, LLC names, and tax IDs (STIR) are 100% fictional.
"""
import math
import random
import struct
import wave
from datetime import datetime, date, timedelta
from pathlib import Path
from PIL import Image, ImageDraw
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import UPLOAD_DIR, DEMO_LAT, DEMO_LON
from app.database import Base, engine, SessionLocal
from app.models import (
    Region,
    Product,
    RegionalPrice,
    Store,
    StorePrice,
    PriceChangeEvent,
    User,
    Complaint,
    ComplaintMessage,
    RewardTransaction,
    SearchEvent,
    ShortageAlert,
    Notification,
    CommitteeNotification,
)
from app.services.escalation import recalculate_store_rating

REGIONS_DATA = [
    # code, name_uz, tile_row, tile_col, lat, lon, price_factor
    ("QRK", "Qoraqalpog'iston", 0, 0, 42.4600, 59.6100, 1.03),
    ("XOR", "Xorazm", 1, 0, 41.5500, 60.6300, 1.02),
    ("NAV", "Navoiy", 0, 1, 40.0844, 65.3792, 1.01),
    ("BUX", "Buxoro", 1, 1, 39.7747, 64.4286, 0.99),
    ("SAM", "Samarqand", 1, 2, 39.6542, 66.9597, 1.00),
    ("JIZ", "Jizzax", 0, 2, 40.1158, 67.8422, 0.97),
    ("QAS", "Qashqadaryo", 2, 1, 38.8606, 65.7891, 0.96),
    ("SUR", "Surxondaryo", 2, 2, 37.2242, 67.2783, 0.95),
    ("SIR", "Sirdaryo", 1, 3, 40.4915, 68.7811, 0.98),
    ("TVI", "Toshkent vil.", 0, 3, 41.1167, 69.5833, 1.01),
    ("TSH", "Toshkent sh.", 0, 4, 41.2995, 69.2401, 1.04),
    ("NAM", "Namangan", 0, 5, 40.9983, 71.6726, 0.98),
    ("AND", "Andijon", 1, 5, 40.7821, 72.3442, 0.99),
    ("FAR", "Farg'ona", 1, 4, 40.3842, 71.7843, 0.97),
]

PRODUCTS_DATA = [
    # code, name_uz, unit_uz, icon, base_price_uzs
    ("milk", "Sut", "1 litr", "🥛", 12400),
    ("bread", "Non", "1 dona", "🍞", 4000),
    ("sugar", "Shakar", "1 kg", "🧂", 13200),
    ("beef", "Mol go'shti", "1 kg", "🥩", 115000),
    ("eggs", "Tuxum", "10 dona", "🥚", 16500),
    ("oil", "O'simlik yog'i", "1 litr", "🫗", 19200),
    ("flour", "Un", "1 kg", "🌾", 7400),
    ("rice", "Guruch", "1 kg", "🍚", 18500),
]

# 30 strictly fictional stores in Tashkent (first 10 in Chilonzor within ~1.8 km of DEMO_LAT/DEMO_LON)
STORES_DATA = [
    # name, llc_name, tax_id, district, address, lat, lon, honest_rating, app_views, app_purchases
    ("Namuna Market", '"Namuna Market" MChJ', "309100001", "Chilonzor", "Chilonzor 6-mavze, Bunyodkor ko'chasi 14", 41.2872, 69.2064, 62, 1480, 312),
    ("Adolat Savdo", '"Adolat Savdo Plus" MChJ', "309100002", "Chilonzor", "Chilonzor 5-mavze, Qatortol ko'chasi 8", 41.2841, 69.2008, 94, 1920, 540),
    ("Oqtepa Baraka", '"Oqtepa Baraka Savdo" MChJ', "309100003", "Chilonzor", "Chilonzor 7-mavze, Lutfiy ko'chasi 21", 41.2896, 69.1989, 91, 1650, 468),
    ("Zamin Fresh", '"Zamin Fresh Market" MChJ', "309100004", "Chilonzor", "Chilonzor 9-mavze, Cho'ponota 33", 41.2812, 69.2081, 88, 1340, 390),
    ("Yangi Mahalla Do'koni", '"Yangi Mahalla Savdo" XK', "309100005", "Chilonzor", "Chilonzor 3-mavze, Muqimiy 45", 41.2830, 69.2115, 85, 1180, 310),
    ("Diyor Oziq-Ovqat", '"Diyor Oziq-Ovqat" MChJ', "309100006", "Chilonzor", "Chilonzor 8-mavze, Farhod ko'chasi 12", 41.2918, 69.2031, 82, 990, 265),
    ("Tinchlik Gastro", '"Tinchlik Gastro" MChJ', "309100007", "Chilonzor", "Chilonzor 11-mavze, Qatortol 61", 41.2788, 69.1995, 76, 870, 195),
    ("Qulay Bozorcha", '"Qulay Bozorcha" MChJ', "309100008", "Chilonzor", "Chilonzor 2-mavze, Arnasoy 19", 41.2864, 69.1952, 84, 1210, 340),
    ("Nurli Dasturxon", '"Nurli Dasturxon" MChJ', "309100009", "Chilonzor", "Chilonzor 10-mavze, Bunyodkor 52", 41.2799, 69.2130, 79, 760, 180),
    ("Sardoba Mini-Market", '"Sardoba Savdo" XK', "309100010", "Chilonzor", "Chilonzor 4-mavze, Chilonzor ko'chasi 7", 41.2905, 69.2122, 89, 1080, 298),

    # 20 more fictional stores across other Tashkent districts
    ("Yunusobod Fayz", '"Yunusobod Fayz" MChJ', "309100011", "Yunusobod", "Yunusobod 4-mavze, Amir Temur 108", 41.3645, 69.2890, 90, 1410, 380),
    ("Bodomzor Savdo", '"Bodomzor Savdo" MChJ', "309100012", "Yunusobod", "Bodomzor ko'chasi 22", 41.3410, 69.2845, 86, 1120, 290),
    ("Shahriston Market", '"Shahriston Retail" MChJ', "309100013", "Yunusobod", "Ahmad Donish 15", 41.3532, 69.2791, 73, 940, 210),
    ("Buyuk Ipak Savdo", '"Buyuk Ipak Savdo" MChJ', "309100014", "Mirzo Ulug'bek", "Buyuk Ipak Yo'li 74", 41.3264, 69.3282, 92, 1590, 455),
    ("Darxon Bozorcha", '"Darxon Bozorcha" MChJ', "309100015", "Mirzo Ulug'bek", "Mustaqillik shoh ko'chasi 88", 41.3189, 69.3075, 84, 1190, 320),
    ("TTZ Baraka", '"TTZ Baraka" XK', "309100016", "Mirzo Ulug'bek", "Yuzrabot ko'chasi 11", 41.3490, 69.3612, 77, 810, 185),
    ("Sebzor Dasturxon", '"Sebzor Dasturxon" MChJ', "309100017", "Olmazor", "Sebzor 17-mavze", 41.3345, 69.2450, 88, 1280, 350),
    ("Beruniy Savdo", '"Beruniy Savdo Markazi" MChJ', "309100018", "Olmazor", "Beruniy ko'chasi 41", 41.3442, 69.2060, 81, 1020, 275),
    ("Qoraqamish Fresh", '"Qoraqamish Fresh" MChJ', "309100019", "Olmazor", "Qoraqamish 2/4", 41.3615, 69.2221, 71, 880, 175),
    ("Chorsu Adolat", '"Chorsu Adolat Savdo" MChJ', "309100020", "Shayxontohur", "Navoiy ko'chasi 64", 41.3258, 69.2360, 93, 1740, 490),
    ("Labzak Market", '"Labzak Market" MChJ', "309100021", "Shayxontohur", "Labzak ko'chasi 19", 41.3310, 69.2612, 85, 1150, 305),
    ("Ko'kcha Gastro", "\"Ko'kcha Gastro\" XK", "309100022", "Shayxontohur", "Ko'kcha Darvoza 112", 41.3195, 69.2145, 69, 790, 160),
    ("Shota Rustaveli Savdo", '"Rustaveli Savdo" MChJ', "309100023", "Yakkasaroy", "Shota Rustaveli 55", 41.2815, 69.2540, 91, 1510, 430),
    ("Bobur Park Market", '"Bobur Park Retail" MChJ', "309100024", "Yakkasaroy", "Bobur ko'chasi 34", 41.2870, 69.2480, 83, 1070, 285),
    ("Oybek Baraka", '"Oybek Baraka" MChJ', "309100025", "Mirobod", "Oybek ko'chasi 28", 41.2962, 69.2755, 89, 1380, 395),
    ("Qo'yliq Fayz", "\"Qo'yliq Fayz Savdo\" MChJ", "309100026", "Mirobod", "Farg'ona yo'li 92", 41.2690, 69.3180, 74, 920, 205),
    ("Sergeli Zamin", '"Sergeli Zamin" MChJ', "309100027", "Sergeli", "Yangi Sergeli 16", 41.2240, 69.2215, 86, 1140, 315),
    ("Sputnik Bozorcha", '"Sputnik Bozorcha" XK', "309100028", "Sergeli", "Sputnik 7-mavze", 41.2175, 69.2340, 78, 830, 190),
    ("Uchtepa Oziq-Ovqat", '"Uchtepa Oziq-Ovqat" MChJ', "309100029", "Uchtepa", "Farhod 24-mavze", 41.2980, 69.1720, 87, 1210, 330),
    ("Beshqayrag'och Savdo", "\"Beshqayrag'och Savdo\" MChJ", "309100030", "Uchtepa", "Beshqayrag'och ko'chasi 9", 41.3125, 69.1640, 68, 740, 150),
]

DEMO_USERS = [
    ("Dilnoza Karimova", "+998 90 *** ** 42", 92, 1450),
    ("Azizbek Tursunov", "+998 93 *** ** 18", 88, 920),
    ("Madina Rahimova", "+998 97 *** ** 65", 91, 1100),
    ("Sardor Alimov", "+998 91 *** ** 09", 84, 650),
    ("Malika Yusupova", "+998 94 *** ** 77", 89, 1340),
    ("Jasur Xolmatov", "+998 99 *** ** 31", 72, 410),
    ("Nilufar Saidova", "+998 90 *** ** 54", 95, 1890),
    ("Boburbek Nazarov", "+998 93 *** ** 88", 65, 220),
    ("Zarina Rustamova", "+998 97 *** ** 12", 86, 780),
    ("Otabek Qodirov", "+998 91 *** ** 46", 81, 560),
]


def _generate_seed_evidence_images() -> list[str]:
    """Generate clean synthetic placeholder evidence photos so demo UI never has broken images."""
    seed_dir = UPLOAD_DIR / "seed"
    seed_dir.mkdir(parents=True, exist_ok=True)
    specs = [
        ("shelf_no_discount.png", "RASTA NARXI: 13 200 SO'M", "CHEGIRMA BELGISI YO'Q (Ilovada -15%)", (254, 242, 242), (185, 28, 28)),
        ("expired_yogurt.png", "YOGURT 400g — MUDDATI O'TGAN", "Yaroqlilik: 3 kun oldin tugagan", (255, 247, 237), (194, 65, 12)),
        ("price_mismatch.png", "RASTA: 12 800 / KASSA: 14 100", "Narx tafovuti: +1 300 so'm", (254, 252, 232), (161, 98, 7)),
        ("store_fixed_tag.png", "TUZATILDI: YANGI CHEGIRMA -15%", "Rasta narxi yangilandi: 11 220 so'm", (240, 253, 244), (21, 128, 61)),
    ]
    urls = []
    for fname, title, subtitle, bg, fg in specs:
        fpath = seed_dir / fname
        if not fpath.exists():
            img = Image.new("RGB", (640, 380), color=bg)
            draw = ImageDraw.Draw(img)
            draw.rectangle([20, 20, 620, 360], outline=fg, width=5)
            draw.rectangle([20, 20, 620, 95], fill=fg)
            draw.text((40, 48), "MIZAN AI — SINTETIK DALIL RASM (YUZLAR XIRALASHTIRILGAN)", fill=(255, 255, 255))
            draw.text((45, 150), title, fill=fg)
            draw.text((45, 210), subtitle, fill=(31, 41, 55))
            draw.text((45, 295), "Demo: sintetik ma'lumotlar | Chilonzor, Toshkent", fill=(107, 114, 128))
            img.save(fpath)
        urls.append(f"/uploads/seed/{fname}")

    # Also generate a tiny playable demo WAV audio clip for voice-message demos (zero external TTS API)
    demo_wav = seed_dir / "demo_voice.wav"
    if not demo_wav.exists():
        sample_rate = 16000
        duration_sec = 1.2
        num_samples = int(sample_rate * duration_sec)
        with wave.open(str(demo_wav), "w") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            frames = bytearray()
            for i in range(num_samples):
                t = i / sample_rate
                freq = 440.0 if t < 0.5 else 523.25
                val = int(6000 * math.sin(2 * math.pi * freq * t) * math.exp(-t * 1.5))
                frames.extend(struct.pack("<h", val))
            wf.writeframes(bytes(frames))

    return urls


def _last_12_months(ref_date: date) -> list[str]:
    months = []
    y, m = ref_date.year, ref_date.month
    for _ in range(12):
        months.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()
    return months


def _ensure_schema_columns(db: Session) -> None:
    """Safely adds newer columns (like store_prices.in_stock) to an existing SQLite DB."""
    try:
        cols = [row[1] for row in db.execute(text("PRAGMA table_info(store_prices)")).fetchall()]
        if cols and "in_stock" not in cols:
            db.execute(text("ALTER TABLE store_prices ADD COLUMN in_stock BOOLEAN NOT NULL DEFAULT 1"))
            db.commit()
    except Exception:
        pass


def seed_database(db: Session, force_reset: bool = False) -> dict:
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns(db)
    if force_reset:
        # Delete rows in reverse FK order inside the active session (avoids SQLite drop_all lock)
        for model in (
            CommitteeNotification,
            Notification,
            ShortageAlert,
            SearchEvent,
            RewardTransaction,
            ComplaintMessage,
            Complaint,
            PriceChangeEvent,
            StorePrice,
            RegionalPrice,
            User,
            Store,
            Product,
            Region,
        ):
            db.query(model).delete()
        db.commit()
    elif db.query(Store).count() > 0:
        return {"status": "already_seeded", "stores": db.query(Store).count()}

    rng = random.Random(20260401)
    now = datetime.utcnow()
    today = now.date()
    seed_photos = _generate_seed_evidence_images()

    # 1. Regions
    region_factors = {}
    for code, name_uz, row, col, lat, lon, factor in REGIONS_DATA:
        db.add(Region(code=code, name_uz=name_uz, tile_row=row, tile_col=col, lat=lat, lon=lon))
        region_factors[code] = factor

    # 2. Products
    product_bases = {}
    for code, name_uz, unit_uz, icon, base_price in PRODUCTS_DATA:
        db.add(Product(code=code, name_uz=name_uz, unit_uz=unit_uz, icon=icon))
        product_bases[code] = base_price
    db.flush()

    # 3. Regional Prices: 14 regions x 8 products x 12 months = 1,344 rows
    months = _last_12_months(today)
    for code, _, _, _, _, _, r_factor in REGIONS_DATA:
        for p_code, _, _, _, base_price in PRODUCTS_DATA:
            # Gentle seasonal / inflation curve over 12 months
            monthly_growth = {
                "milk": 0.004,
                "bread": 0.002,
                "sugar": 0.005,
                "beef": 0.006,
                "eggs": 0.003,
                "oil": 0.004,
                "flour": 0.002,
                "rice": 0.003,
            }[p_code]
            for idx, m_str in enumerate(months):
                noise = rng.uniform(-0.012, 0.012)
                trend = 1.0 + monthly_growth * (idx - 10)
                price = base_price * r_factor * trend * (1.0 + noise)

                # Explicit demo scenario signal: +10% milk spike in Samarkand in the latest month
                if code == "SAM" and p_code == "milk":
                    if idx == 10:
                        price = 12300
                    elif idx == 11:
                        price = 13580  # +10.4% MoM spike

                # Secondary modest rises for realistic analytics (e.g., sugar +5.2% in Tashkent, beef +4.5% in Bukhara)
                if code == "TSH" and p_code == "sugar" and idx == 11:
                    price = base_price * 1.095
                if code == "BUX" and p_code == "beef" and idx == 11:
                    price = base_price * 1.06

                rounded = int(round(price / 100.0) * 100)
                db.add(
                    RegionalPrice(
                        region_code=code,
                        product_code=p_code,
                        month=m_str,
                        avg_price_uzs=rounded,
                    )
                )

    # 4. Stores (30 fictional stores)
    stores: list[Store] = []
    for idx, (name, llc, tax_id, district, addr, lat, lon, rating, views, purchases) in enumerate(STORES_DATA, start=1):
        st = Store(
            id=idx,
            name=name,
            llc_name=llc,
            tax_id=tax_id,
            district=district,
            address=addr,
            lat=lat,
            lon=lon,
            honest_rating=rating,
            app_views=views,
            app_purchases=purchases,
        )
        db.add(st)
        stores.append(st)
    db.flush()

    namuna = stores[0]  # "Namuna Market" MChJ

    # 5. Store Prices + Discounts + Near-Expiry Deals
    for s_idx, st in enumerate(stores):
        for p_code, _, _, _, base_price in PRODUCTS_DATA:
            # Slight per-store price variation
            spread = rng.uniform(0.94, 1.07)
            reg_price = int(round((base_price * spread) / 100.0) * 100)
            disc_pct = 0

            # Demo Scenario Step 1: Namuna Market shows -15% on Milk (making it tempting on the list)
            if st.id == namuna.id and p_code == "milk":
                reg_price = 13200
                disc_pct = 15
            elif s_idx == 1 and p_code == "milk":  # Adolat Savdo (Fair Price 94)
                reg_price = 12200
                disc_pct = 5  # 11,590 UZS
            elif s_idx == 2 and p_code == "milk":  # Oqtepa Baraka (Honest Price 91)
                reg_price = 12400
                disc_pct = 4
            elif rng.random() < 0.16:
                disc_pct = rng.choice([5, 8, 10, 12, 15])

            disc_price = int(round((reg_price * (100 - disc_pct) / 100.0) / 50.0) * 50)
            db.add(
                StorePrice(
                    store_id=st.id,
                    product_code=p_code,
                    regular_price_uzs=reg_price,
                    discount_percent=disc_pct,
                    discounted_price_uzs=disc_price,
                    is_near_expiry=False,
                    expires_at=None,
                    updated_at=now - timedelta(hours=rng.randint(1, 36)),
                )
            )

    # Near-expiry items at Namuna Market (ready for Store Owner's Expiry Assistant)
    namuna_expiring = [
        ("milk", "Yogurt 400g (shaftolili)", 9500, 0, 2),
        ("milk", "Qatiq 500g (tabiiy)", 8000, 0, 1),
        ("milk", "Tvorog 250g (5%)", 14500, 0, 3),
        ("bread", "Baton non 350g", 5500, 30, 1),
    ]
    for p_code, label, reg_p, d_pct, days_left in namuna_expiring:
        d_price = int(round((reg_p * (100 - d_pct) / 100.0) / 50.0) * 50)
        db.add(
            StorePrice(
                store_id=namuna.id,
                product_code=p_code,
                item_label_uz=label,
                regular_price_uzs=reg_p,
                discount_percent=d_pct,
                discounted_price_uzs=d_price,
                is_near_expiry=True,
                expires_at=today + timedelta(days=days_left),
                updated_at=now - timedelta(hours=4),
            )
        )

    # Already-discounted near-expiry deals at Honest Price stores (shown in Consumer Discounts Feed)
    other_near_expiry = [
        (stores[1], "milk", "Yogurt 400g (qulupnayli)", 10000, 40, 2),
        (stores[2], "milk", "Kefir 1L (2.5%)", 12000, 35, 1),
        (stores[3], "eggs", "Tuxum 10 dona (saralangan)", 17000, 30, 2),
        (stores[4], "bread", "Javdar noni 400g", 6500, 45, 1),
        (stores[7], "milk", "Smetana 300g", 13000, 40, 2),
    ]
    for st, p_code, label, reg_p, d_pct, days_left in other_near_expiry:
        d_price = int(round((reg_p * (100 - d_pct) / 100.0) / 50.0) * 50)
        db.add(
            StorePrice(
                store_id=st.id,
                product_code=p_code,
                item_label_uz=label,
                regular_price_uzs=reg_p,
                discount_percent=d_pct,
                discounted_price_uzs=d_price,
                is_near_expiry=True,
                expires_at=today + timedelta(days=days_left),
                updated_at=now - timedelta(hours=3),
            )
        )

    # 6. Price Change Events (including the 5-store Sugar collusion cluster of +9% to +11% on the same day)
    collusion_day = today - timedelta(days=3)
    collusion_stores = [stores[0], stores[6], stores[12], stores[18], stores[25]]
    collusion_pcts = [9.4, 10.1, 10.5, 9.8, 10.9]
    for st, pct in zip(collusion_stores, collusion_pcts):
        old_p = 13000
        new_p = int(round(old_p * (1.0 + pct / 100.0) / 50.0) * 50)
        actual_pct = round(((new_p - old_p) / old_p) * 100.0, 2)
        db.add(
            PriceChangeEvent(
                store_id=st.id,
                product_code="sugar",
                event_date=collusion_day,
                old_price_uzs=old_p,
                new_price_uzs=new_p,
                pct_change=actual_pct,
            )
        )

    # Background normal price changes across 20 days
    for _ in range(95):
        st = rng.choice(stores)
        p_code = rng.choice([p[0] for p in PRODUCTS_DATA])
        day_offset = rng.randint(1, 25)
        ev_date = today - timedelta(days=day_offset)
        if p_code == "sugar" and ev_date == collusion_day:
            ev_date = today - timedelta(days=day_offset + 2)
        base_p = product_bases[p_code]
        pct = round(rng.uniform(-3.5, 3.8), 2)
        if abs(pct) < 0.5:
            pct = 1.6
        new_p = int(round(base_p * (1.0 + pct / 100.0) / 50.0) * 50)
        db.add(
            PriceChangeEvent(
                store_id=st.id,
                product_code=p_code,
                event_date=ev_date,
                old_price_uzs=base_p,
                new_price_uzs=new_p,
                pct_change=pct,
            )
        )

    # 7. Users
    users: list[User] = []
    for idx, (name, phone, trust, pts) in enumerate(DEMO_USERS, start=1):
        u = User(id=idx, display_name=name, phone_masked=phone, trust_score=trust, points_balance=pts)
        db.add(u)
        users.append(u)
    db.flush()

    dilnoza = users[0]

    # Seed reward transactions for Dilnoza (ONLY from purchases & redemptions — NEVER complaints)
    db.add_all(
        [
            RewardTransaction(
                user_id=dilnoza.id,
                store_id=stores[1].id,
                tx_type="earn_purchase",
                points=650,
                receipt_code="SLQ-2026-88412",
                amount_uzs=65000,
                description_uz="Adolat Savdo do'konida xarid keshbeki (Adolatli narx)",
                created_at=now - timedelta(days=9),
            ),
            RewardTransaction(
                user_id=dilnoza.id,
                store_id=stores[2].id,
                tx_type="earn_purchase",
                points=1100,
                receipt_code="SLQ-2026-90144",
                amount_uzs=110000,
                description_uz="Oqtepa Baraka do'konida xarid keshbeki (Adolatli narx)",
                created_at=now - timedelta(days=4),
            ),
            RewardTransaction(
                user_id=dilnoza.id,
                store_id=stores[1].id,
                tx_type="redeem_discount",
                points=-300,
                receipt_code=None,
                amount_uzs=3000,
                description_uz="Adolat Savdo do'konida 3 000 so'm chegirmaga almashtirildi",
                created_at=now - timedelta(days=2),
            ),
        ]
    )

    # 8. 200 Historical Complaints (EXACTLY 12 for Namuna Market in the last 30 days)
    complaint_templates = [
        ("discount_not_honored", "Ilovada -15% chegirma ko'rsatilgan, lekin kassada to'liq narx olindi.", "missing", "valid", ["Ilovadagi chegirma rastada yo'q", "Kassa narxi chegirmasiz"], 78),
        ("expired_product", "Sut mahsulotining yaroqlilik muddati 2 kun oldin tugagan.", "unclear", "expired", ["Yaroqlilik muddati o'tgan mahsulot rastada"], 88),
        ("price_mismatch", "Rasta yorlig'ida 12 400 so'm, kassada 13 800 so'm chiqdi.", "missing", "valid", ["Rasta va kassa narxi mos kelmaydi"], 74),
        ("other", "Mahsulot og'irligi yorliqdagidan kam chiqdi.", "unclear", "valid", ["Qadoq va yorliq bo'yicha nomuvofiqlik"], 58),
    ]

    # 8a. 12 historical complaints for Namuna Market within last 30 days
    # 10 committee-escalated (days 2..14) -> decayed rating starts at ~77 (below 80 Adolatli narx),
    # so +7 clean days restores it past 80+ cleanly during the live demo!
    namuna_day_offsets = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 19]
    for i in range(12):
        days_ago = namuna_day_offsets[i]
        created = now - timedelta(days=days_ago, hours=rng.randint(1, 6))
        c_type, desc, d_stat, e_stat, findings, risk = complaint_templates[i % 3]
        if i == 0:
            # One recent open complaint in Namuna Market inbox for 3-day anonymous mediation demo
            status = "open_store"
            deadline = now + timedelta(hours=62)
            is_esc = False
            reasons = []
            res_note = None
            res_photo = None
            res_at = None
        elif i <= 5:
            status = "escalated"
            deadline = created + timedelta(hours=72)
            is_esc = True
            reasons = ["repeat_offence_30d", "sla_timeout_3d"] if c_type != "expired_product" else ["repeat_offence_30d", "safety_expired_food"]
            res_note = None
            res_photo = None
            res_at = None
        elif i <= 10:
            status = "warning_sent"
            deadline = created + timedelta(hours=72)
            is_esc = True
            reasons = ["sla_timeout_3d"]
            res_note = None
            res_photo = None
            res_at = None
        else:
            status = "resolved_by_store"
            deadline = created + timedelta(hours=72)
            is_esc = False
            reasons = []
            res_note = "Rasta narxi yangilandi, xaridorga farq qaytarildi."
            res_photo = seed_photos[3]
            res_at = created + timedelta(hours=14)

        photo = seed_photos[1] if c_type == "expired_product" else (seed_photos[0] if c_type == "discount_not_honored" else seed_photos[2])
        db.add(
            Complaint(
                user_id=users[(i % (len(users) - 1)) + 1].id,
                store_id=namuna.id,
                product_code="milk" if i % 2 == 0 else rng.choice(["sugar", "bread", "eggs", "oil"]),
                complaint_type=c_type,
                description_text=desc,
                voice_audio_url="/uploads/seed/demo_voice.wav" if i == 0 else None,
                photo_urls=[photo],
                has_receipt=True,
                receipt_code=f"SLQ-NM-{202600 + i}",
                lat=namuna.lat + rng.uniform(-0.0004, 0.0004),
                lon=namuna.lon + rng.uniform(-0.0004, 0.0004),
                ai_discount_status=d_stat,
                ai_expiry_status=e_stat,
                ai_findings=findings,
                ai_risk_score=risk + rng.randint(-3, 5),
                ai_summary_uz=f"{namuna.llc_name} (STIR {namuna.tax_id}): {findings[0]}.",
                ai_reply_uz="Murojaatingiz qabul qilindi, dalillar tekshirilmoqda.",
                status=status,
                store_deadline_at=deadline,
                store_resolution_note=res_note,
                store_resolution_photo_url=res_photo,
                resolved_at=res_at,
                is_escalated=is_esc,
                escalation_reasons=reasons,
                inspector_decision="warning_sent" if status == "warning_sent" else None,
                inspector_note="Takroriy holat yuzasidan rasmiy ogohlantirish yuborildi." if status == "warning_sent" else None,
                decided_at=(created + timedelta(days=2)) if status == "warning_sent" else None,
                created_at=created,
            )
        )

    # 8b. Remaining 188 historical complaints across the other 29 stores
    other_stores = stores[1:]
    for i in range(188):
        # Slightly bias complaints toward lower-rated stores
        weights = [max(5, 105 - s.honest_rating) for s in other_stores]
        st = rng.choices(other_stores, weights=weights, k=1)[0]
        days_ago = rng.randint(1, 58)
        created = now - timedelta(days=days_ago, hours=rng.randint(0, 23))
        c_type, desc, d_stat, e_stat, findings, risk = rng.choice(complaint_templates)

        # Keep most resolved privately by honest stores; escalate ~12% (safety or 3-day SLA timeout)
        roll = rng.random()
        if c_type == "expired_product" and roll < 0.25 and days_ago <= 14:
            status = "escalated"
            is_esc = True
            reasons = ["safety_expired_food"]
            dec = None
        elif roll < 0.08 and days_ago <= 20:
            status = "escalated"
            is_esc = True
            reasons = ["sla_timeout_3d"]
            dec = None
        elif roll < 0.22:
            status = "warning_sent"
            is_esc = True
            reasons = ["sla_timeout_3d"]
            dec = "warning_sent"
        elif roll < 0.28:
            status = "closed_unfounded"
            is_esc = True
            reasons = ["sla_timeout_3d"]
            dec = "closed_unfounded"
        elif roll < 0.45:
            status = "cancelled_by_agreement"
            is_esc = False
            reasons = []
            dec = None
        else:
            status = "resolved_by_store"
            is_esc = False
            reasons = []
            dec = None

        photo = seed_photos[1] if c_type == "expired_product" else (seed_photos[0] if c_type == "discount_not_honored" else seed_photos[2])
        db.add(
            Complaint(
                user_id=rng.choice(users[1:]).id,
                store_id=st.id,
                product_code=rng.choice([p[0] for p in PRODUCTS_DATA]),
                complaint_type=c_type,
                description_text=desc,
                photo_urls=[photo],
                has_receipt=True,
                receipt_code=f"SLQ-HS-{300000 + i}",
                lat=st.lat + rng.uniform(-0.0005, 0.0005),
                lon=st.lon + rng.uniform(-0.0005, 0.0005),
                ai_discount_status=d_stat,
                ai_expiry_status=e_stat,
                ai_findings=findings,
                ai_risk_score=max(25, min(96, risk + rng.randint(-12, 8))),
                ai_summary_uz=f"{st.llc_name} (STIR {st.tax_id}): {findings[0]}.",
                ai_reply_uz="Murojaatingiz qabul qilindi, dalillar tekshirilmoqda.",
                status=status,
                store_deadline_at=created + timedelta(hours=72),
                store_resolution_note="Do'kon bilan kelishildi va bartaraf etildi." if status in ("resolved_by_store", "cancelled_by_agreement") else None,
                store_resolution_photo_url=seed_photos[3] if status == "resolved_by_store" else None,
                resolved_at=(created + timedelta(hours=rng.randint(2, 48))) if status in ("resolved_by_store", "cancelled_by_agreement") else None,
                is_escalated=is_esc,
                escalation_reasons=reasons,
                inspector_decision=dec,
                inspector_note="Inspektor tomonidan ko'rib chiqildi." if dec else None,
                decided_at=(created + timedelta(days=4)) if dec else None,
                created_at=created,
            )
        )

    db.flush()

    # Recalculate EVERY store's rating strictly according to active complaint count (last 30 days)
    for st in stores:
        recalculate_store_rating(db, st.id)

    # Seed an initial anonymous mediation chat message on Namuna Market's open complaint
    open_nm = db.query(Complaint).filter(Complaint.store_id == namuna.id, Complaint.status == "open_store").first()
    if open_nm:
        db.add_all(
            [
                ComplaintMessage(
                    complaint_id=open_nm.id,
                    sender_role="consumer",
                    message_uz="Assalomu alaykum, chekni biriktirdim. Ilovada -15% chegirma bor edi, lekin kassada to'liq narx olindi.",
                    created_at=now - timedelta(hours=8),
                ),
                ComplaintMessage(
                    complaint_id=open_nm.id,
                    sender_role="store",
                    message_uz="Uzr so'raymiz! Kassa tizimidagi xatolikni tekshiryapmiz. Chegirma farqini qaytarib berishga tayyormiz.",
                    created_at=now - timedelta(hours=5),
                ),
            ]
        )

    # 9. Demand / Search Events (anti-collusion safe: demand volume only, never prices)
    chilonzor_demand = [
        ("milk", 640, 18.4),
        ("eggs", 490, 12.1),
        ("sugar", 435, 9.6),
        ("bread", 520, 4.2),
        ("oil", 310, 6.8),
        ("beef", 285, 3.5),
        ("flour", 260, -1.4),
        ("rice", 240, 2.1),
    ]
    for p_code, count, pct_7d in chilonzor_demand:
        db.add(
            SearchEvent(
                district="Chilonzor",
                product_code=p_code,
                query_count=count,
                pct_change_7d=pct_7d,
                recorded_at=now - timedelta(hours=2),
            )
        )

    # 10. Initial welcome notification for Dilnoza
    db.add(
        Notification(
            user_id=dilnoza.id,
            role_target="consumer",
            message_uz="Xush kelibsiz, Dilnoza! Adolatli narx belgili do'konlardagi xaridlaringiz uchun keshbek ballari yig'ing.",
            created_at=now - timedelta(hours=5),
        )
    )

    db.commit()
    return {
        "status": "seeded",
        "regions": db.query(Region).count(),
        "products": db.query(Product).count(),
        "regional_prices": db.query(RegionalPrice).count(),
        "stores": db.query(Store).count(),
        "complaints": db.query(Complaint).count(),
        "namuna_complaints_30d": db.query(Complaint).filter(Complaint.store_id == namuna.id).count(),
        "price_change_events": db.query(PriceChangeEvent).count(),
    }


if __name__ == "__main__":
    session = SessionLocal()
    try:
        result = seed_database(session, force_reset=True)
        print("Seed completed:", result)
    finally:
        session.close()
