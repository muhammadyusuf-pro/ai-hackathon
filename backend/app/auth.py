from fastapi import Header, HTTPException, status
from app.config import INSPECTOR_API_KEY


def require_inspector_key(x_api_key: str | None = Header(default=None, alias="X-API-Key")):
    if not x_api_key or x_api_key != INSPECTOR_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Inspektor API kaliti (X-API-Key) noto'g'ri yoki kiritilmagan.",
        )
    return True
