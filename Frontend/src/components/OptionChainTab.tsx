import React, { useMemo, useState } from 'react';
import { OptionChainPayload, OptionType } from '../types';
import { InteractiveLineChart } from './InteractiveLineChart';
import { AlertTriangle, CheckCircle2, ArrowRight, RefreshCw } from 'lucide-react';

interface OptionChainTabProps {
  chain: OptionChainPayload | null;
  loading: boolean;
  onSelectExpiry: (expiry: string) => void;
  onLoadContractIntoPricer: (
    strike: number,
    days: number,
    type: OptionType,
    impliedVol: number | null
  ) => void;
}

export const OptionChainTab: React.FC<OptionChainTabProps> = ({
  chain,
  loading,
  onSelectExpiry,
  onLoadContractIntoPricer,
}) => {
  const [viewSide, setViewSide] = useState<'call' | 'put'>('call');
  const [strikeWindowPct, setStrikeWindowPct] = useState<number>(20);

  const smileData = useMemo(() => {
    if (!chain) return null;
    const minK = chain.spot * (1 - strikeWindowPct / 100);
    const maxK = chain.spot * (1 + strikeWindowPct / 100);
    const strikeSet = new Set<number>();
    chain.calls.forEach((c) => {
      if (c.strike >= minK && c.strike <= maxK) strikeSet.add(c.strike);
    });
    chain.puts.forEach((p) => {
      if (p.strike >= minK && p.strike <= maxK) strikeSet.add(p.strike);
    });
    const strikes = Array.from(strikeSet).sort((a, b) => a - b);
    const callMap = new Map(chain.calls.map((c) => [c.strike, c]));
    const putMap = new Map(chain.puts.map((p) => [p.strike, p]));

    const callIVs = strikes.map((k) => {
      const iv = callMap.get(k)?.solved_iv;
      return iv && iv > 0.01 && iv < 2.5 ? iv * 100 : null;
    });
    const putIVs = strikes.map((k) => {
      const iv = putMap.get(k)?.solved_iv;
      return iv && iv > 0.01 && iv < 2.5 ? iv * 100 : null;
    });
    const callOI = strikes.map((k) => callMap.get(k)?.openInterest ?? 0);
    const putOI = strikes.map((k) => putMap.get(k)?.openInterest ?? 0);

    const totalCallOI = chain.calls.reduce((s, x) => s + x.openInterest, 0);
    const totalPutOI = chain.puts.reduce((s, x) => s + x.openInterest, 0);
    const staleCount =
      chain.calls.filter((x) => x.stale_last).length +
      chain.puts.filter((x) => x.stale_last).length;

    return {
      strikes,
      callIVs,
      putIVs,
      callOI,
      putOI,
      totalCallOI,
      totalPutOI,
      pcRatio: totalCallOI > 0 ? totalPutOI / totalCallOI : 0,
      staleCount,
    };
  }, [chain, strikeWindowPct]);

  if (!chain) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-12 text-center text-sm text-slate-400">
        {loading ? 'Loading live Yahoo Finance option chain...' : 'No option chain data available.'}
      </div>
    );
  }

  const rows = (viewSide === 'call' ? chain.calls : chain.puts).filter(
    (r) =>
      r.strike >= chain.spot * (1 - strikeWindowPct / 100) &&
      r.strike <= chain.spot * (1 + strikeWindowPct / 100)
  );

  const maxOI = smileData
    ? Math.max(1, ...smileData.callOI, ...smileData.putOI)
    : 1;

  return (
    <div className="space-y-5">
      {/* Expiration Date Selector Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-2">
            <span>Live Listed Expirations ({chain.ticker} · Spot ${chain.spot.toFixed(2)})</span>
            {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {chain.expiries.slice(0, 12).map((exp) => (
              <button
                key={exp}
                onClick={() => onSelectExpiry(exp)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono transition ${
                  exp === chain.expiry
                    ? 'bg-sky-500 text-white font-semibold shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {exp}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono">
          <div>
            <div className="text-slate-400">ACTUAL DTE</div>
            <div className="font-bold text-sm">{chain.actual_days} Days</div>
          </div>
          <div>
            <div className="text-slate-400">PUT / CALL OI</div>
            <div className="font-bold text-sm text-amber-400">
              {smileData?.pcRatio.toFixed(2)}x
            </div>
          </div>
          <div>
            <div className="text-slate-400">STALE LAST QUOTES</div>
            <div className="font-bold text-sm text-rose-400">
              {smileData?.staleCount ?? 0} Contracts
            </div>
          </div>
        </div>
      </div>

      {/* Volatility Smile & Open Interest Charts */}
      {smileData && smileData.strikes.length > 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-semibold">Live Implied Volatility Smile / Skew</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Brent-solved Black-Scholes IV across strikes vs. flat HV30 & S&P 500 VIX
                </p>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-md p-0.5 text-[11px] font-mono">
                {[12, 20, 35].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => setStrikeWindowPct(pct)}
                    className={`px-2 py-0.5 rounded ${
                      strikeWindowPct === pct
                        ? 'bg-sky-500 text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ±{pct}%
                  </button>
                ))}
              </div>
            </div>

            <InteractiveLineChart
              xValues={smileData.strikes}
              series={[
                {
                  id: 'call-iv',
                  label: 'Call Market IV',
                  color: '#38bdf8',
                  data: smileData.callIVs,
                },
                {
                  id: 'put-iv',
                  label: 'Put Market IV',
                  color: '#f43f5e',
                  data: smileData.putIVs,
                },
              ]}
              verticalLines={[
                { xValue: chain.spot, label: `Spot $${chain.spot.toFixed(1)}`, color: '#10b981' },
              ]}
              horizontalLines={[
                {
                  yValue: chain.hv_30d * 100,
                  label: `30D Realized ${(chain.hv_30d * 100).toFixed(1)}%`,
                  color: '#a855f7',
                },
                {
                  yValue: chain.vix * 100,
                  label: `VIX ${(chain.vix * 100).toFixed(1)}%`,
                  color: '#f59e0b',
                },
              ]}
              xFormat={(v) => `$${v.toFixed(0)}`}
              yFormat={(v) => `${v.toFixed(1)}%`}
              xAxisTitle="Strike Price K ($)"
              height={245}
            />
          </div>

          {/* Open Interest Wall Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold">Open Interest Positioning by Strike</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Call Open Interest (Cyan) vs. Put Open Interest (Rose) around Spot
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-sky-400">
                    Calls: {smileData.totalCallOI.toLocaleString()}
                  </span>
                  <span className="text-rose-400">
                    Puts: {smileData.totalPutOI.toLocaleString()}
                  </span>
                </div>
              </div>

              <svg viewBox="0 0 640 230" className="w-full h-auto">
                {smileData.strikes.map((k, idx) => {
                  const n = smileData.strikes.length;
                  const slotW = 570 / n;
                  const barW = Math.max(2, Math.min(10, slotW * 0.42));
                  const baseX = 50 + idx * slotW;
                  const cH = (smileData.callOI[idx] / maxOI) * 175;
                  const pH = (smileData.putOI[idx] / maxOI) * 175;
                  return (
                    <g key={k}>
                      <rect
                        x={baseX}
                        y={200 - cH}
                        width={barW}
                        height={cH}
                        fill="#38bdf8"
                        rx="1.5"
                      />
                      <rect
                        x={baseX + barW + 1}
                        y={200 - pH}
                        width={barW}
                        height={pH}
                        fill="#f43f5e"
                        rx="1.5"
                      />
                      {idx % Math.max(1, Math.floor(n / 6)) === 0 && (
                        <text
                          x={baseX + barW}
                          y={216}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          ${k}
                        </text>
                      )}
                    </g>
                  );
                })}
                <line x1={48} x2={624} y1={200} y2={200} stroke="#334155" strokeWidth="1" />
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* Live Option Chain Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewSide('call')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewSide === 'call'
                  ? 'bg-sky-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              CALL CONTRACTS ({chain.calls.length})
            </button>
            <button
              onClick={() => setViewSide('put')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewSide === 'put'
                  ? 'bg-rose-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              PUT CONTRACTS ({chain.puts.length})
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>
              <strong className="text-amber-500">STALE</strong> badge marks contracts where Yahoo's{' '}
              <code className="font-mono">lastPrice</code> lies outside live{' '}
              <code className="font-mono">[Bid, Ask]</code> — showing why we price off{' '}
              <strong>Mid</strong>!
            </span>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0E1420] text-slate-500 dark:text-slate-400 font-mono uppercase border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Strike (K)</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-3 text-right">Bid</th>
                <th className="py-2.5 px-3 text-right">Ask</th>
                <th className="py-2.5 px-3 text-right">Live Mid</th>
                <th className="py-2.5 px-3 text-right">Last Trade</th>
                <th className="py-2.5 px-3 text-right">BSM Model</th>
                <th className="py-2.5 px-3 text-right">Diff (Mid-BS)</th>
                <th className="py-2.5 px-3 text-right">Solved IV</th>
                <th className="py-2.5 px-3 text-right">Delta</th>
                <th className="py-2.5 px-3 text-right">Volume / OI</th>
                <th className="py-2.5 px-3 text-right">Load</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 font-mono tabular-nums">
              {rows.map((r) => (
                <tr
                  key={r.contractSymbol}
                  onClick={() =>
                    onLoadContractIntoPricer(r.strike, chain.actual_days, viewSide, r.solved_iv)
                  }
                  className={`cursor-pointer transition ${
                    r.moneyness === 'ITM'
                      ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/10'
                      : r.moneyness === 'ATM'
                      ? 'bg-sky-500/10 hover:bg-sky-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <td className="py-2 px-3 font-bold">${r.strike.toFixed(2)}</td>
                  <td className="py-2 px-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        r.moneyness === 'ITM'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : r.moneyness === 'ATM'
                          ? 'bg-sky-500/20 text-sky-400'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {r.moneyness}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">
                    ${r.bid.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">
                    ${r.ask.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                    ${r.mid.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <span className="inline-flex items-center gap-1.5">
                      <span>${r.lastPrice.toFixed(2)}</span>
                      {r.stale_last ? (
                        <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-400 text-[9.5px] font-bold">
                          STALE
                        </span>
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-emerald-500/70" />
                      )}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right text-sky-400 font-semibold">
                    ${r.bs_price.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      r.edge >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {r.edge >= 0 ? '+' : ''}
                    {r.edge.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.solved_iv ? `${(r.solved_iv * 100).toFixed(1)}%` : '—'}
                  </td>
                  <td className="py-2 px-3 text-right">{r.delta.toFixed(3)}</td>
                  <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">
                    {r.volume.toLocaleString()} / {r.openInterest.toLocaleString()}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <span className="inline-flex items-center gap-0.5 text-sky-400 hover:underline font-sans">
                      Use <ArrowRight className="w-3 h-3" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
