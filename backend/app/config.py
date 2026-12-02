import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'mizan.db').as_posix()}")
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Inspector authentication
INSPECTOR_API_KEY = os.getenv("INSPECTOR_API_KEY", "mizan-committee-2026-demo")

# Business rules
HONEST_PRICE_THRESHOLD = 80
REPEAT_OFFENCE_THRESHOLD_30D = 10
STORE_SLA_HOURS = 72  # 3-day private mediation window before escalating to Committee / Business Ombudsman
DAILY_COMPLAINT_LIMIT = 5

# Fallback demo location: Chilonzor, Tashkent
DEMO_LAT = 41.2856
DEMO_LON = 69.2036
