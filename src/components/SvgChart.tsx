import React, { memo, useMemo, useRef } from 'react';
import { downloadSvgElement } from '../lib/export';

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

interface SimpleBarChartProps {
  title: string;
  data: BarDatum[];
  height?: number;
  barColor?: string;
  secondaryColor?: string;
  grouped?: boolean;
  primaryLegend?: string;
  secondaryLegend?: string;
  exportFileName?: string;
  verticalThreshold?: number;
  verticalThresholdLabel?: string;
}

export const SimpleBarChart: React.FC<SimpleBarChartProps> = memo(({
  title,
  data,
  height = 220,
  barColor = '#1d4ed8',
  secondaryColor = '#cbd5e1',
  grouped = false,
  primaryLegend,
  secondaryLegend,
  exportFileName,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = 520;
  const padLeft = 48;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 56;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  let maxVal = 1;
  for (let i = 0; i < data.length; i++) {
    const candidate = grouped
      ? Math.max(data[i].value, data[i].secondaryValue ?? 0)
      : data[i].value + (data[i].secondaryValue ?? 0);
    if (candidate > maxVal) maxVal = candidate;
  }

  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const barW = grouped
    ? Math.max(8, Math.min(26, slotW * 0.34))
    : Math.max(10, Math.min(44, slotW * 0.65));

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h4>{title}</h4>
        {exportFileName && (
          <button
            type="button"
            className="btn-xs"
            onClick={() => downloadSvgElement(svgRef.current, exportFileName)}
            aria-label={`Export ${title} as SVG`}
          >
            SVG
          </button>
        )}
      </div>
      {data.length === 0 ? (
        <p className="muted-empty">No data to plot.</p>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="chart-svg"
          role="img"
          aria-label={title}
        >
          <line x1={padLeft} y1={padTop} x2={padLeft} y2={padTop + plotH} stroke="#94a3b8" />
          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={padLeft + plotW}
            y2={padTop + plotH}
            stroke="#94a3b8"
          />
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH - frac * plotH;
            const tickVal = Math.round(maxVal * frac);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + plotW}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3,3"
                />
                <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#475569">
                  {tickVal}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const shortLabel = d.label.length > 16 ? `${d.label.slice(0, 14)}..` : d.label;

            if (grouped) {
              const gap = 3;
              const x1 = cx - barW - gap / 2;
              const x2 = cx + gap / 2;
              const h1 = (d.value / maxVal) * plotH;
              const v2 = d.secondaryValue ?? 0;
              const h2 = (v2 / maxVal) * plotH;
              const y1 = padTop + plotH - h1;
              const y2 = padTop + plotH - h2;
              return (
                <g key={d.label}>
                  <rect
                    x={x1}
                    y={y1}
                    width={barW}
                    height={Math.max(h1, d.value > 0 ? 2 : 0)}
                    fill={d.color ?? barColor}
                    rx={2}
                  >
                    <title>{`${d.label} (${primaryLegend ?? 'Primary'}): ${d.value}`}</title>
                  </rect>
                  <text x={x1 + barW / 2} y={y1 - 4} textAnchor="middle" fontSize="9" fill="#0f172a">
                    {d.value}
                  </text>
                  <rect
                    x={x2}
                    y={y2}
                    width={barW}
                    height={Math.max(h2, v2 > 0 ? 2 : 0)}
                    fill={secondaryColor}
                    rx={2}
                  >
                    <title>{`${d.label} (${secondaryLegend ?? 'Secondary'}): ${v2}`}</title>
                  </rect>
                  <text x={x2 + barW / 2} y={y2 - 4} textAnchor="middle" fontSize="9" fill="#0f172a">
                    {v2}
                  </text>
                  <text
                    x={cx}
                    y={padTop + plotH + 14}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#334155"
                    transform={
                      data.length > 5 ? `rotate(-25 ${cx} ${padTop + plotH + 14})` : undefined
                    }
                  >
                    {shortLabel}
                  </text>
                </g>
              );
            }

            const x = cx - barW / 2;
            const h1 = (d.value / maxVal) * plotH;
            const h2 = ((d.secondaryValue ?? 0) / maxVal) * plotH;
            const y1 = padTop + plotH - h1;
            const y2 = y1 - h2;

            return (
              <g key={d.label}>
                {h2 > 0 && (
                  <rect x={x} y={y2} width={barW} height={h2} fill={secondaryColor} rx={2}>
                    <title>{`${d.label}: ${d.secondaryValue} (secondary)`}</title>
                  </rect>
                )}
                <rect
                  x={x}
                  y={y1}
                  width={barW}
                  height={Math.max(h1, d.value > 0 ? 2 : 0)}
                  fill={d.color ?? barColor}
                  rx={2}
                >
                  <title>{`${d.label}: ${d.value}`}</title>
                </rect>
                <text
                  x={cx}
                  y={(h2 > 0 ? y2 : y1) - 4}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#0f172a"
                >
                  {d.value + (d.secondaryValue ?? 0)}
                </text>
                <text
                  x={cx}
                  y={padTop + plotH + 14}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#334155"
                  transform={
                    data.length > 5 ? `rotate(-25 ${cx} ${padTop + plotH + 14})` : undefined
                  }
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}

          {(primaryLegend || secondaryLegend) && (
            <g transform={`translate(${padLeft + 8}, ${padTop - 4})`}>
              {primaryLegend && (
                <>
                  <rect x={0} y={-8} width={10} height={10} fill={barColor} />
                  <text x={14} y={0} fontSize="10" fill="#334155">
                    {primaryLegend}
                  </text>
                </>
              )}
              {secondaryLegend && (
                <>
                  <rect x={110} y={-8} width={10} height={10} fill={secondaryColor} />
                  <text x={124} y={0} fontSize="10" fill="#334155">
                    {secondaryLegend}
                  </text>
                </>
              )}
            </g>
          )}
        </svg>
      )}
    </div>
  );
});

