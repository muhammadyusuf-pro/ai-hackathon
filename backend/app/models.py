from datetime import datetime, date
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    Date,
    ForeignKey,
    Text,
    JSON,
)
from sqlalchemy.orm import relationship
from app.database import Base


class Region(Base):
    __tablename__ = "regions"

    code = Column(String(10), primary_key=True)
    name_uz = Column(String(100), nullable=False)
    tile_row = Column(Integer, nullable=False)
    tile_col = Column(Integer, nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)


class Product(Base):
    __tablename__ = "products"

    code = Column(String(32), primary_key=True)
    name_uz = Column(String(100), nullable=False)
    unit_uz = Column(String(40), nullable=False)
    icon = Column(String(16), nullable=False, default="📦")


class RegionalPrice(Base):
    __tablename__ = "regional_prices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    region_code = Column(String(10), ForeignKey("regions.code"), nullable=False, index=True)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=False, index=True)
    month = Column(String(7), nullable=False, index=True)  # YYYY-MM
    avg_price_uzs = Column(Integer, nullable=False)


class Store(Base):
    __tablename__ = "stores"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(120), nullable=False)
    llc_name = Column(String(160), nullable=False)
    tax_id = Column(String(20), nullable=False, unique=True)  # Fake 9-digit STIR
    district = Column(String(80), nullable=False, index=True)
    address = Column(String(240), nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    honest_rating = Column(Integer, nullable=False, default=80)  # 0-100
    app_views = Column(Integer, nullable=False, default=0)
    app_purchases = Column(Integer, nullable=False, default=0)

    prices = relationship("StorePrice", back_populates="store", cascade="all, delete-orphan")


class StorePrice(Base):
    __tablename__ = "store_prices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    store_id = Column(Integer, ForeignKey("stores.id"), nullable=False, index=True)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=False, index=True)
    item_label_uz = Column(String(120), nullable=True)  # Optional specific SKU (e.g. "Yogurt 400g")
    regular_price_uzs = Column(Integer, nullable=False)
    discount_percent = Column(Integer, nullable=False, default=0)
    discounted_price_uzs = Column(Integer, nullable=False)
    in_stock = Column(Boolean, nullable=False, default=True)
    is_near_expiry = Column(Boolean, nullable=False, default=False)
    expires_at = Column(Date, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    store = relationship("Store", back_populates="prices")


class PriceChangeEvent(Base):
    __tablename__ = "price_change_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    store_id = Column(Integer, ForeignKey("stores.id"), nullable=False, index=True)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=False, index=True)
    event_date = Column(Date, nullable=False, index=True)
    old_price_uzs = Column(Integer, nullable=False)
    new_price_uzs = Column(Integer, nullable=False)
    pct_change = Column(Float, nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    display_name = Column(String(100), nullable=False)
    phone_masked = Column(String(30), nullable=False)
    trust_score = Column(Integer, nullable=False, default=88)  # 0-100
    points_balance = Column(Integer, nullable=False, default=1200)
    daily_complaint_count = Column(Integer, nullable=False, default=0)
    last_complaint_date = Column(Date, nullable=True)


class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    store_id = Column(Integer, ForeignKey("stores.id"), nullable=False, index=True)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=True)
    complaint_type = Column(String(40), nullable=False)  # discount_not_honored | expired_product | price_mismatch | other
    description_text = Column(Text, nullable=False, default="")
    voice_audio_url = Column(String(255), nullable=True)  # Direct playable audio attachment (no external STT/TTS API)
    photo_urls = Column(JSON, nullable=False, default=list)

    has_receipt = Column(Boolean, nullable=False, default=False)
    receipt_code = Column(String(64), nullable=True)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)

    # AI analysis fields
    ai_discount_status = Column(String(20), nullable=False, default="unclear")
    ai_expiry_status = Column(String(20), nullable=False, default="unclear")
    ai_findings = Column(JSON, nullable=False, default=list)
    ai_risk_score = Column(Integer, nullable=False, default=50)
    ai_summary_uz = Column(Text, nullable=False, default="")
    ai_reply_uz = Column(Text, nullable=False, default="")

    # Lifecycle & SLA
    status = Column(String(32), nullable=False, default="open_store", index=True)
    # open_store | cancelled_by_agreement | resolved_by_store | escalated | warning_sent | inspection_scheduled | closed_unfounded
    store_deadline_at = Column(DateTime, nullable=False)
    store_resolution_note = Column(Text, nullable=True)
    store_resolution_photo_url = Column(String(255), nullable=True)
    resolved_at = Column(DateTime, nullable=True)

    # Escalation & Inspector / Business Ombudsman
    is_escalated = Column(Boolean, nullable=False, default=False, index=True)
    escalation_reasons = Column(JSON, nullable=False, default=list)
    inspector_decision = Column(String(40), nullable=True)
    inspector_note = Column(Text, nullable=True)
    decided_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class ComplaintMessage(Base):
    """
    Anonymous mediation chat between Consumer ('Anonim iste'molchi') and Store Host
    during the 3-day private resolution window.
    """
    __tablename__ = "complaint_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id"), nullable=False, index=True)
    sender_role = Column(String(20), nullable=False)  # consumer | store
    message_uz = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class RewardTransaction(Base):
    __tablename__ = "reward_transactions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    store_id = Column(Integer, ForeignKey("stores.id"), nullable=True)
    tx_type = Column(String(32), nullable=False)  # earn_purchase | redeem_discount
    points = Column(Integer, nullable=False)
    receipt_code = Column(String(64), nullable=True)
    amount_uzs = Column(Integer, nullable=False, default=0)
    description_uz = Column(String(240), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SearchEvent(Base):
    __tablename__ = "search_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    district = Column(String(80), nullable=False, index=True)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=False, index=True)
    query_count = Column(Integer, nullable=False, default=0)
    pct_change_7d = Column(Float, nullable=False, default=0.0)
    recorded_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class ShortageAlert(Base):
    __tablename__ = "shortage_alerts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    region_code = Column(String(10), ForeignKey("regions.code"), nullable=False)
    product_code = Column(String(32), ForeignKey("products.code"), nullable=False)
    demand_signal_uz = Column(Text, nullable=False)
    sent_by = Column(String(80), nullable=False, default="Qo'mita inspektori")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    store_id = Column(Integer, ForeignKey("stores.id"), nullable=True, index=True)
    role_target = Column(String(20), nullable=False)  # consumer | store | inspector
    message_uz = Column(Text, nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class CommitteeNotification(Base):
    """
    Structured, deduplicated Competition Committee alert feed covering:
    - Wholesale & retail multi-factor cartel detections (price + ML forecast divergence + stock withholding)
    - Regional Isolation Forest price anomalies
    - Live store stock-out / supply withholding events
    - High-inflation official SIAT ML forecast warnings
    """
    __tablename__ = "committee_notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    alert_key = Column(String(120), nullable=False, unique=True, index=True)
    category = Column(String(32), nullable=False, index=True)  # cartel | anomaly | stock_alert | ml_forecast
    severity = Column(String(16), nullable=False, default="high")  # critical | high | medium
    title_uz = Column(String(220), nullable=False)
    message_uz = Column(Text, nullable=False)
    region_code = Column(String(16), nullable=True)
    product_code = Column(String(32), nullable=True)
    confidence_score = Column(Float, nullable=True)
    factors_json = Column(JSON, nullable=False, default=dict)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    acknowledged_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
