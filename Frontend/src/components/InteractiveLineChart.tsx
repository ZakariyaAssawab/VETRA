import React, { useEffect, useState, useRef } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw } from 'lucide-react';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  data: (number | null)[];
  dashed?: boolean;
  strokeWidth?: number;
  fillZeroSplit?: boolean; // Shade emerald above 0 and rose below 0
  areaFill?: boolean;
}

export interface VerticalRefLine {
  xValue: number;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface HorizontalRefLine {
  yValue: number;
  label?: string;
  color: string;
  dashed?: boolean;
}

interface InteractiveLineChartProps {
  xValues: number[];
  xLabels?: string[];
  series: ChartSeries[];
  height?: number;
  xFormat?: (v: number, idx: number) => string;
  yFormat?: (v: number) => string;
  verticalLines?: VerticalRefLine[];
  horizontalLines?: HorizontalRefLine[];
  xAxisTitle?: string;
  yAxisTitle?: string;
}

export const InteractiveLineChart: React.FC<InteractiveLineChartProps> = ({
  xValues,
  xLabels,
  series,
  height = 250,
  xFormat = (v) => `$${v.toFixed(1)}`,
  yFormat = (v) => v.toFixed(2),
  verticalLines = [],
  horizontalLines = [],
  xAxisTitle,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [view, setView] = useState({ start: 0, count: xValues.length });
  const dataKey = `${xValues.length}:${xValues[0]}:${xValues[xValues.length - 1]}`;

  useEffect(() => {
    setView({ start: 0, count: xValues.length });
    setHoverIdx(null);
  }, [dataKey, xValues.length]);

  const W = 680;
  const H = height;
  const pad = { top: 40, right: 20, bottom: xAxisTitle ? 36 : 26, left: 58 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  if (xValues.length < 2 || series.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-lg"
      >
        Insufficient data points for chart
      </div>
    );
  }

  const visibleCount = Math.min(xValues.length, Math.max(2, view.count));
  const viewStart = Math.min(Math.max(0, view.start), xValues.length - visibleCount);
  const visibleIndices = Array.from({ length: visibleCount }, (_, i) => viewStart + i);
  const xMin = xValues[viewStart];
  const xMax = xValues[viewStart + visibleCount - 1];
  const xSpan = Math.max(1e-9, xMax - xMin);

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const s of series) {
    for (const v of s.data) {
      if (v !== null && Number.isFinite(v)) {
        if (v < yMin) yMin = v;
        if (v > yMax) yMax = v;
      }
    }
  }
  for (const hl of horizontalLines) {
    if (Number.isFinite(hl.yValue)) {
      if (hl.yValue < yMin) yMin = hl.yValue;
      if (hl.yValue > yMax) yMax = hl.yValue;
    }
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (Math.abs(yMax - yMin) < 1e-6) {
    yMin -= 1;
    yMax += 1;
  }
  const yPad = (yMax - yMin) * 0.08;
  yMin -= yPad;
  yMax += yPad;
  const ySpan = Math.max(1e-9, yMax - yMin);

  const toX = (xVal: number) => pad.left + ((xVal - xMin) / xSpan) * plotW;
  const toY = (yVal: number) => pad.top + plotH - ((yVal - yMin) / ySpan) * plotH;

  // Build tick arrays
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);
  const xTickIndices = Array.from(
    new Set([0, 0.25, 0.5, 0.75, 1].map((t) => viewStart + Math.round(t * (visibleCount - 1))))
  );

  const buildPath = (data: (number | null)[]) => {
    const parts: string[] = [];
    let penDown = false;
    for (const i of visibleIndices) {
      const val = data[i];
      if (val === null || !Number.isFinite(val)) {
        penDown = false;
        continue;
      }
      const px = toX(xValues[i]).toFixed(2);
      const py = toY(val).toFixed(2);
      parts.push(`${penDown ? 'L' : 'M'}${px},${py}`);
      penDown = true;
    }
    return parts.join(' ');
  };

  const buildAreaPath = (data: (number | null)[], baselineY: number) => {
    const validIndices: number[] = [];
    for (const i of visibleIndices) {
      if (data[i] !== null && Number.isFinite(data[i] as number)) {
        validIndices.push(i);
      }
    }
    if (validIndices.length < 2) return '';
    const linePart = validIndices
      .map((idx, k) => `${k === 0 ? 'M' : 'L'}${toX(xValues[idx]).toFixed(2)},${toY(data[idx] as number).toFixed(2)}`)
      .join(' ');
    const firstX = toX(xValues[validIndices[0]]).toFixed(2);
    const lastX = toX(xValues[validIndices[validIndices.length - 1]]).toFixed(2);
    return `${linePart} L${lastX},${baselineY.toFixed(2)} L${firstX},${baselineY.toFixed(2)} Z`;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clampedX = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const targetVal = xMin + ((clampedX - pad.left) / plotW) * xSpan;
    let best = viewStart;
    let bestDist = Infinity;
    for (const i of visibleIndices) {
      const d = Math.abs(xValues[i] - targetVal);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const zoomView = (zoomIn: boolean) => {
    setView((current) => {
      const count = Math.min(xValues.length, Math.max(2, current.count));
      const nextCount = zoomIn
        ? Math.max(2, Math.floor(count * 0.7))
        : Math.min(xValues.length, Math.ceil(count / 0.7));
      const center = current.start + (count - 1) / 2;
      return {
        start: Math.max(
          0,
          Math.min(xValues.length - nextCount, Math.round(center - (nextCount - 1) / 2))
        ),
        count: nextCount,
      };
    });
    setHoverIdx(null);
  };

  const panView = (direction: -1 | 1) => {
    setView((current) => ({
      ...current,
      start: Math.max(
        0,
        Math.min(
          xValues.length - current.count,
          current.start + direction * Math.max(1, Math.floor(current.count * 0.25))
        )
      ),
    }));
    setHoverIdx(null);
  };

  const verticalLabelPositions: { x: number; width: number; lane: number }[] = [];
  const positionedVerticalLines = verticalLines.map((vl) => {
    const x = toX(vl.xValue);
    const width = vl.label.length * 5.7;
    let lane = 0;
    while (
      verticalLabelPositions.some(
        (placed) =>
          placed.lane === lane && Math.abs(placed.x - x) < (placed.width + width) / 2 + 4
      )
    ) {
      lane++;
    }
    verticalLabelPositions.push({ x, width, lane });
    return { vl, x, labelX: Math.max(pad.left + width / 2, Math.min(pad.left + plotW - width / 2, x)), lane };
  });

  const horizontalLabelYs: number[] = [];
  const positionedHorizontalLines = horizontalLines.map((hl) => {
    let labelY = toY(hl.yValue) - 4;
    if (hl.label) {
      const minY = pad.top + 10;
      const maxY = pad.top + plotH - 2;
      const preferredY = Math.max(minY, Math.min(maxY, labelY));
      const candidates = [preferredY];
      for (let offset = 12; offset <= maxY - minY; offset += 12) {
        candidates.push(preferredY - offset, preferredY + offset);
      }
      labelY =
        candidates.find(
          (candidate) =>
            candidate >= minY &&
            candidate <= maxY &&
            horizontalLabelYs.every((placedY) => Math.abs(placedY - candidate) >= 12)
        ) ?? preferredY;
      horizontalLabelYs.push(labelY);
    }
    return { hl, labelY };
  });

  const zeroY = Math.max(pad.top, Math.min(pad.top + plotH, toY(0)));
  const clipId = React.useId().replace(/:/g, '');

  return (
    <div className="relative select-none w-full">
      <div className="mb-1 flex justify-end gap-1">
        <button
          type="button"
          aria-label="Pan chart left"
          title="Pan left"
          disabled={viewStart === 0}
          onClick={() => panView(-1)}
          className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={visibleCount === xValues.length}
          onClick={() => zoomView(false)}
          className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={visibleCount <= 2}
          onClick={() => zoomView(true)}
          className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Reset chart view"
          title="Reset chart view"
          disabled={visibleCount === xValues.length && viewStart === 0}
          onClick={() => {
            setView({ start: 0, count: xValues.length });
            setHoverIdx(null);
          }}
          className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Pan chart right"
          title="Pan right"
          disabled={viewStart + visibleCount >= xValues.length}
          onClick={() => panView(1)}
          className="rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto overflow-visible"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <clipPath id={`clip-pos-${clipId}`}>
            <rect x={pad.left} y={pad.top} width={plotW} height={Math.max(0, zeroY - pad.top)} />
          </clipPath>
          <clipPath id={`clip-neg-${clipId}`}>
            <rect x={pad.left} y={zeroY} width={plotW} height={Math.max(0, pad.top + plotH - zeroY)} />
          </clipPath>
        </defs>

        {/* Horizontal grid lines & Y labels */}
        {yTicks.map((yt, idx) => {
          const yPos = toY(yt);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yPos}
                y2={yPos}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800/80"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={yPos + 3.5}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono tabular-nums"
              >
                {yFormat(yt)}
              </text>
            </g>
          );
        })}

        {/* X axis ticks */}
        {xTickIndices.map((ti, idx) => {
          const xPos = toX(xValues[ti]);
          const label = xLabels ? xLabels[ti] : xFormat(xValues[ti], ti);
          return (
            <text
              key={idx}
              x={xPos}
              y={pad.top + plotH + 16}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono tabular-nums"
            >
              {label}
            </text>
          );
        })}

        {xAxisTitle && (
          <text
            x={pad.left + plotW / 2}
            y={H - 4}
            textAnchor="middle"
            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium"
          >
            {xAxisTitle}
          </text>
        )}

        {/* Horizontal Reference Lines */}
        {positionedHorizontalLines.map(({ hl, labelY }, idx) => {
          if (hl.yValue < yMin || hl.yValue > yMax) return null;
          const yPos = toY(hl.yValue);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yPos}
                y2={yPos}
                stroke={hl.color}
                strokeWidth="1.2"
                strokeDasharray={hl.dashed !== false ? '4 3' : undefined}
                opacity="0.85"
              />
              {hl.label && (
                <text
                  x={pad.left + plotW - 4}
                  y={labelY}
                  textAnchor="end"
                  fill={hl.color}
                  className="text-[9.5px] font-mono font-semibold"
                >
                  {hl.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Vertical Reference Lines */}
        {positionedVerticalLines.map(({ vl, x: xPos, labelX, lane }, idx) => {
          if (vl.xValue < xMin || vl.xValue > xMax) return null;
          return (
            <g key={idx}>
              <line
                x1={xPos}
                x2={xPos}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke={vl.color}
                strokeWidth="1.25"
                strokeDasharray={vl.dashed !== false ? '4 3' : undefined}
                opacity="0.88"
              />
              <text
                x={labelX}
                y={pad.top - 8 - lane * 12}
                textAnchor="middle"
                fill={vl.color}
                className="text-[9.5px] font-mono font-semibold"
              >
                {vl.label}
              </text>
            </g>
          );
        })}

        {/* Shaded Areas & Series Paths */}
        {series.map((s) => (
          <g key={s.id}>
            {s.fillZeroSplit && (
              <>
                <path
                  d={buildAreaPath(s.data, zeroY)}
                  fill="#10b981"
                  fillOpacity="0.16"
                  clipPath={`url(#clip-pos-${clipId})`}
                />
                <path
                  d={buildAreaPath(s.data, zeroY)}
                  fill="#f43f5e"
                  fillOpacity="0.16"
                  clipPath={`url(#clip-neg-${clipId})`}
                />
              </>
            )}
            {s.areaFill && !s.fillZeroSplit && (
              <path
                d={buildAreaPath(s.data, pad.top + plotH)}
                fill={s.color}
                fillOpacity="0.13"
              />
            )}
            <path
              d={buildPath(s.data)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.strokeWidth ?? 2.15}
              strokeDasharray={s.dashed ? '5 4' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Interactive Hover Crosshair & Data Dots */}
        {hoverIdx !== null && (
          <g>
            <line
              x1={toX(xValues[hoverIdx])}
              x2={toX(xValues[hoverIdx])}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="currentColor"
              className="text-slate-400 dark:text-slate-500"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            {series.map((s) => {
              const val = s.data[hoverIdx];
              if (val === null || !Number.isFinite(val)) return null;
              return (
                <circle
                  key={s.id}
                  cx={toX(xValues[hoverIdx])}
                  cy={toY(val)}
                  r="4"
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              );
            })}
          </g>
        )}
      </svg>

      {/* Floating Tooltip */}
      {hoverIdx !== null && (
        <div
          style={{
            left:
              hoverIdx - viewStart > visibleCount * 0.62
                ? undefined
                : `${Math.max(8, ((hoverIdx - viewStart) / visibleCount) * 85)}%`,
            right: hoverIdx - viewStart > visibleCount * 0.62 ? '12px' : undefined,
            top: '8px',
          }}
          className="pointer-events-none absolute z-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#111724]/95 backdrop-blur-md px-3 py-2 shadow-xl text-xs"
        >
          <div className="font-mono font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 pb-1 mb-1">
            {xLabels ? xLabels[hoverIdx] : xFormat(xValues[hoverIdx], hoverIdx)}
          </div>
          <div className="space-y-0.5">
            {series.map((s) => {
              const val = s.data[hoverIdx];
              if (val === null || !Number.isFinite(val)) return null;
              return (
                <div key={s.id} className="flex items-center justify-between gap-4 font-mono tabular-nums">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.label}:
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">{yFormat(val)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
