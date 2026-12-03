from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from app.config import UPLOAD_DIR
from app.database import SessionLocal, get_db
from app.seed import seed_database
from app.routers import consumer, store_owner, inspector, integrations, forecast, ml_lab


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        seed_database(db, force_reset=False)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Mizan AI — Raqobat va Iste'molchilar Huquqlari Demo API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(consumer.router)
app.include_router(store_owner.router)
app.include_router(inspector.router)
app.include_router(integrations.router)
app.include_router(forecast.router)
app.include_router(ml_lab.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "Mizan AI", "demo_synthetic_data": True}


@app.post("/api/demo/reset")
def reset_demo_data(db: Session = Depends(get_db)):
    """Re-seeds clean synthetic demo data between hackathon pitch runs."""
    result = seed_database(db, force_reset=True)
    return {"message_uz": "Demo ma'lumotlari boshlang'ich holatga qaytarildi.", "summary": result}
