"""Phase 8 — REST Endpoints for Official Food Price & Inflation Forecasting."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.schemas import ForecastRequest, ForecastResponse
from app.services.forecasting_service import forecasting_service

router = APIRouter(prefix="/api/v1", tags=["Official Price Forecasting (ML)"])


@router.get("/forecast/status")
def get_forecast_status():
    """Returns trained model readiness, metadata, available official products/regions, and metrics."""
    return forecasting_service.get_status()


@router.post("/forecast", response_model=ForecastResponse)
def post_forecast(payload: ForecastRequest):
    """
    Predicts future average food price in UZS using the trained official SIAT ML model.
    Never returns hardcoded dummy predictions.
    """
    try:
        return forecasting_service.forecast_single(
            product=payload.product,
            region=payload.region,
            horizon=payload.horizon,
            market_type=payload.market_type,
            forecast_origin=payload.forecast_origin,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/forecast/trajectory")
def get_multi_horizon_trajectory(
    product: str = Query(...),
    region: str = Query(...),
    market_type: str = Query("markets"),
):
    """Returns 1-, 2-, and 3-month ahead forecasts from the unified model for Consumer charts."""
    try:
        return forecasting_service.forecast_multi_horizon(
            product=product,
            region=region,
            market_type=market_type,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/forecast/committee-outlook")
def get_committee_inflation_outlook(horizon: int = Query(1, ge=1, le=3)):
    """Aggregated expected food inflation (%) & high-risk alerts for the Competition Committee."""
    return forecasting_service.committee_inflation_outlook(horizon=horizon)
