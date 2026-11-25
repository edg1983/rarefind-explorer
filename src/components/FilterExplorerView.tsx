import React, { useMemo, useState } from 'react';
import { FunnelStage, GadoTableData, InfoColumnMeta, VariantRow } from '../types/variant';
import { matchGadoForRow } from '../lib/gado';
import { BarDatum, ScatterPoint, SimpleBarChart, SimpleScatterChart } from './SvgChart';

interface FilterExplorerViewProps {
  funnelStages: FunnelStage[];
  allRows: VariantRow[];
  filteredRows: VariantRow[];
  infoColumns: InfoColumnMeta[];
  gadoData: GadoTableData | null;
}

type CategoryAxis = 'link_source' | 'impact' | 'source_type' | 'chrom' | 'inheritance_models';

function getNumericVal(
  row: VariantRow,
  axis: string,
  gadoData: GadoTableData | null
): number | null {
  if (axis === 'pos') return row.pos;
  if (axis === 'qual') return row.qual;
  if (axis === 'proband_gq') return row.proband_gq;
  if (axis === 'proband_dp') return row.proband_dp;
  if (axis === 'proband_ab') return row.proband_ab;
  if (axis === 'sv_len') return row.sv_len;
  if (axis === 'gado_zscore') return matchGadoForRow(row, gadoData)?.zscore ?? null;
  const v = row.infoColumns[axis];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export const FilterExplorerView: React.FC<FilterExplorerViewProps> = ({
  funnelStages,
  allRows,
  filteredRows,
  infoColumns,
  gadoData,
}) => {
  const [catAxis, setCatAxis] = useState<CategoryAxis>('link_source');
  const [xAxis, setXAxis] = useState<string>('proband_dp');
  const [yAxis, setYAxis] = useState<string>('proband_gq');
  const [xMin, setXMin] = useState('');
  const [xMax, setXMax] = useState('');
  const [yMin, setYMin] = useState('');
  const [yMax, setYMax] = useState('');

  const passingKeys = useMemo(() => new Set(filteredRows.map((r) => r.rowKey)), [filteredRows]);

  const funnelBars: BarDatum[] = useMemo(
    () =>
      funnelStages.map((s) => ({
        label: s.stage,
        value: s.coding + s.regulatory,
        secondaryValue: s.structural,
        color: '#2563eb',
      })),
    [funnelStages]
  );

  const passPctBars: BarDatum[] = useMemo(() => {
    const base = funnelStages[0]?.total || 1;
    return funnelStages.map((s) => {
      const passPct = Math.round((s.total / base) * 100);
      return {
        label: s.stage,
        value: passPct,
        secondaryValue: 100 - passPct,
        color: '#059669',
      };
    });
  }, [funnelStages]);

  const catBars: BarDatum[] = useMemo(() => {
    const passMap = new Map<string, number>();
    const failMap = new Map<string, number>();
    for (const r of allRows) {
      const val = String((r[catAxis] as string | null) ?? 'none') || 'none';
      if (passingKeys.has(r.rowKey)) passMap.set(val, (passMap.get(val) ?? 0) + 1);
      else failMap.set(val, (failMap.get(val) ?? 0) + 1);
    }
    const keys = Array.from(new Set([...passMap.keys(), ...failMap.keys()])).slice(0, 12);
    return keys.map((k) => ({
      label: k,
      value: passMap.get(k) ?? 0,
      secondaryValue: failMap.get(k) ?? 0,
      color: '#1d4ed8',
    }));
  }, [allRows, catAxis, passingKeys]);

  const numericAxisOptions = useMemo(() => {
    const base = ['pos', 'qual', 'proband_gq', 'proband_dp', 'proband_ab', 'sv_len'];
    if (gadoData) base.push('gado_zscore');
    for (const c of infoColumns) {
      if (c.kind === 'number') base.push(c.name);
    }
    return base;
  }, [infoColumns, gadoData]);

  const scatterPoints: ScatterPoint[] = useMemo(() => {
    const pts: ScatterPoint[] = [];
    for (const r of allRows) {
      const xv = getNumericVal(r, xAxis, gadoData);
      const yv = getNumericVal(r, yAxis, gadoData);
      if (xv !== null && yv !== null) {
        pts.push({
          x: xv,
          y: yv,
          label: `${r.variant_id} (${r.gene_symbol ?? 'non-genic'})`,
          passed: passingKeys.has(r.rowKey),
        });
      }
    }
    return pts;
  }, [allRows, xAxis, yAxis, passingKeys, gadoData]);

  const parseOpt = (s: string): number | undefined => {
    const t = s.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
  };

  return (
    <div className="tab-view" role="region" aria-label="Filter Explorer">
      <div className="panel-card">
        <h2>Sequential Filter Funnel</h2>
        <div className="table-scroll">
          <table className="data-table compact" data-testid="filter-funnel-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Total Rows</th>
                <th>Distinct Variants</th>
                <th>Coding</th>
                <th>Regulatory</th>
                <th>Structural (SV)</th>
              </tr>
            </thead>
            <tbody>
              {funnelStages.map((s) => (
                <tr key={s.stage}>
                  <td><strong>{s.stage}</strong></td>
                  <td>{s.total}</td>
                  <td>{s.passedDistinctVariants}</td>
                  <td>{s.coding}</td>
                  <td>{s.regulatory}</td>
                  <td>{s.structural}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="charts-grid">
        <SimpleBarChart
          title="Funnel Counts (Coding+Reg vs SV)"
          data={funnelBars}
          primaryLegend="Coding/Reg"
          secondaryLegend="Structural"
          exportFileName="filter_funnel.svg"
        />
        <SimpleBarChart
          title="Stage % PASS vs % FILTERED"
          data={passPctBars}
          primaryLegend="% PASS"
          secondaryLegend="% FILTERED"
          exportFileName="filter_pass_pct.svg"
        />
      </div>

      <div className="panel-card">
        <div className="toolbar-row">
          <h3>Categorical PASS / FILTER Breakdown</h3>
          <select
            aria-label="Categorical axis"
            value={catAxis}
            onChange={(e) => setCatAxis(e.target.value as CategoryAxis)}
          >
            <option value="link_source">Link Provenance</option>
            <option value="impact">Impact</option>
            <option value="source_type">Source Type</option>
            <option value="chrom">Chromosome</option>
            <option value="inheritance_models">Inheritance Models</option>
          </select>
        </div>
        <SimpleBarChart
          title={`Variants by ${catAxis}`}
          data={catBars}
          primaryLegend="PASS"
          secondaryLegend="FILTERED"
          exportFileName={`categorical_${catAxis}.svg`}
        />
      </div>

      <div className="panel-card">
        <div className="toolbar-row">
          <h3>Interactive Numeric Scatter Plot</h3>
          <div className="btn-row-tight">
            <select aria-label="Scatter X axis" value={xAxis} onChange={(e) => setXAxis(e.target.value)}>
              {numericAxisOptions.map((opt) => (
                <option key={opt} value={opt}>
                  X: {opt}
                </option>
              ))}
            </select>
            <select aria-label="Scatter Y axis" value={yAxis} onChange={(e) => setYAxis(e.target.value)}>
              {numericAxisOptions.map((opt) => (
                <option key={opt} value={opt}>
                  Y: {opt}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="inline-controls mb-sm">
          <input
            type="number"
            step="any"
            placeholder="X min"
            value={xMin}
            onChange={(e) => setXMin(e.target.value)}
          />
          <input
            type="number"
            step="any"
            placeholder="X max"
            value={xMax}
            onChange={(e) => setXMax(e.target.value)}
          />
          <input
            type="number"
            step="any"
            placeholder="Y min"
            value={yMin}
            onChange={(e) => setYMin(e.target.value)}
          />
          <input
            type="number"
            step="any"
            placeholder="Y max"
            value={yMax}
            onChange={(e) => setYMax(e.target.value)}
          />
          <button
            type="button"
            className="btn-xs"
            onClick={() => {
              setXMin('');
              setXMax('');
              setYMin('');
              setYMax('');
            }}
          >
            Reset Scale
          </button>
        </div>
        <SimpleScatterChart
          title={`${xAxis} vs ${yAxis} (Blue = PASS, Gray = FILTERED)`}
          points={scatterPoints}
          xLabel={xAxis}
          yLabel={yAxis}
          xMin={parseOpt(xMin)}
          xMax={parseOpt(xMax)}
          yMin={parseOpt(yMin)}
          yMax={parseOpt(yMax)}
          exportFileName={`scatter_${xAxis}_vs_${yAxis}.svg`}
        />
      </div>
    </div>
  );
};
