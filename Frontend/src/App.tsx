import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  CompanyDetail,
  CompanySummary,
  MacroBenchmarks,
  OptionChainPayload,
  OptionType,
  PositionSide,
  VolSource,
} from './types';
import { computeBSM, computePositionPnL } from './lib/bsMath';
import { InteractiveLineChart } from './components/InteractiveLineChart';
import { CompanyMatrixTab } from './components/CompanyMatrixTab';
import { OptionChainTab } from './components/OptionChainTab';
import { HeatmapTab } from './components/HeatmapTab';
import {
  Activity,
  BarChart3,
  Calculator,
  Grid3X3,
  Layers,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

type ActiveTab = 'pricer' | 'matrix' | 'chain' | 'heatmap';
type GreekChartMode = 'delta' | 'gamma' | 'theta' | 'vega' | 'rho';

export const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('pricer');

  // Market data state
  const [macro, setMacro] = useState<MacroBenchmarks | null>(null);
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [selectedTicker, setSelectedTicker] = useState<string>('AAPL');
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [chain, setChain] = useState<OptionChainPayload | null>(null);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [loadingChain, setLoadingChain] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Add ticker input
  const [newTickerInput, setNewTickerInput] = useState('');
  const [addingTicker, setAddingTicker] = useState(false);

  // Interactive Option Pricer Controls
  const [optionType, setOptionType] = useState<OptionType>('call');
  const [positionSide, setPositionSide] = useState<PositionSide>('long');
  const [contracts, setContracts] = useState<number>(1);
  const [spotOverride, setSpotOverride] = useState<number>(346.9);
  const [strike, setStrike] = useState<number>(345.0);
  const [maturityDays, setMaturityDays] = useState<number>(30);
  const [volSource, setVolSource] = useState<VolSource>('iv');
  const [volatility, setVolatility] = useState<number>(0.28);
  const [riskFreeRate, setRiskFreeRate] = useState<number>(0.0402);
  const [dividendYield, setDividendYield] = useState<number>(0.0031);
  const [greekChartMode, setGreekChartMode] = useState<GreekChartMode>('delta');

  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) html.classList.add('dark');
    else html.classList.remove('dark');
  }, [darkMode]);

  // Fetch initial 18-company overview
  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/overview');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMacro(data.macro);
      setCompanies(data.companies || []);
      setErrorBanner(null);
    } catch (err: any) {
      setErrorBanner(`Failed to fetch market overview: ${err.message}`);
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  // Load selected company details & option chain
  const loadCompany = useCallback(async (ticker: string) => {
    setLoadingDetail(true);
    setLoadingChain(true);
    try {
      const res = await fetch(`/api/company/${encodeURIComponent(ticker)}`);
      if (!res.ok) throw new Error(`Could not fetch ${ticker}`);
      const d: CompanyDetail = await res.json();
      setDetail(d);

      // Initialize interactive parameters smoothly around new stock
      const roundedStrike =
        d.spot >= 100
          ? Math.round(d.spot / 5) * 5
          : d.spot >= 25
          ? Math.round(d.spot / 2.5) * 2.5
          : Math.round(d.spot);
      setSpotOverride(d.spot);
      setStrike(roundedStrike);
      setRiskFreeRate(d.risk_free_rate);
      setDividendYield(d.dividend_yield);
      setVolSource('iv');
      setVolatility(d.chain_atm_iv > 0 ? d.chain_atm_iv : d.hv_30d);

      // Fetch live option chain (~30d)
      const chRes = await fetch(
        `/api/chain/${encodeURIComponent(ticker)}?target_days=30&volatility=${
          d.chain_atm_iv > 0 ? d.chain_atm_iv : d.hv_30d
        }`
      );
      if (chRes.ok) {
        const chData: OptionChainPayload = await chRes.json();
        setChain(chData);
      }
      setErrorBanner(null);
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setLoadingDetail(false);
      setLoadingChain(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    loadCompany(selectedTicker);
  }, [selectedTicker, loadCompany]);

  const handleSelectCompany = (ticker: string, switchToPricer = false) => {
    setSelectedTicker(ticker);
    if (switchToPricer) setActiveTab('pricer');
  };

  const handleSelectVolSource = (src: VolSource) => {
    setVolSource(src);
    if (!detail) return;
    if (src === 'iv') setVolatility(detail.chain_atm_iv);
    else if (src === 'hv30') setVolatility(detail.hv_30d);
    else if (src === 'hv252') setVolatility(detail.hv_252d);
    else if (src === 'vix') setVolatility(detail.vix);
  };

  const handleSelectExpiry = async (expiry: string) => {
    if (!detail) return;
    setLoadingChain(true);
    try {
      const res = await fetch(
        `/api/chain/${encodeURIComponent(detail.ticker)}?expiry=${encodeURIComponent(
          expiry
        )}&volatility=${volatility}`
      );
      if (res.ok) {
        const chData: OptionChainPayload = await res.json();
        setChain(chData);
      }
    } finally {
      setLoadingChain(false);
    }
  };

  const handleAddTicker = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = newTickerInput.trim().toUpperCase();
    if (!sym) return;
    setAddingTicker(true);
    try {
      const res = await fetch('/api/tickers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: sym }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Invalid symbol ${sym}`);
      setCompanies(data.overview.companies);
      setMacro(data.overview.macro);
      setNewTickerInput('');
      setSelectedTicker(sym);
      setActiveTab('pricer');
      setErrorBanner(null);
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setAddingTicker(false);
    }
  };

  const handleRefreshLive = async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/refresh', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setCompanies(data.companies || []);
        setMacro(data.macro);
      }
      await loadCompany(selectedTicker);
    } finally {
      setLoadingOverview(false);
    }
  };

  const handleLoadContractIntoPricer = (
    k: number,
    dte: number,
    side: OptionType,
    solvedIv: number | null
  ) => {
    setStrike(k);
    setMaturityDays(Math.max(1, dte));
    setOptionType(side);
    if (solvedIv && solvedIv > 0.01) {
      setVolSource('custom');
      setVolatility(solvedIv);
    }
    setActiveTab('pricer');
  };

  // Real-time 60FPS Black-Scholes-Merton Valuation
  const bsm = useMemo(
    () =>
      computeBSM(
        spotOverride,
        strike,
        maturityDays,
        riskFreeRate,
        dividendYield,
        volatility,
        optionType
      ),
    [spotOverride, strike, maturityDays, riskFreeRate, dividendYield, volatility, optionType]
  );

  // Closest contract from currently loaded live option chain
  const nearestLiveContract = useMemo(() => {
    if (!chain || chain.ticker !== selectedTicker) return null;
    const list = optionType === 'call' ? chain.calls : chain.puts;
    if (!list.length) return null;
    const best = list.reduce((prev, curr) =>
      Math.abs(curr.strike - strike) < Math.abs(prev.strike - strike) ? curr : prev
    );
    const exactContractBsm = computeBSM(
      spotOverride,
      best.strike,
      chain.actual_days,
      riskFreeRate,
      dividendYield,
      volatility,
      optionType
    );
    return {
      contract: best,
      expiry: chain.expiry,
      actualDays: chain.actual_days,
      exactBsPrice: exactContractBsm.selectedPrice,
      edge: best.mid - exactContractBsm.selectedPrice,
    };
  }, [chain, selectedTicker, optionType, strike, spotOverride, riskFreeRate, dividendYield, volatility]);

  // Precompute Spot Grid Curves for Interactive Charts (75 smooth points)
  const curveBundle = useMemo(() => {
    const center = 0.5 * (spotOverride + strike);
    const minS = Math.max(1, center * 0.68);
    const maxS = center * 1.32;
    const n = 75;
    const xs: number[] = [];
    const callCurve: number[] = [];
    const putCurve: number[] = [];
    const intrinsicCurve: number[] = [];
    const pnlToday: number[] = [];
    const pnlMidLife: number[] = [];
    const pnlExpiry: number[] = [];
    const deltaCallArr: number[] = [];
    const deltaPutArr: number[] = [];
    const gammaArr: number[] = [];
    const thetaArr: number[] = [];
    const vegaArr: number[] = [];
    const rhoArr: number[] = [];

    const entryPrice = bsm.selectedPrice;

    for (let i = 0; i < n; i++) {
      const s = minS + (i / (n - 1)) * (maxS - minS);
      xs.push(s);
      const t0 = computeBSM(s, strike, maturityDays, riskFreeRate, dividendYield, volatility, optionType);
      const tHalf = computeBSM(
        s,
        strike,
        Math.max(0.25, maturityDays * 0.5),
        riskFreeRate,
        dividendYield,
        volatility,
        optionType
      );
      const intr = optionType === 'call' ? Math.max(0, s - strike) : Math.max(0, strike - s);

      callCurve.push(t0.callPrice);
      putCurve.push(t0.putPrice);
      intrinsicCurve.push(intr);

      pnlToday.push(computePositionPnL(t0.selectedPrice, entryPrice, positionSide, contracts));
      pnlMidLife.push(computePositionPnL(tHalf.selectedPrice, entryPrice, positionSide, contracts));
      pnlExpiry.push(computePositionPnL(intr, entryPrice, positionSide, contracts));

      deltaCallArr.push(t0.deltaCall);
      deltaPutArr.push(t0.deltaPut);
      gammaArr.push(t0.gamma);
      thetaArr.push(t0.theta);
      vegaArr.push(t0.vega);
      rhoArr.push(t0.rho);
    }

    return {
      xs,
      callCurve,
      putCurve,
      intrinsicCurve,
      pnlToday,
      pnlMidLife,
      pnlExpiry,
      deltaCallArr,
      deltaPutArr,
      gammaArr,
      thetaArr,
      vegaArr,
      rhoArr,
    };
  }, [
    spotOverride,
    strike,
    maturityDays,
    riskFreeRate,
    dividendYield,
    volatility,
    optionType,
    bsm.selectedPrice,
    positionSide,
    contracts,
  ]);

  const showSidebar = activeTab === 'pricer' || activeTab === 'heatmap';
  const intrinsicPct =
    bsm.selectedPrice > 1e-6 ? Math.min(100, (bsm.intrinsicValue / bsm.selectedPrice) * 100) : 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Top Institutional Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0E1420]/95 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <img
              src={
                darkMode
                  ? '/vetra-logo-white-transparent.png'
                  : '/vetra-logo-black-transparent.png'
              }
              alt="VETRA"
              className="h-10 w-auto max-w-[150px] object-contain"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight">
                  VETRA Options Terminal
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-500">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE YFINANCE
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Black-Scholes-Merton Multi-Equity Valuation, Live Option Chains & Greeks Analytics
              </p>
            </div>
          </div>

          {/* Macro Rates & VIX Strip */}
          {macro && (
            <div className="hidden xl:flex items-center gap-5 px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#141C2B] border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
              <div>
                <span className="text-slate-400 mr-1.5">S&P VIX:</span>
                <span className="font-bold text-amber-400">{(macro.vix * 100).toFixed(2)}%</span>
              </div>
              <div className="h-3.5 w-px bg-slate-300 dark:bg-slate-700" />
              <div>
                <span className="text-slate-400 mr-1.5">13W T-BILL (r):</span>
                <span className="font-bold text-sky-400">
                  {(macro.risk_free_rate * 100).toFixed(2)}%
                </span>
              </div>
              <div className="h-3.5 w-px bg-slate-300 dark:bg-slate-700" />
              <div>
                <span className="text-slate-400 mr-1.5">10Y UST:</span>
                <span className="font-bold">{(macro.ten_year_yield * 100).toFixed(2)}%</span>
              </div>
            </div>
          )}

          {/* Right Controls: Add Ticker + Refresh + Theme */}
          <div className="flex items-center gap-2">
            <form onSubmit={handleAddTicker} className="flex items-center">
              <input
                type="text"
                value={newTickerInput}
                onChange={(e) => setNewTickerInput(e.target.value)}
                placeholder="Add ticker (e.g. SPY)..."
                className="w-36 sm:w-44 px-2.5 py-1.5 text-xs font-mono uppercase rounded-l-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={addingTicker}
                className="px-2.5 py-1.5 rounded-r-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1 transition disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <button
              onClick={handleRefreshLive}
              title="Refresh Live Yahoo Finance Quotes"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <RefreshCw
                className={`w-4 h-4 text-slate-600 dark:text-slate-300 ${
                  loadingOverview || loadingDetail ? 'animate-spin text-sky-400' : ''
                }`}
              />
            </button>

            <button
              onClick={() => setDarkMode(!darkMode)}
              title="Toggle Dark / Light Mode"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>
          </div>
        </div>

        {/* Live 18+ Big Companies Horizontal Ticker Ribbon */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-100/70 dark:bg-[#090D14]">
          <div className="max-w-[1600px] mx-auto px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto">
            {companies.map((c) => {
              const active = c.ticker === selectedTicker;
              const up = c.change_pct >= 0;
              return (
                <button
                  key={c.ticker}
                  onClick={() => handleSelectCompany(c.ticker)}
                  className={`shrink-0 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums flex items-center gap-2 transition ${
                    active
                      ? 'bg-sky-500 text-white font-bold shadow-sm'
                      : 'bg-white dark:bg-[#121927] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <span className="font-bold">{c.ticker}</span>
                  <span>${c.spot.toFixed(2)}</span>
                  <span
                    className={`text-[10.5px] ${
                      active
                        ? 'text-white/95'
                        : up
                        ? 'text-emerald-500'
                        : 'text-rose-500'
                    }`}
                  >
                    {up ? '+' : ''}
                    {c.change_pct.toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Workspace Navigation Tabs */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1420]">
          <div className="max-w-[1600px] mx-auto px-4 flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['pricer', 'Pricer & Greeks Workbench', Calculator],
                ['matrix', `All Big Companies (${companies.length})`, BarChart3],
                ['chain', 'Live Option Chain & IV Smile', Layers],
                ['heatmap', '2D Scenario Heatmap', Grid3X3],
              ] as [ActiveTab, string, React.FC<{ className?: string }>][]
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 border-b-2 whitespace-nowrap transition ${
                    active
                      ? 'border-sky-500 text-sky-500 dark:text-sky-400'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Optional Error Notification */}
      {errorBanner && (
        <div className="max-w-[1600px] w-full mx-auto px-4 pt-3">
          <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-4 py-2 text-xs text-rose-400 flex items-center justify-between">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)} className="underline ml-4">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-[1600px] w-full mx-auto px-4 py-5 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive Left Parameter Control Dock */}
          {showSidebar && (
            <aside className="lg:col-span-3 space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 shadow-sm">
              {/* Active Stock Card */}
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black font-mono">
                        {detail?.ticker ?? selectedTicker}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {detail?.sector ?? 'Equity'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {detail?.name ?? 'Loading...'}
                    </div>
                  </div>
                  {detail && (
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-lg font-bold">${detail.spot.toFixed(2)}</div>
                      <div
                        className={`text-xs font-semibold flex items-center justify-end gap-0.5 ${
                          detail.change_pct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {detail.change_pct >= 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {detail.change_pct >= 0 ? '+' : ''}
                        {detail.change_pct.toFixed(2)}%
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Call / Put & Long / Short Toggles */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] grid grid-cols-2 gap-1">
                  <button
                    onClick={() => setOptionType('call')}
                    className={`py-1.5 rounded-md text-xs font-bold transition ${
                      optionType === 'call'
                        ? 'bg-sky-500 text-white shadow'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    CALL
                  </button>
                  <button
                    onClick={() => setOptionType('put')}
                    className={`py-1.5 rounded-md text-xs font-bold transition ${
                      optionType === 'put'
                        ? 'bg-rose-500 text-white shadow'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    PUT
                  </button>
                </div>

                <div className="p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] grid grid-cols-2 gap-1">
                  <button
                    onClick={() => setPositionSide('long')}
                    className={`py-1.5 rounded-md text-xs font-bold transition ${
                      positionSide === 'long'
                        ? 'bg-emerald-500 text-white shadow'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    LONG
                  </button>
                  <button
                    onClick={() => setPositionSide('short')}
                    className={`py-1.5 rounded-md text-xs font-bold transition ${
                      positionSide === 'short'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    SHORT
                  </button>
                </div>
              </div>

              {/* Underlying Spot S Slider */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Spot Price (S)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={Number(spotOverride.toFixed(2))}
                    onChange={(e) => setSpotOverride(Math.max(1, Number(e.target.value) || 1))}
                    className="w-24 text-right font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <input
                  type="range"
                  min={Math.max(1, (detail?.spot ?? 100) * 0.6)}
                  max={(detail?.spot ?? 100) * 1.4}
                  step="0.25"
                  value={spotOverride}
                  onChange={(e) => setSpotOverride(Number(e.target.value))}
                  className="w-full"
                />
                {detail && (
                  <div className="flex justify-between gap-1 mt-1">
                    {[-10, -5, 0, 5, 10].map((pct) => (
                      <button
                        key={pct}
                        onClick={() => setSpotOverride(Number((detail.spot * (1 + pct / 100)).toFixed(2)))}
                        className="flex-1 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800/80 hover:bg-sky-500/20 text-slate-500 dark:text-slate-300"
                      >
                        {pct === 0 ? 'Live' : `${pct > 0 ? '+' : ''}${pct}%`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Strike Price K Slider */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Strike Price (K)
                  </span>
                  <input
                    type="number"
                    step="1"
                    value={Number(strike.toFixed(2))}
                    onChange={(e) => setStrike(Math.max(1, Number(e.target.value) || 1))}
                    className="w-24 text-right font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <input
                  type="range"
                  min={Math.max(1, spotOverride * 0.65)}
                  max={spotOverride * 1.35}
                  step="0.5"
                  value={strike}
                  onChange={(e) => setStrike(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between gap-1 mt-1">
                  {[
                    ['-10%', 0.9],
                    ['-5%', 0.95],
                    ['ATM', 1.0],
                    ['+5%', 1.05],
                    ['+10%', 1.1],
                  ].map(([lbl, mult]) => (
                    <button
                      key={lbl as string}
                      onClick={() =>
                        setStrike(Math.round(spotOverride * (mult as number) * 2) / 2)
                      }
                      className="flex-1 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800/80 hover:bg-sky-500/20 text-slate-500 dark:text-slate-300"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Maturity Days T */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Time to Maturity (T)
                  </span>
                  <span className="font-mono font-bold">
                    {maturityDays}d ({(maturityDays / 365).toFixed(2)}y)
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={365}
                  step={1}
                  value={maturityDays}
                  onChange={(e) => setMaturityDays(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between gap-1 mt-1">
                  {[7, 14, 30, 60, 90, 180, 365].map((d) => (
                    <button
                      key={d}
                      onClick={() => setMaturityDays(d)}
                      className={`flex-1 py-0.5 rounded text-[10px] font-mono ${
                        maturityDays === d
                          ? 'bg-sky-500 text-white font-bold'
                          : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-300'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>

              {/* Volatility Regime Selector + Fine Slider */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Volatility (σ)
                  </span>
                  <span className="font-mono font-bold text-sky-400">
                    {(volatility * 100).toFixed(2)}%
                  </span>
                </div>
                {detail && (
                  <div className="grid grid-cols-2 gap-1.5 mb-2 text-[10.5px] font-mono">
                    <button
                      onClick={() => handleSelectVolSource('iv')}
                      className={`px-2 py-1 rounded border text-left transition ${
                        volSource === 'iv'
                          ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div>Chain ATM IV</div>
                      <div>{(detail.chain_atm_iv * 100).toFixed(1)}%</div>
                    </button>
                    <button
                      onClick={() => handleSelectVolSource('hv30')}
                      className={`px-2 py-1 rounded border text-left transition ${
                        volSource === 'hv30'
                          ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div>30D Realized</div>
                      <div>{(detail.hv_30d * 100).toFixed(1)}%</div>
                    </button>
                    <button
                      onClick={() => handleSelectVolSource('hv252')}
                      className={`px-2 py-1 rounded border text-left transition ${
                        volSource === 'hv252'
                          ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div>1Y Realized</div>
                      <div>{(detail.hv_252d * 100).toFixed(1)}%</div>
                    </button>
                    <button
                      onClick={() => handleSelectVolSource('vix')}
                      className={`px-2 py-1 rounded border text-left transition ${
                        volSource === 'vix'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-400 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <div>S&P 500 VIX</div>
                      <div>{(detail.vix * 100).toFixed(1)}%</div>
                    </button>
                  </div>
                )}
                <input
                  type="range"
                  min={0.05}
                  max={1.2}
                  step={0.005}
                  value={volatility}
                  onChange={(e) => {
                    setVolSource('custom');
                    setVolatility(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </div>

              {/* Risk-Free Rate r, Dividend Yield q, and Contracts */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Rate r (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={Number((riskFreeRate * 100).toFixed(2))}
                    onChange={(e) => setRiskFreeRate((Number(e.target.value) || 0) / 100)}
                    className="w-full font-mono px-2 py-1 rounded bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Div q (%)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={Number((dividendYield * 100).toFixed(2))}
                    onChange={(e) =>
                      setDividendYield(Math.max(0, (Number(e.target.value) || 0) / 100))
                    }
                    className="w-full font-mono px-2 py-1 rounded bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Contracts</label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={contracts}
                    onChange={(e) => setContracts(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full font-mono px-2 py-1 rounded bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            </aside>
          )}

          {/* Main Dashboard Panel Area */}
          <div className={showSidebar ? 'lg:col-span-9 space-y-5' : 'lg:col-span-12'}>
            {activeTab === 'matrix' && (
              <CompanyMatrixTab
                companies={companies}
                macro={macro}
                selectedTicker={selectedTicker}
                onSelectCompany={handleSelectCompany}
              />
            )}

            {activeTab === 'chain' && (
              <OptionChainTab
                chain={chain}
                loading={loadingChain}
                onSelectExpiry={handleSelectExpiry}
                onLoadContractIntoPricer={handleLoadContractIntoPricer}
              />
            )}

            {activeTab === 'heatmap' && (
              <HeatmapTab
                ticker={detail?.ticker ?? selectedTicker}
                spot={spotOverride}
                strike={strike}
                days={maturityDays}
                rate={riskFreeRate}
                dividend={dividendYield}
                volatility={volatility}
                optionType={optionType}
                positionSide={positionSide}
                contracts={contracts}
              />
            )}

            {/* TAB 1: INTERACTIVE PRICER & GREEKS WORKBENCH */}
            {activeTab === 'pricer' && (
              <>
                {/* Top 5 KPI Valuation Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
                  {/* Card 1: Theoretical Fair Value */}
                  <div className="rounded-xl border border-sky-500/40 bg-white dark:bg-[#111724] p-3.5 shadow-sm">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>BSM {optionType.toUpperCase()} FAIR VALUE</span>
                      <span className="text-sky-400">×{contracts * 100} sh</span>
                    </div>
                    <div className="mt-1 text-2xl font-black font-mono tabular-nums text-sky-500 dark:text-sky-400">
                      ${bsm.selectedPrice.toFixed(2)}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Call: ${bsm.callPrice.toFixed(2)}</span>
                      <span>Put: ${bsm.putPrice.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Card 2: Live Yahoo Finance Market Match */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-3.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>LIVE MARKET MID</span>
                      {nearestLiveContract && (
                        <span className="text-[10px]">
                          K=${nearestLiveContract.contract.strike} · {nearestLiveContract.actualDays}d
                        </span>
                      )}
                    </div>
                    {nearestLiveContract ? (
                      <>
                        <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                          <span className="text-2xl font-bold">
                            ${nearestLiveContract.contract.mid.toFixed(2)}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              Math.abs(nearestLiveContract.edge) < 0.5
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }`}
                          >
                            Diff {nearestLiveContract.edge >= 0 ? '+' : ''}
                            ${nearestLiveContract.edge.toFixed(2)}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Bid ${nearestLiveContract.contract.bid.toFixed(2)} / Ask $
                          {nearestLiveContract.contract.ask.toFixed(2)}
                        </div>
                      </>
                    ) : (
                      <div className="mt-2 text-xs text-slate-400">Syncing live chain...</div>
                    )}
                  </div>

                  {/* Card 3: Moneyness & Intrinsic vs Extrinsic Split */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-3.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>TRUE MONEYNESS</span>
                      <span
                        className={`px-1.5 py-0.2 rounded font-bold text-[10px] ${
                          bsm.moneynessCode === 'ITM'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : bsm.moneynessCode === 'ATM'
                            ? 'bg-sky-500/20 text-sky-400'
                            : 'bg-slate-500/20 text-slate-400'
                        }`}
                      >
                        {bsm.moneynessCode} ({bsm.moneynessPct >= 0 ? '+' : ''}
                        {bsm.moneynessPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                      <span>Intr: ${bsm.intrinsicValue.toFixed(2)}</span>
                      <span className="text-purple-400">Time: ${bsm.timeValue.toFixed(2)}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-purple-500/25 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-150"
                        style={{ width: `${intrinsicPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Card 4: Expiration Breakeven */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-3.5">
                    <div className="text-[11px] font-mono text-slate-400">EXPIRY BREAKEVEN</div>
                    <div className="mt-1 text-2xl font-bold font-mono tabular-nums">
                      ${bsm.breakeven.toFixed(2)}
                    </div>
                    <div className="mt-1.5 text-[11px] font-mono text-amber-400">
                      {bsm.breakevenMovePct >= 0 ? '+' : ''}
                      {bsm.breakevenMovePct.toFixed(2)}% move from Spot
                    </div>
                  </div>

                  {/* Card 5: Prob ITM & Effective Leverage */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-3.5">
                    <div className="text-[11px] font-mono text-slate-400">PROB ITM / LEVERAGE</div>
                    <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                      <span className="text-2xl font-bold text-emerald-400">
                        {(bsm.probItm * 100).toFixed(1)}%
                      </span>
                      <span className="text-sm font-bold text-sky-400">
                        {bsm.omega.toFixed(1)}× Ω
                      </span>
                    </div>
                    <div className="mt-1.5 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      d1={bsm.d1.toFixed(3)} · d2={bsm.d2.toFixed(3)}
                    </div>
                  </div>
                </div>

                {/* 2x2 Interactive Financial Charts Grid */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {/* Chart 1: Option Value vs Spot Price */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="text-sm font-semibold">
                          Black-Scholes Option Curve vs. Stock Price
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Dynamic Spot range centered at ${spotOverride.toFixed(2)} (Call, Put & Intrinsic)
                        </p>
                      </div>
                    </div>

                    <InteractiveLineChart
                      xValues={curveBundle.xs}
                      series={[
                        {
                          id: 'call',
                          label: 'Call Value',
                          color: '#38bdf8',
                          data: curveBundle.callCurve,
                        },
                        {
                          id: 'put',
                          label: 'Put Value',
                          color: '#f43f5e',
                          data: curveBundle.putCurve,
                        },
                        {
                          id: 'intr',
                          label: `${optionType.toUpperCase()} Intrinsic`,
                          color: '#94a3b8',
                          data: curveBundle.intrinsicCurve,
                          dashed: true,
                          strokeWidth: 1.5,
                        },
                      ]}
                      verticalLines={[
                        {
                          xValue: spotOverride,
                          label: `Spot $${spotOverride.toFixed(1)}`,
                          color: '#10b981',
                        },
                        {
                          xValue: strike,
                          label: `Strike $${strike.toFixed(1)}`,
                          color: '#f59e0b',
                        },
                      ]}
                      yFormat={(v) => `$${v.toFixed(2)}`}
                      xAxisTitle="Underlying Stock Price S ($)"
                    />
                  </div>

                  {/* Chart 2: Position Payoff & Time Decay Simulator */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="text-sm font-semibold">
                          Position P&L & Time-Decay Evolution ({positionSide.toUpperCase()}{' '}
                          {contracts}× {optionType.toUpperCase()})
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Today (T+0) vs. Half-Life ({Math.round(maturityDays / 2)}d left) vs. Expiration Payoff
                        </p>
                      </div>
                    </div>

                    <InteractiveLineChart
                      xValues={curveBundle.xs}
                      series={[
                        {
                          id: 'pnl-exp',
                          label: 'At Expiration',
                          color: '#10b981',
                          data: curveBundle.pnlExpiry,
                          fillZeroSplit: true,
                        },
                        {
                          id: 'pnl-half',
                          label: `Mid-Life (${Math.round(maturityDays / 2)}d)`,
                          color: '#a855f7',
                          data: curveBundle.pnlMidLife,
                          dashed: true,
                          strokeWidth: 1.75,
                        },
                        {
                          id: 'pnl-now',
                          label: 'Today (T+0)',
                          color: '#38bdf8',
                          data: curveBundle.pnlToday,
                          strokeWidth: 2,
                        },
                      ]}
                      verticalLines={[
                        {
                          xValue: bsm.breakeven,
                          label: `BE $${bsm.breakeven.toFixed(1)}`,
                          color: '#f59e0b',
                        },
                        {
                          xValue: spotOverride,
                          label: `Spot`,
                          color: '#94a3b8',
                        },
                      ]}
                      horizontalLines={[{ yValue: 0, color: '#64748b', dashed: false }]}
                      yFormat={(v) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(0)}`}
                      xAxisTitle="Underlying Stock Price at Horizon ($)"
                    />
                  </div>

                  {/* Chart 3: Interactive Greeks Sensitivity Profile */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div>
                        <h3 className="text-sm font-semibold">Greeks Sensitivity Profile vs. Spot</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Inspect how option risk sensitivities evolve across stock price moves
                        </p>
                      </div>
                      <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B0F17] p-0.5 rounded-lg text-[11px] font-mono">
                        {(
                          [
                            ['delta', 'Delta'],
                            ['gamma', 'Gamma'],
                            ['theta', 'Theta'],
                            ['vega', 'Vega'],
                            ['rho', 'Rho'],
                          ] as [GreekChartMode, string][]
                        ).map(([m, lbl]) => (
                          <button
                            key={m}
                            onClick={() => setGreekChartMode(m)}
                            className={`px-2 py-0.5 rounded transition ${
                              greekChartMode === m
                                ? 'bg-sky-500 text-white font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <InteractiveLineChart
                      xValues={curveBundle.xs}
                      series={
                        greekChartMode === 'delta'
                          ? [
                              {
                                id: 'd-call',
                                label: 'Call Delta (0..+1)',
                                color: '#10b981',
                                data: curveBundle.deltaCallArr,
                              },
                              {
                                id: 'd-put',
                                label: 'Put Delta (-1..0)',
                                color: '#f43f5e',
                                data: curveBundle.deltaPutArr,
                              },
                            ]
                          : greekChartMode === 'gamma'
                          ? [
                              {
                                id: 'gamma',
                                label: 'Gamma Convexity',
                                color: '#f59e0b',
                                data: curveBundle.gammaArr,
                                areaFill: true,
                              },
                            ]
                          : greekChartMode === 'theta'
                          ? [
                              {
                                id: 'theta',
                                label: 'Daily Theta ($/day)',
                                color: '#f43f5e',
                                data: curveBundle.thetaArr,
                                areaFill: true,
                              },
                            ]
                          : greekChartMode === 'vega'
                          ? [
                              {
                                id: 'vega',
                                label: 'Vega ($ per +1% Vol)',
                                color: '#a855f7',
                                data: curveBundle.vegaArr,
                                areaFill: true,
                              },
                            ]
                          : [
                              {
                                id: 'rho',
                                label: 'Rho ($ per +1% Rate)',
                                color: '#38bdf8',
                                data: curveBundle.rhoArr,
                              },
                            ]
                      }
                      verticalLines={[
                        { xValue: spotOverride, label: 'Spot', color: '#10b981' },
                        { xValue: strike, label: 'Strike', color: '#f59e0b' },
                      ]}
                      horizontalLines={
                        greekChartMode === 'delta' ? [{ yValue: 0, color: '#475569' }] : []
                      }
                      yFormat={(v) => (greekChartMode === 'gamma' ? v.toFixed(4) : v.toFixed(3))}
                      xAxisTitle="Underlying Stock Price S ($)"
                    />
                  </div>

                  {/* Chart 4: 1-Year Equity Price History + Strike & Breakeven Overlay */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="text-sm font-semibold">
                          {detail?.ticker ?? selectedTicker} 1-Year Price Action & Option Levels
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Daily Close, SMA-50, Strike K, and Expiration Breakeven overlaid
                        </p>
                      </div>
                      <Activity className="w-4 h-4 text-sky-400" />
                    </div>

                    {detail && detail.history.length > 5 ? (
                      <InteractiveLineChart
                        xValues={detail.history.map((_, i) => i)}
                        xLabels={detail.history.map((h) => h.date)}
                        series={[
                          {
                            id: 'close',
                            label: `${detail.ticker} Close`,
                            color: '#38bdf8',
                            data: detail.history.map((h) => h.close),
                            areaFill: true,
                          },
                          {
                            id: 'sma50',
                            label: 'SMA 50D',
                            color: '#a855f7',
                            data: detail.history.map((h) => h.sma50),
                            dashed: true,
                            strokeWidth: 1.5,
                          },
                        ]}
                        horizontalLines={[
                          {
                            yValue: strike,
                            label: `Strike $${strike.toFixed(1)}`,
                            color: '#f59e0b',
                          },
                          {
                            yValue: bsm.breakeven,
                            label: `Breakeven $${bsm.breakeven.toFixed(1)}`,
                            color: '#10b981',
                          },
                        ]}
                        yFormat={(v) => `$${v.toFixed(2)}`}
                        xAxisTitle="1-Year Trading History"
                      />
                    ) : (
                      <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                        Loading 1-year price history...
                      </div>
                    )}
                  </div>
                </div>

                {/* Complete First-Order & Second-Order Greeks Desk Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-semibold">
                      Full Black-Scholes-Merton Greeks Matrix (1st & 2nd Order Sensitivities)
                    </h3>
                    <span className="text-xs font-mono text-slate-400">
                      Position Multiplier: {positionSide === 'long' ? '+' : '-'}
                      {contracts * 100} Shares Equivalent
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left font-mono tabular-nums">
                      <thead className="bg-slate-50 dark:bg-[#0E1420] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2.5 px-4">Greek</th>
                          <th className="py-2.5 px-3 text-right">Active ({optionType.toUpperCase()})</th>
                          <th className="py-2.5 px-3 text-right">Call Value</th>
                          <th className="py-2.5 px-3 text-right">Put Value</th>
                          <th className="py-2.5 px-3 text-right">
                            Position Net ({positionSide.toUpperCase()} {contracts}×)
                          </th>
                          <th className="py-2.5 px-4 font-sans">Quantitative Desk Meaning</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                        {[
                          {
                            name: 'Delta (Δ)',
                            active: bsm.delta.toFixed(4),
                            c: `+${bsm.deltaCall.toFixed(4)}`,
                            p: bsm.deltaPut.toFixed(4),
                            pos: `${(
                              bsm.delta *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(1)} sh`,
                            desc: 'Option price change per +$1.00 move in underlying stock',
                          },
                          {
                            name: 'Gamma (Γ)',
                            active: bsm.gamma.toFixed(5),
                            c: bsm.gamma.toFixed(5),
                            p: bsm.gamma.toFixed(5),
                            pos: `${(
                              bsm.gamma *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(2)} Δ/$`,
                            desc: 'Delta acceleration per +$1.00 stock move (convexity)',
                          },
                          {
                            name: 'Theta (Θ / day)',
                            active: `$${bsm.theta.toFixed(4)}`,
                            c: `$${bsm.thetaCall.toFixed(4)}`,
                            p: `$${bsm.thetaPut.toFixed(4)}`,
                            pos: `$${(
                              bsm.theta *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(2)}/day`,
                            desc: 'Daily time decay holding Spot and Volatility constant',
                          },
                          {
                            name: 'Vega (ν / +1% σ)',
                            active: `$${bsm.vega.toFixed(4)}`,
                            c: `$${bsm.vega.toFixed(4)}`,
                            p: `$${bsm.vega.toFixed(4)}`,
                            pos: `$${(
                              bsm.vega *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(2)}`,
                            desc: 'Dollar value sensitivity to a +1.0% point rise in Implied Vol',
                          },
                          {
                            name: 'Rho (ρ / +1% r)',
                            active: `$${bsm.rho.toFixed(4)}`,
                            c: `$${bsm.rhoCall.toFixed(4)}`,
                            p: `$${bsm.rhoPut.toFixed(4)}`,
                            pos: `$${(
                              bsm.rho *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(2)}`,
                            desc: 'Sensitivity to a +1.0% parallel shift in risk-free interest rate',
                          },
                          {
                            name: 'Vanna & Charm (2nd)',
                            active: `${bsm.vanna.toFixed(4)} / ${bsm.charm.toFixed(4)}`,
                            c: '—',
                            p: '—',
                            pos: `Volga $${(
                              bsm.volga *
                              100 *
                              contracts *
                              (positionSide === 'long' ? 1 : -1)
                            ).toFixed(2)}`,
                            desc: 'Cross-derivatives: Δ sensitivity to Vol (Vanna) & Time (Charm)',
                          },
                        ].map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-bold">{row.name}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-sky-400">
                              {row.active}
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-400">{row.c}</td>
                            <td className="py-2.5 px-3 text-right text-rose-400">{row.p}</td>
                            <td className="py-2.5 px-3 text-right font-bold">{row.pos}</td>
                            <td className="py-2.5 px-4 font-sans text-slate-500 dark:text-slate-400">
                              {row.desc}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
