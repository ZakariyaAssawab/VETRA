# VETRA

VETRA is a live multi-equity options and quantitative analytics terminal built with React, FastAPI, and Yahoo Finance market data. It combines Black-Scholes-Merton pricing, live option chains, Greeks, scenario analysis, and a multi-company market overview.

## Interface

### Options Pricer & Greeks

![VETRA options pricer and Greeks workbench](Frontend/public/vetra-pricer.png)

### Company Matrix

![VETRA company matrix](Frontend/public/vetra-company-matrix.png)

### Live Option Chain & IV Smile

![VETRA live option chain](Frontend/public/vetra-option-chain.png)

### Scenario Heatmap

![VETRA 2D scenario heatmap](Frontend/public/vetra-scenario-heatmap.png)

## Features

- Black-Scholes-Merton call and put valuation
- Live spot, strike, maturity, volatility, and yield controls
- Delta, gamma, theta, vega, rho, vanna, charm, and option P&L analysis
- Live Yahoo Finance option chains and implied volatility
- 18-company market overview
- 2D spot and volatility scenario heatmaps
- Dark and light themes

## Local Development

### Backend

```bash
python -m pip install -r Backend/requirements.txt
python -m uvicorn Backend.app:app --host 127.0.0.1 --port 8010
```

### Frontend

```bash
cd Frontend
npm install
npm run dev
```

Open `http://localhost:5173`.
