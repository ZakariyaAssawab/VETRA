import React, { useMemo, useState } from 'react';
import { CompanySummary, MacroBenchmarks } from '../types';
import { ArrowUpDown, Search, TrendingUp, Activity, ShieldCheck, ArrowRight } from 'lucide-react';

interface CompanyMatrixTabProps {
  companies: CompanySummary[];
  macro: MacroBenchmarks | null;
  selectedTicker: string;
  onSelectCompany: (ticker: string, switchToPricer?: boolean) => void;
}

type SortKey =
  | 'ticker'
  | 'spot'
  | 'change_pct'
  | 'hv_30d'
  | 'hv_252d'
  | 'dividend_yield'
  | 'atm_30d_call'
  | 'atm_30d_put'
  | 'implied_30d_move_pct';

const SECTOR_COLORS: Record<string, string> = {
  Technology: '#38bdf8',
  Semiconductors: '#a855f7',
  Financials: '#10b981',
  'Consumer & Cloud': '#f59e0b',
  'Consumer & Media': '#f43f5e',
  'Consumer & Retail': '#14b8a6',
  'Automotive & AI': '#ef4444',
  Healthcare: '#06b6d4',
  Energy: '#eab308',
};

const MiniSparkline: React.FC<{ data: number[]; positive: boolean }> = ({ data, positive }) => {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(1e-6, max - min);
  const w = 74;
  const h = 24;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? '#10b981' : '#f43f5e'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

export const CompanyMatrixTab: React.FC<CompanyMatrixTabProps> = ({
  companies,
  macro,
  selectedTicker,
  onSelectCompany,
}) => {
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('implied_30d_move_pct');
  const [sortAsc, setSortAsc] = useState(false);
  const [hoverScatter, setHoverScatter] = useState<CompanySummary | null>(null);

  const sectors = useMemo(() => {
    const s = Array.from(new Set(companies.map((c) => c.sector))).sort();
    return ['ALL', ...s];
  }, [companies]);

  const filtered = useMemo(() => {
    return companies
      .filter((c) => {
        const matchSector = sectorFilter === 'ALL' || c.sector === sectorFilter;
        const q = search.trim().toLowerCase();
        const matchQuery =
          !q ||
          c.ticker.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q);
        return matchSector && matchQuery;
      })
      .sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        if (typeof va === 'string' && typeof vb === 'string') {
          return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
        }
        return sortAsc ? (va as number) - (vb as number) : (vb as number) - (va as number);
      });
  }, [companies, sectorFilter, search, sortKey, sortAsc]);

  const stats = useMemo(() => {
    if (companies.length === 0) return null;
    const byVol = [...companies].sort((a, b) => b.hv_30d - a.hv_30d);
    const byDiv = [...companies].sort((a, b) => b.dividend_yield - a.dividend_yield);
    const avgMove =
      companies.reduce((acc, c) => acc + c.implied_30d_move_pct, 0) / companies.length;
    return {
      highestVol: byVol[0],
      lowestVol: byVol[byVol.length - 1],
      highestDiv: byDiv[0],
      avgMove,
    };
  }, [companies]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  // Scatter plot scaling (X = HV30%, Y = ATM Call % of Spot)
  const scatterBounds = useMemo(() => {
    if (companies.length === 0) return { xMin: 10, xMax: 65, yMin: 1, yMax: 10 };
    const xs = companies.map((c) => c.hv_30d * 100);
    const ys = companies.map((c) => c.atm_call_pct_spot);
    return {
      xMin: Math.max(0, Math.min(...xs) - 4),
      xMax: Math.max(...xs) + 5,
      yMin: Math.max(0, Math.min(...ys) - 0.8),
      yMax: Math.max(...ys) + 1.0,
    };
  }, [companies]);

  const rankedByMove = useMemo(
    () => [...companies].sort((a, b) => b.implied_30d_move_pct - a.implied_30d_move_pct),
    [companies]
  );
  const maxMove = rankedByMove.length ? rankedByMove[0].implied_30d_move_pct : 15;

  return (
    <div className="space-y-5">
      {/* Top Cross-Market Summary Strip */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>HIGHEST REALIZED VOL (30D)</span>
              <Activity className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-bold font-mono">{stats.highestVol.ticker}</span>
              <span className="text-lg font-mono font-semibold text-rose-500 tabular-nums">
                {(stats.highestVol.hv_30d * 100).toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              30D ATM Straddle: ±{stats.highestVol.implied_30d_move_pct.toFixed(2)}% (${stats.highestVol.atm_straddle.toFixed(2)})
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>LOWEST VOL COMPOUNDER</span>
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-bold font-mono">{stats.lowestVol.ticker}</span>
              <span className="text-lg font-mono font-semibold text-emerald-500 tabular-nums">
                {(stats.lowestVol.hv_30d * 100).toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              30D ATM Straddle: ±{stats.lowestVol.implied_30d_move_pct.toFixed(2)}% (vs VIX {((macro?.vix ?? 0.2) * 100).toFixed(1)}%)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>MEGA-CAP AVG 30D MOVE</span>
              <TrendingUp className="w-4 h-4 text-sky-500" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-bold font-mono tabular-nums">
                ±{stats.avgMove.toFixed(2)}%
              </span>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-500">
                {companies.length} EQUITIES
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Mean 30D ATM Straddle cost as % of spot
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>TOP DIVIDEND YIELD (q)</span>
              <TrendingUp className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-bold font-mono">{stats.highestDiv.ticker}</span>
              <span className="text-lg font-mono font-semibold text-amber-500 tabular-nums">
                {(stats.highestDiv.dividend_yield * 100).toFixed(2)}%
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Reduces BSM Call value & increases Put value via e^(-qT)
            </div>
          </div>
        </div>
      )}

      {/* Visual Cross-Company Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: 30-Day ATM Straddle Implied Move Ranking */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">30-Day ATM Straddle Breakeven Move (±% of Spot)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any company bar to load full Black-Scholes workbench
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">Call + Put @ K=S</span>
          </div>

          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
            {rankedByMove.map((c) => {
              const widthPct = Math.max(6, (c.implied_30d_move_pct / maxMove) * 100);
              const isSelected = c.ticker === selectedTicker;
              const barColor = SECTOR_COLORS[c.sector] || '#38bdf8';
              return (
                <button
                  key={c.ticker}
                  onClick={() => onSelectCompany(c.ticker, true)}
                  className={`w-full group flex items-center gap-3 px-2.5 py-1.5 rounded-lg text-left transition ${
                    isSelected
                      ? 'bg-sky-500/15 ring-1 ring-sky-500/50'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="w-14 font-mono text-xs font-bold shrink-0">{c.ticker}</span>
                  <div className="flex-1 h-4 bg-slate-100 dark:bg-slate-800/80 rounded overflow-hidden">
                    <div
                      className="h-full rounded transition-all duration-300"
                      style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <span className="w-20 text-right font-mono text-xs font-semibold tabular-nums">
                    ±{c.implied_30d_move_pct.toFixed(2)}%
                  </span>
                  <span className="w-16 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    ${c.atm_straddle.toFixed(1)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chart 2: Volatility vs ATM Call Cost Scatter */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 relative">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-semibold">Realized Volatility vs. Relative Option Cost</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                X: 30D Annualized Volatility (%) · Y: 30D ATM Call (% of Stock Price)
              </p>
            </div>
          </div>

          <svg viewBox="0 0 600 290" className="w-full h-auto overflow-visible">
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const yVal = scatterBounds.yMin + t * (scatterBounds.yMax - scatterBounds.yMin);
              const py = 24 + 225 - t * 225;
              return (
                <g key={i}>
                  <line
                    x1={52}
                    x2={578}
                    y1={py}
                    y2={py}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <text
                    x={44}
                    y={py + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {yVal.toFixed(1)}%
                  </text>
                </g>
              );
            })}
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const xVal = scatterBounds.xMin + t * (scatterBounds.xMax - scatterBounds.xMin);
              const px = 52 + t * 526;
              return (
                <text
                  key={i}
                  x={px}
                  y={268}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {xVal.toFixed(0)}%
                </text>
              );
            })}
            <text x={315} y={285} textAnchor="middle" className="fill-slate-500 text-[10px]">
              30-Day Realized Volatility (Annualized %)
            </text>

            {/* S&P 500 VIX Reference Line */}
            {macro && (
              <g>
                {(() => {
                  const vixPct = macro.vix * 100;
                  const vx =
                    52 +
                    ((vixPct - scatterBounds.xMin) / (scatterBounds.xMax - scatterBounds.xMin)) *
                      526;
                  if (vx < 52 || vx > 578) return null;
                  return (
                    <>
                      <line
                        x1={vx}
                        x2={vx}
                        y1={24}
                        y2={249}
                        stroke="#f59e0b"
                        strokeDasharray="4 3"
                        strokeWidth="1.2"
                      />
                      <text
                        x={vx}
                        y={17}
                        textAnchor="middle"
                        fill="#f59e0b"
                        className="text-[9.5px] font-mono font-semibold"
                      >
                        VIX {vixPct.toFixed(1)}%
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {/* Company Scatter Bubbles */}
            {companies.map((c) => {
              const xPct = c.hv_30d * 100;
              const yPct = c.atm_call_pct_spot;
              const cx =
                52 +
                ((xPct - scatterBounds.xMin) /
                  Math.max(1e-6, scatterBounds.xMax - scatterBounds.xMin)) *
                  526;
              const cy =
                24 +
                225 -
                ((yPct - scatterBounds.yMin) /
                  Math.max(1e-6, scatterBounds.yMax - scatterBounds.yMin)) *
                  225;
              const col = SECTOR_COLORS[c.sector] || '#38bdf8';
              const isSel = c.ticker === selectedTicker;
              return (
                <g
                  key={c.ticker}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverScatter(c)}
                  onMouseLeave={() => setHoverScatter(null)}
                  onClick={() => onSelectCompany(c.ticker, true)}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSel ? 8.5 : 6.2}
                    fill={col}
                    fillOpacity={isSel ? 0.95 : 0.78}
                    stroke="#ffffff"
                    strokeWidth={isSel ? 2.2 : 1.2}
                  />
                  <text
                    x={cx}
                    y={cy - 9}
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-200 text-[9.5px] font-mono font-semibold pointer-events-none"
                  >
                    {c.ticker}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoverScatter && (
            <div className="pointer-events-none absolute top-12 right-6 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B0F17]/95 px-3 py-2 shadow-xl text-xs font-mono">
              <div className="font-bold text-sky-400">
                {hoverScatter.ticker} — {hoverScatter.name}
              </div>
              <div>Spot: ${hoverScatter.spot.toFixed(2)} ({hoverScatter.change_pct >= 0 ? '+' : ''}{hoverScatter.change_pct.toFixed(2)}%)</div>
              <div>HV30: {(hoverScatter.hv_30d * 100).toFixed(2)}% | HV1Y: {(hoverScatter.hv_252d * 100).toFixed(2)}%</div>
              <div>30D ATM Call: ${hoverScatter.atm_30d_call.toFixed(2)} ({hoverScatter.atm_call_pct_spot.toFixed(2)}% of S)</div>
            </div>
          )}
        </div>
      </div>

      {/* Filter Toolbar & Full Screener Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {sectors.map((sec) => (
              <button
                key={sec}
                onClick={() => setSectorFilter(sec)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  sectorFilter === sec
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ticker or company..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-[#0E1420] text-slate-500 dark:text-slate-400 font-mono uppercase border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('ticker')}>
                  <span className="inline-flex items-center gap-1">Company <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-2">30D Trend</th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('spot')}>
                  <span className="inline-flex items-center gap-1">Spot (S) <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('change_pct')}>
                  <span className="inline-flex items-center gap-1">1D Chg <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3">52W Range</th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('hv_30d')}>
                  <span className="inline-flex items-center gap-1">HV 30D <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('hv_252d')}>
                  <span className="inline-flex items-center gap-1">HV 1Y <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('dividend_yield')}>
                  <span className="inline-flex items-center gap-1">Div (q) <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('atm_30d_call')}>
                  <span className="inline-flex items-center gap-1">30D ATM Call <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('atm_30d_put')}>
                  <span className="inline-flex items-center gap-1">30D ATM Put <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right cursor-pointer" onClick={() => toggleSort('implied_30d_move_pct')}>
                  <span className="inline-flex items-center gap-1">Straddle Move <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 font-mono tabular-nums">
              {filtered.map((c) => {
                const rangePct =
                  c.high_52w > c.low_52w
                    ? Math.min(100, Math.max(0, ((c.spot - c.low_52w) / (c.high_52w - c.low_52w)) * 100))
                    : 50;
                const isSelected = c.ticker === selectedTicker;
                return (
                  <tr
                    key={c.ticker}
                    onClick={() => onSelectCompany(c.ticker, true)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-sky-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-sans">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {c.ticker}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          {c.sector}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[165px]">
                        {c.name}
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <MiniSparkline data={c.sparkline} positive={c.change_pct >= 0} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">${c.spot.toFixed(2)}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        c.change_pct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {c.change_pct >= 0 ? '+' : ''}
                      {c.change_pct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 min-w-[115px]">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                        <span>${c.low_52w.toFixed(0)}</span>
                        <span>${c.high_52w.toFixed(0)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 relative">
                        <div
                          className="h-1.5 rounded-full bg-sky-500"
                          style={{ width: `${rangePct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">{(c.hv_30d * 100).toFixed(1)}%</td>
                    <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                      {(c.hv_252d * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-500">
                      {(c.dividend_yield * 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-400 font-semibold">
                      ${c.atm_30d_call.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-400 font-semibold">
                      ${c.atm_30d_put.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                        ±{c.implied_30d_move_pct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center gap-1 text-sky-500 hover:text-sky-400 font-sans font-medium">
                        Price <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
