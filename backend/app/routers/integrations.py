from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.integrations import verify_soliq_receipt, verify_product_marking

router = APIRouter(prefix="/api/integrations", tags=["Mock Government Integrations"])


class SoliqVerifyRequest(BaseModel):
    qr_code: str = "SLQ-2026-HALOL-7741"
    store_id: Optional[int] = None


class MarkingVerifyRequest(BaseModel):
    marking_code: str = "UZ-MARK-YOG-EXP-003"


@router.post("/soliq/verify-receipt")
def api_verify_soliq_receipt(payload: SoliqVerifyRequest, db: Session = Depends(get_db)):
    return verify_soliq_receipt(db, payload.qr_code, payload.store_id)


@router.post("/marking/verify-product")
def api_verify_product_marking(payload: MarkingVerifyRequest):
    return verify_product_marking(payload.marking_code)
