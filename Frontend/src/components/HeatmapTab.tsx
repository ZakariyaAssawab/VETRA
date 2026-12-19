import React, { useMemo, useState } from 'react';
import { OptionType, PositionSide } from '../types';
import { computeBSM, computePositionPnL } from '../lib/bsMath';

interface HeatmapTabProps {
  ticker: string;
  spot: number;
  strike: number;
  days: number;
  rate: number;
  dividend: number;
  volatility: number;
  optionType: OptionType;
  positionSide: PositionSide;
  contracts: number;
}

type AxisMode = 'vol' | 'time';
type CellMetric = 'pnl' | 'ret_pct' | 'price' | 'delta' | 'gamma' | 'theta' | 'vega';

export const HeatmapTab: React.FC<HeatmapTabProps> = ({
  ticker,
  spot,
  strike,
  days,
  rate,
  dividend,
  volatility,
  optionType,
  positionSide,
  contracts,
}) => {
  const [axisMode, setAxisMode] = useState<AxisMode>('vol');
  const [metric, setMetric] = useState<CellMetric>('pnl');
  const [spotSpanPct, setSpotSpanPct] = useState<number>(20);
  const [hoverCell, setHoverCell] = useState<{
    s: number;
    rowVal: number;
    rowLabel: string;
    price: number;
    pnl: number;
    retPct: number;
    delta: number;
    theta: number;
    vega: number;
  } | null>(null);

  const baseBsm = useMemo(
    () => computeBSM(spot, strike, days, rate, dividend, volatility, optionType),
    [spot, strike, days, rate, dividend, volatility, optionType]
  );

  const grid = useMemo(() => {
    const spotShocks = [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1].map(
      (u) => spot * (1 + (u * spotSpanPct) / 100)
    );

    const rows =
      axisMode === 'vol'
        ? [1.4, 1.3, 1.2, 1.1, 1.0, 0.9, 0.8, 0.7, 0.6].map((mult) => ({
            val: Math.max(0.03, volatility * mult),
            label: `${(Math.max(0.03, volatility * mult) * 100).toFixed(1)}%`,
          }))
        : [1.0, 0.85, 0.7, 0.55, 0.4, 0.25, 0.15, 0.05, 0.003].map((frac) => {
            const dLeft = Math.max(0.1, days * frac);
            return {
              val: dLeft,
              label: dLeft < 0.5 ? 'Expiry (0d)' : `${Math.round(dLeft)}d DTE`,
            };
          });

    const cells = rows.map((row) =>
      spotShocks.map((sVal) => {
        const simVol = axisMode === 'vol' ? row.val : volatility;
        const simDays = axisMode === 'time' ? row.val : days;
        const res = computeBSM(sVal, strike, simDays, rate, dividend, simVol, optionType);
        const pnl = computePositionPnL(
          res.selectedPrice,
          baseBsm.selectedPrice,
          positionSide,
          contracts
        );
        const entryCost = Math.max(0.01, baseBsm.selectedPrice * 100 * contracts);
        const retPct = (pnl / entryCost) * 100.0;

        let displayVal = pnl;
        if (metric === 'ret_pct') displayVal = retPct;
        else if (metric === 'price') displayVal = res.selectedPrice;
        else if (metric === 'delta') displayVal = res.delta;
        else if (metric === 'gamma') displayVal = res.gamma;
        else if (metric === 'theta') displayVal = res.theta;
        else if (metric === 'vega') displayVal = res.vega;

        return {
          s: sVal,
          rowVal: row.val,
          rowLabel: row.label,
          displayVal,
          price: res.selectedPrice,
          pnl,
          retPct,
          delta: res.delta,
          gamma: res.gamma,
          theta: res.theta,
          vega: res.vega,
        };
      })
    );

    const flat = cells.flat().map((c) => c.displayVal);
    return {
      spotShocks,
      rows,
      cells,
      minVal: Math.min(...flat),
      maxVal: Math.max(...flat),
    };
  }, [
    spot,
    spotSpanPct,
    axisMode,
    volatility,
    days,
    strike,
    rate,
    dividend,
    optionType,
    baseBsm.selectedPrice,
    positionSide,
    contracts,
    metric,
  ]);

  const formatCell = (v: number) => {
    if (metric === 'pnl') {
      const absV = Math.abs(v);
      return absV >= 1000
        ? `${v >= 0 ? '+' : '-'}$${(absV / 1000).toFixed(1)}k`
        : `${v >= 0 ? '+' : '-'}$${absV.toFixed(0)}`;
    }
    if (metric === 'ret_pct') return `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`;
    if (metric === 'price') return `$${v.toFixed(2)}`;
    if (metric === 'gamma') return v.toFixed(4);
    return v.toFixed(2);
  };

  const getCellBg = (val: number) => {
    if (metric === 'pnl' || metric === 'ret_pct') {
      if (val >= 0) {
        const intensity = Math.min(0.72, 0.08 + (val / Math.max(1e-6, grid.maxVal)) * 0.64);
        return `rgba(16, 185, 129, ${intensity.toFixed(2)})`;
      } else {
        const intensity = Math.min(0.72, 0.08 + (Math.abs(val) / Math.max(1e-6, Math.abs(grid.minVal))) * 0.64);
        return `rgba(244, 63, 94, ${intensity.toFixed(2)})`;
      }
    }
    const norm = (val - grid.minVal) / Math.max(1e-9, grid.maxVal - grid.minVal);
    const alpha = 0.08 + norm * 0.58;
    return `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-slate-400 mr-1">Y-AXIS SCENARIO:</span>
          <button
            onClick={() => setAxisMode('vol')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              axisMode === 'vol'
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Spot × Volatility Surface
          </button>
          <button
            onClick={() => setAxisMode('time')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              axisMode === 'time'
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Spot × Time Decay (DTE)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['pnl', 'Net P&L ($)'],
              ['ret_pct', 'Return (%)'],
              ['price', 'Fair Value ($)'],
              ['delta', 'Delta'],
              ['gamma', 'Gamma'],
              ['theta', 'Daily Theta'],
              ['vega', 'Vega'],
            ] as [CellMetric, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setMetric(id)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono transition ${
                metric === id
                  ? 'bg-emerald-500 text-white font-semibold'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs font-mono">
          <span className="text-slate-400">Spot Span:</span>
          {[10, 20, 30].map((sp) => (
            <button
              key={sp}
              onClick={() => setSpotSpanPct(sp)}
              className={`px-2 py-0.5 rounded ${
                spotSpanPct === sp
                  ? 'bg-sky-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
              }`}
            >
              ±{sp}%
            </button>
          ))}
        </div>
      </div>

      {/* 2D Thermal Matrix */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold">
              {ticker} {positionSide.toUpperCase()} {contracts}× ${strike.toFixed(1)}{' '}
              {optionType.toUpperCase()} — Entry ${baseBsm.selectedPrice.toFixed(2)}/sh ($
              {(baseBsm.selectedPrice * 100 * contracts).toFixed(0)} total)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hover any scenario cell to inspect full theoretical valuation, P&L, and Greeks
            </p>
          </div>
          {hoverCell && (
            <div className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-xs font-mono flex flex-wrap items-center gap-4">
              <span>Spot: <strong>${hoverCell.s.toFixed(2)}</strong></span>
              <span>{axisMode === 'vol' ? 'Vol' : 'Time'}: <strong>{hoverCell.rowLabel}</strong></span>
              <span>Value: <strong>${hoverCell.price.toFixed(2)}</strong></span>
              <span className={hoverCell.pnl >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                P&L: {hoverCell.pnl >= 0 ? '+' : ''}${hoverCell.pnl.toFixed(0)} ({hoverCell.retPct >= 0 ? '+' : ''}{hoverCell.retPct.toFixed(1)}%)
              </span>
              <span>Δ {hoverCell.delta.toFixed(3)} · Θ {hoverCell.theta.toFixed(2)}</span>
            </div>
          )}
        </div>

        <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
          <thead>
            <tr>
              <th className="p-2 text-left text-slate-400 border-b border-slate-200 dark:border-slate-800">
                {axisMode === 'vol' ? 'VOL \\ SPOT' : 'DTE \\ SPOT'}
              </th>
              {grid.spotShocks.map((sVal, idx) => {
                const pct = ((sVal - spot) / spot) * 100;
                return (
                  <th
                    key={idx}
                    className={`p-2 text-center border-b border-slate-200 dark:border-slate-800 ${
                      idx === 5 ? 'text-sky-400 font-bold bg-sky-500/10 rounded-t' : 'text-slate-400'
                    }`}
                  >
                    <div>${sVal.toFixed(1)}</div>
                    <div className="text-[9.5px] opacity-80">
                      {pct >= 0 ? '+' : ''}
                      {pct.toFixed(0)}%
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grid.cells.map((rowCells, rIdx) => (
              <tr key={rIdx}>
                <td className="p-2 font-semibold text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  {grid.rows[rIdx].label}
                </td>
                {rowCells.map((cell, cIdx) => {
                  const isCenter = cIdx === 5 && ((axisMode === 'vol' && rIdx === 4) || (axisMode === 'time' && rIdx === 0));
                  return (
                    <td
                      key={cIdx}
                      onMouseEnter={() => setHoverCell(cell)}
                      style={{ backgroundColor: getCellBg(cell.displayVal) }}
                      className={`p-2 text-center cursor-crosshair border border-white/10 dark:border-slate-900/60 transition hover:scale-[1.03] ${
                        isCenter ? 'ring-2 ring-sky-400 font-bold' : ''
                      }`}
                    >
                      <span className="text-slate-900 dark:text-white font-medium">
                        {formatCell(cell.displayVal)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