export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
  passed: boolean;
}

interface SimpleScatterChartProps {
  title: string;
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  exportFileName?: string;
}

export const SimpleScatterChart: React.FC<SimpleScatterChartProps> = memo(({
  title,
  points,
  xLabel,
  yLabel,
  xMin,
  xMax,
  yMin,
  yMax,
  exportFileName,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = 540;
  const height = 260;
  const padLeft = 56;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { dataMinX, dataMaxX, dataMinY, dataMaxY } = useMemo(() => {
    let minXVal = Infinity;
    let maxXVal = -Infinity;
    let minYVal = Infinity;
    let maxYVal = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.x < minXVal) minXVal = pt.x;
      if (pt.x > maxXVal) maxXVal = pt.x;
      if (pt.y < minYVal) minYVal = pt.y;
      if (pt.y > maxYVal) maxYVal = pt.y;
    }
    return {
      dataMinX: minXVal,
      dataMaxX: maxXVal,
      dataMinY: minYVal,
      dataMaxY: maxYVal,
    };
  }, [points]);

  const minX = xMin ?? (points.length ? dataMinX : 0);
  const maxX = xMax ?? (points.length ? dataMaxX : 1);
  const minY = yMin ?? (points.length ? dataMinY : 0);
  const maxY = yMax ?? (points.length ? dataMaxY : 1);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;

  const visiblePoints = useMemo(() => {
    const inBounds: ScatterPoint[] = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
        inBounds.push(pt);
      }
    }
    if (inBounds.length <= 1500) return inBounds;
    const sampled: ScatterPoint[] = [];
    const step = inBounds.length / 1500;
    for (let i = 0; i < 1500; i++) {
      sampled.push(inBounds[Math.floor(i * step)]);
    }
    return sampled;
  }, [points, minX, maxX, minY, maxY]);

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h4>{title}</h4>
        {exportFileName && (
          <button
            type="button"
            className="btn-xs"
            onClick={() => downloadSvgElement(svgRef.current, exportFileName)}
            aria-label={`Export ${title} as SVG`}
          >
            SVG
          </button>
        )}
      </div>
      {points.length === 0 ? (
        <p className="muted-empty">No numeric data points available for selected axes.</p>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="chart-svg"
          role="img"
          aria-label={title}
        >
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill="#f8fafc"
            stroke="#cbd5e1"
          />
          {visiblePoints.map((pt, i) => {
            const px = padLeft + ((pt.x - minX) / spanX) * plotW;
            const py = padTop + plotH - ((pt.y - minY) / spanY) * plotH;
            return (
              <circle
                key={`${pt.label}-${i}`}
                cx={px}
                cy={py}
                r={3.5}
                fill={pt.passed ? '#1d4ed8' : '#94a3b8'}
                fillOpacity={0.75}
              >
                <title>{`${pt.label} (${xLabel}=${pt.x}, ${yLabel}=${pt.y})`}</title>
              </circle>
            );
          })}
          <text x={padLeft} y={padTop + plotH + 14} fontSize="10" fill="#475569">
            {minX.toPrecision(3)}
          </text>
          <text x={padLeft + plotW} y={padTop + plotH + 14} textAnchor="end" fontSize="10" fill="#475569">
            {maxX.toPrecision(3)}
          </text>
          <text x={padLeft + plotW / 2} y={height - 6} textAnchor="middle" fontSize="11" fill="#1e293b">
            {xLabel}
          </text>
          <text x={padLeft - 6} y={padTop + 10} textAnchor="end" fontSize="10" fill="#475569">
            {maxY.toPrecision(3)}
          </text>
          <text x={padLeft - 6} y={padTop + plotH} textAnchor="end" fontSize="10" fill="#475569">
            {minY.toPrecision(3)}
          </text>
          <text
            x={14}
            y={padTop + plotH / 2}
            textAnchor="middle"
            fontSize="11"
            fill="#1e293b"
            transform={`rotate(-90 14 ${padTop + plotH / 2})`}
          >
            {yLabel}
          </text>
        </svg>
      )}
    </div>
  );
});
