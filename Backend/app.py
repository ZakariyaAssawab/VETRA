"""
FastAPI Backend for QuantPulse — Black-Scholes-Merton & Mega-Cap Equities Dashboard.
Serves both REST APIs under `/api/*` and the compiled SPA frontend on `0.0.0.0:8000`.
"""

from __future__ import annotations

import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Ensure the companion pricing module is importable from the workspace root.
ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import black_scholes_pricer as bsm  # noqa: E402

# Session-tracked extra custom tickers added dynamically by the user
EXTRA_TICKERS: list[str] = []


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Pre-warm market overview and default AAPL data on startup for instant first load."""
    try:
        bsm.get_all_companies_overview(EXTRA_TICKERS)
        bsm.get_company_detail("AAPL")
        bsm.get_option_chain_analytics("AAPL", target_days=30)
    except Exception as exc:
        print(f"[QuantPulse Startup Warning] Initial pre-warm note: {exc}")
    yield


app = FastAPI(
    title="QuantPulse BSM Equity & Options Analytics API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AddTickerRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=12)


class CalculateRequest(BaseModel):
    ticker: str = "AAPL"
    spot: float = Field(..., gt=0)
    strike: float = Field(..., gt=0)
    maturity_days: int = Field(..., ge=1, le=1825)
    risk_free_rate: float = Field(..., ge=-0.05, le=0.50)
    dividend_yield: float = Field(..., ge=0.0, le=0.30)
    volatility: float = Field(..., gt=0.001, le=5.0)
    option_type: Literal["call", "put"] = "call"


def _legacy_script_simulation(
    spot: float,
    strike: float,
    maturity_days: int,
    r: float,
    vix: float,
    option_type: str,
) -> dict[str, Any]:
    """
    Reproduce exact outputs of the user's original script on the current contract
    so the Code Audit tab can prove the exact quantitative impact live!
    """
    t = maturity_days / 365.0
    d1, d2, call_p, put_p = bsm.black_scholes_price(spot, strike, t, r, 0.0, max(vix, 0.01))
    div_disc = 1.0
    disc = bsm.math.exp(-r * t)
    pdf_d1 = bsm.NORMAL_DIST.pdf(d1)
    sqrt_t = bsm.math.sqrt(t)

    # Bug 1 in original code: delta_call >= 0 is ALWAYS True, theta_call & rho_call always returned!
    delta_call = div_disc * bsm.NORMAL_DIST.cdf(d1)
    theta_call_unscaled = (
        -spot * pdf_d1 * vix / (2.0 * sqrt_t)
        - r * strike * disc * bsm.NORMAL_DIST.cdf(d2)
    )
    vega_unscaled = spot * pdf_d1 * sqrt_t
    rho_call_unscaled = strike * t * disc * bsm.NORMAL_DIST.cdf(d2)

    # Bug 2 in original code: payoff = intrinsic - premium at entry
    premium = call_p if option_type == "call" else put_p
    intrinsic = max(spot - strike, 0.0) if option_type == "call" else max(strike - spot, 0.0)
    payoff = intrinsic - premium
    old_moneyness = "in the money" if payoff > 0 else ("out of the money" if payoff < 0 else "breakeven")

    return {
        "volatility_used_vix": round(vix, 4),
        "call_price": round(call_p, 4),
        "put_price": round(put_p, 4),
        "selected_premium": round(premium, 4),
        "reported_moneyness": old_moneyness,
        "reported_delta": round(delta_call, 4),
        "reported_theta_unscaled": round(theta_call_unscaled, 4),
        "reported_vega_unscaled": round(vega_unscaled, 4),
        "reported_rho_unscaled": round(rho_call_unscaled, 4),
        "plot_range_covered_spot": 40.0 <= spot <= 200.0,
    }


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {"status": "ok", "extra_tickers": EXTRA_TICKERS}


@app.get("/api/overview")
def api_overview() -> dict[str, Any]:
    try:
        return bsm.get_all_companies_overview(EXTRA_TICKERS)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/tickers")
def api_add_ticker(req: AddTickerRequest) -> dict[str, Any]:
    sym = req.ticker.upper().strip()
    try:
        detail = bsm.get_company_detail(sym)
        if sym not in bsm.BIG_COMPANIES and sym not in EXTRA_TICKERS:
            EXTRA_TICKERS.append(sym)
        overview = bsm.get_all_companies_overview(EXTRA_TICKERS)
        return {"added": sym, "detail": detail, "overview": overview}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not load ticker '{sym}': {exc}") from exc


@app.post("/api/refresh")
def api_refresh() -> dict[str, Any]:
    bsm.clear_market_cache()
    overview = bsm.get_all_companies_overview(EXTRA_TICKERS)
    return overview


@app.get("/api/company/{ticker}")
def api_company_detail(ticker: str) -> dict[str, Any]:
    try:
        return bsm.get_company_detail(ticker)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/chain/{ticker}")
def api_option_chain(
    ticker: str,
    expiry: str | None = Query(default=None),
    target_days: int = Query(default=30, ge=1, le=1825),
    volatility: float | None = Query(default=None),
) -> dict[str, Any]:
    try:
        return bsm.get_option_chain_analytics(
            ticker=ticker,
            expiry=expiry,
            target_days=target_days,
            volatility_override=volatility,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/calculate")
def api_calculate(req: CalculateRequest) -> dict[str, Any]:
    t_years = req.maturity_days / 365.0
    d1, d2, call_p, put_p = bsm.black_scholes_price(
        spot=req.spot,
        strike=req.strike,
        time_to_maturity=t_years,
        risk_free_rate=req.risk_free_rate,
        dividend_yield=req.dividend_yield,
        volatility=req.volatility,
    )
    greeks = bsm.black_scholes_greeks(
        spot=req.spot,
        strike=req.strike,
        time_to_maturity=t_years,
        risk_free_rate=req.risk_free_rate,
        dividend_yield=req.dividend_yield,
        volatility=req.volatility,
        option_type=req.option_type,
    )
    premium = call_p if req.option_type == "call" else put_p
    money = bsm.get_option_moneyness(req.spot, req.strike, req.option_type, premium)
    match = bsm.get_market_option_match(
        ticker=req.ticker,
        strike=req.strike,
        maturity_days=req.maturity_days,
        option_type=req.option_type,
        volatility=req.volatility,
    )
    macro = bsm.get_macro_benchmarks()
    legacy = _legacy_script_simulation(
        spot=req.spot,
        strike=req.strike,
        maturity_days=req.maturity_days,
        r=req.risk_free_rate,
        vix=float(macro["vix"]),
        option_type=req.option_type,
    )

    return {
        "d1": round(d1, 6),
        "d2": round(d2, 6),
        "call_price": round(call_p, 4),
        "put_price": round(put_p, 4),
        "selected_price": round(premium, 4),
        "greeks": greeks,
        "moneyness": money,
        "market_match": match,
        "legacy_comparison": legacy,
    }


@app.get("/api/download-code")
def api_download_code():
    script_path = ROOT_DIR / "black_scholes_pricer.py"
    if not script_path.exists():
        raise HTTPException(status_code=404, detail="Script file not found.")
    return FileResponse(
        path=str(script_path),
        media_type="text/x-python",
        filename="black_scholes_pricer.py",
    )


# Serve the built React SPA, supporting both the build output and checked-in asset casing.
PROJECT_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIST = next(
    (path for path in (PROJECT_DIR / "static", PROJECT_DIR / "Static") if path.is_dir()),
    PROJECT_DIR / "static",
)
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}", response_model=None)
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        return JSONResponse({"detail": "Not found"}, status_code=404)
    target = FRONTEND_DIST / full_path
    if full_path and target.exists() and target.is_file():
        return FileResponse(str(target))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return JSONResponse({"status": "Frontend build in progress"}, status_code=200)
