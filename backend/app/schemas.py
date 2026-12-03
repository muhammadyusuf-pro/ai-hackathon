"""Pydantic schemas for Mizan AI official food price forecasting API (Phase 8)."""
from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


class ForecastRequest(BaseModel):
    product: str = Field(..., min_length=1, examples=["potato"])
    region: str = Field(..., min_length=1, examples=["Samarkand"])
    horizon: Literal[1, 2, 3] = Field(default=1, description="Forecast horizon in months (1, 2, or 3)")
    market_type: str = Field(default="markets", description="markets | stores | markets_and_stores | unknown")
    forecast_origin: Optional[str] = Field(default=None, description="Optional YYYY-MM origin date")


class ForecastResponse(BaseModel):
    product: str
    region: str
    market_type: str
    unit: str
    forecast_origin: str
    horizon: int
    target_month: str
    last_official_price_uzs: float
    predicted_price_uzs: float
    expected_inflation_pct: float
    prediction_interval_90_uzs: Optional[list[float]] = None
    model_name: str
    model_version: str
    currency: str = "UZS"
