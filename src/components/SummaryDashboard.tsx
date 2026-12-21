import React, { useMemo } from 'react';
import {
  AfFieldConfig,
  GadoTableData,
  InfoColumnMeta,
  LoadedParquetFile,
  PedSample,
  RohRegion,
  VariantRow,
} from '../types/variant';
import { DEFAULT_AF_CONFIG, resolveInfoColumnKey } from '../lib/appConfig';
import { matchGadoForRow } from '../lib/gado';
import { compareChrom } from '../lib/genotypes';
import { summarizeRohRegions } from '../lib/roh';
import { PedigreeDiagram } from './PedigreeDiagram';
import { BarDatum, ScatterPoint, SimpleBarChart, SimpleScatterChart } from './SvgChart';

interface SummaryDashboardProps {
  loadedFiles: LoadedParquetFile[];
  activeFamilyId: string;
  candidateRows: VariantRow[];
  filteredCandidateRows: VariantRow[];
  clinvarRows: VariantRow[];
  pedigree: PedSample[];
  rohRegions: RohRegion[];
  gadoData: GadoTableData | null;
  infoColumns?: InfoColumnMeta[];
  afConfig?: AfFieldConfig;
  onChangeAfConfig?: (next: AfFieldConfig) => void;
}

const AF_BINS = [
  { label: '<=0.005', test: (v: number) => v <= 0.005 },
  { label: '0.005-0.01', test: (v: number) => v > 0.005 && v <= 0.01 },
  { label: '0.01-0.05', test: (v: number) => v > 0.01 && v <= 0.05 },
  { label: '>0.05', test: (v: number) => v > 0.05 },
];

export const SummaryDashboard: React.FC<SummaryDashboardProps> = ({
  loadedFiles,
  activeFamilyId,
  candidateRows,
  filteredCandidateRows,
  clinvarRows,
  pedigree,
  rohRegions,
  gadoData,
  infoColumns,
  afConfig = DEFAULT_AF_CONFIG,
  onChangeAfConfig,
}) => {
  const stats = useMemo(() => {
    const distinctVars = new Set<string>();
    const distinctSmall = new Set<string>();
    const distinctSv = new Set<string>();
    const distinctDom = new Set<string>();
    const distinctRec = new Set<string>();
    const distinctDnm = new Set<string>();
    const distinctComp = new Set<string>();
    const gadoHits = new Set<string>();

    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}::${r.alt_allele}`;
      distinctVars.add(k);
      if (r.source_type === 'sv') distinctSv.add(k);
      else distinctSmall.add(k);
      if (r.is_dominant) distinctDom.add(k);
      if (r.is_recessive) distinctRec.add(k);
      if (r.is_denovo) distinctDnm.add(k);
      if (r.is_compound_het) distinctComp.add(k);
      if (r.gene_symbol && matchGadoForRow(r, gadoData)) {
        gadoHits.add(`${r.family_id}::${r.gene_symbol}`);
      }
    }

    const scopedCandidates =
      activeFamilyId === 'ALL'
        ? candidateRows
        : candidateRows.filter((r) => r.family_id === activeFamilyId);
    const scopedClinvar =
      activeFamilyId === 'ALL'
        ? clinvarRows
        : clinvarRows.filter((r) => r.family_id === activeFamilyId);
    const distinctClinvar = new Set(
      scopedClinvar.map((r) => `${r.family_id}::${r.variant_id}::${r.alt_allele}`)
    ).size;

    return {
      totalRows: filteredCandidateRows.length,
      unfilteredRows: scopedCandidates.length,
      distinctVars: distinctVars.size,
      distinctSmall: distinctSmall.size,
      distinctSv: distinctSv.size,
      distinctDom: distinctDom.size,
      distinctRec: distinctRec.size,
      distinctDnm: distinctDnm.size,
      distinctComp: distinctComp.size,
      distinctClinvar,
      gadoHits: gadoHits.size,
    };
  }, [filteredCandidateRows, candidateRows, clinvarRows, gadoData, activeFamilyId]);

  const inheritanceChart: BarDatum[] = useMemo(
    () => [
      { label: 'Dominant', value: stats.distinctDom, color: '#2563eb' },
      { label: 'Recessive', value: stats.distinctRec, color: '#7c3aed' },
      { label: 'De novo', value: stats.distinctDnm, color: '#dc2626' },
      { label: 'Comp-Het', value: stats.distinctComp, color: '#059669' },
    ],
    [stats]
  );

  const typeChart: BarDatum[] = useMemo(() => {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const label = r.source_type === 'sv' ? `SV:${r.sv_type ?? 'OTHER'}` : 'Small';
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].map(([label, value]) => ({
      label,
      value,
      color: label === 'Small' ? '#0284c7' : '#d97706',
    }));
  }, [filteredCandidateRows]);

  const consequenceChart: BarDatum[] = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filteredCandidateRows) {
      const terms = (r.consequence ?? 'unannotated')
        .split('&')
        .map((s) => s.trim())
        .filter(Boolean);
      const uniqueTerms = terms.length > 0 ? new Set(terms) : new Set(['unannotated']);
      for (const csq of uniqueTerms) {
        counts.set(csq, (counts.get(csq) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([label, value]) => ({
        label,
        value,
        color: label.toLowerCase().startsWith('greendb_') ? '#7c3aed' : '#0f766e',
      }));
  }, [filteredCandidateRows]);

  const chromChart: BarDatum[] = useMemo(() => {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      counts.set(r.chrom, (counts.get(r.chrom) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => compareChrom(a[0], b[0]))
      .map(([label, value]) => ({ label, value, color: '#4f46e5' }));
  }, [filteredCandidateRows]);

  // Resolve available INFO columns from props or loadedFiles
  const effectiveInfoColumns = useMemo(() => {
    if (infoColumns && infoColumns.length > 0) return infoColumns;
    const map = new Map<string, InfoColumnMeta>();
    for (const lf of loadedFiles) {
      for (const c of lf.infoColumns) {
        if (!map.has(c.name)) map.set(c.name, c);
      }
    }
    return [...map.values()];
  }, [infoColumns, loadedFiles]);

  const numericInfoColumns = useMemo(
    () => effectiveInfoColumns.filter((c) => c.kind === 'number'),
    [effectiveInfoColumns]
  );

  const resolvedCohortAfCol = useMemo(
    () => resolveInfoColumnKey(effectiveInfoColumns, afConfig.cohortAfField, true),
    [effectiveInfoColumns, afConfig.cohortAfField]
  );

  const resolvedPopAfCol = useMemo(
    () => resolveInfoColumnKey(effectiveInfoColumns, afConfig.populationAfField, true),
    [effectiveInfoColumns, afConfig.populationAfField]
  );

  const missingAfMessages = useMemo(() => {
    const missing: string[] = [];
    if (!resolvedCohortAfCol) {
      missing.push(`Cohort AF ("${afConfig.cohortAfField}")`);
    }
    if (!resolvedPopAfCol) {
      missing.push(`Population AF ("${afConfig.populationAfField}")`);
    }
    return missing;
  }, [resolvedCohortAfCol, resolvedPopAfCol, afConfig]);

  // Contrasting Cohort AF vs Population AF Distribution
  const afDistributionData: BarDatum[] = useMemo(() => {
    if (!resolvedCohortAfCol || !resolvedPopAfCol) return [];
    const cohortCounts = AF_BINS.map(() => 0);
    const popCounts = AF_BINS.map(() => 0);
    const seen = new Set<string>();
    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const cVal = r.infoColumns[resolvedCohortAfCol.name];
      if (typeof cVal === 'number' && Number.isFinite(cVal) && cVal >= 0) {
        for (let i = 0; i < AF_BINS.length; i++) {
          if (AF_BINS[i].test(cVal)) {
            cohortCounts[i]++;
            break;
          }
        }
      }
      const pVal = r.infoColumns[resolvedPopAfCol.name];
      if (typeof pVal === 'number' && Number.isFinite(pVal) && pVal >= 0) {
        for (let i = 0; i < AF_BINS.length; i++) {
          if (AF_BINS[i].test(pVal)) {
            popCounts[i]++;
            break;
          }
        }
      }
    }
    return AF_BINS.map((b, i) => ({
      label: b.label,
      value: cohortCounts[i],
      secondaryValue: popCounts[i],
      color: '#0369a1',
    }));
  }, [filteredCandidateRows, resolvedCohortAfCol, resolvedPopAfCol]);

  // Contrasting Population AF (X) vs Cohort AF (Y) Scatter
  const afScatterPoints: ScatterPoint[] = useMemo(() => {
    if (!resolvedCohortAfCol || !resolvedPopAfCol) return [];
    const pts: ScatterPoint[] = [];
    const seen = new Set<string>();
    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const popVal = r.infoColumns[resolvedPopAfCol.name];
      const cohVal = r.infoColumns[resolvedCohortAfCol.name];
      if (
        typeof popVal === 'number' &&
        Number.isFinite(popVal) &&
        popVal >= 0 &&
        typeof cohVal === 'number' &&
        Number.isFinite(cohVal) &&
        cohVal >= 0
      ) {
        pts.push({
          x: popVal,
          y: cohVal,
          label: `${r.variant_id} (${r.gene_symbol ?? 'non-genic'})`,
          passed: true,
        });
      }
    }
    return pts;
  }, [filteredCandidateRows, resolvedCohortAfCol, resolvedPopAfCol]);

  const rohSummary = useMemo(() => summarizeRohRegions(rohRegions), [rohRegions]);
  const rohSizeBars: BarDatum[] = [
    { label: '<500 kb', value: rohSummary.sizeBins.small, color: '#0ea5e9' },
    { label: '500 kb - 2 Mb', value: rohSummary.sizeBins.medium, color: '#6366f1' },
    { label: '>=2 Mb', value: rohSummary.sizeBins.large, color: '#be185d' },
  ];

  const activeMetadata = loadedFiles.find(
    (f) => activeFamilyId === 'ALL' || f.metadata.family_id === activeFamilyId
  )?.metadata;

  const showSingleFamilyPedigree = activeFamilyId !== 'ALL';

  return (
    <div className="dashboard-view" role="region" aria-label="Cohort Overview and Charts">
      <div className="section-banner">
        <div>
          <h2>
            Overview:{' '}
            {activeFamilyId === 'ALL' ? 'All Loaded Families (Cohort)' : `Family ${activeFamilyId}`}
          </h2>
          {activeMetadata && (
            <p className="muted-text">
              Dataset: <strong>{activeMetadata.dataset_name}</strong> · Format v{activeMetadata.format_version}
            </p>
          )}
        </div>
        {onChangeAfConfig && (
          <div className="inline-controls af-config-bar" aria-label="AF Comparison Fields">
            <label className="inline-field-compact">
              <span>Cohort AF:</span>
              <input
                type="text"
                list="numeric-info-fields-list"
                data-testid="cohort-af-field-input"
                value={afConfig.cohortAfField}
                onChange={(e) =>
                  onChangeAfConfig({ ...afConfig, cohortAfField: e.target.value })
                }
                placeholder="AF"
              />
            </label>
            <label className="inline-field-compact">
              <span>Population AF:</span>
              <input
                type="text"
                list="numeric-info-fields-list"
                data-testid="population-af-field-input"
                value={afConfig.populationAfField}
                onChange={(e) =>
                  onChangeAfConfig({ ...afConfig, populationAfField: e.target.value })
                }
                placeholder="gnomad_af"
              />
            </label>
            <datalist id="numeric-info-fields-list">
              {numericInfoColumns.map((c) => (
                <option key={c.name} value={c.label} />
              ))}
            </datalist>
          </div>
        )}
      </div>

      <div className="kpi-grid" aria-label="Summary KPIs">
        <div className="kpi-card">
          <span className="kpi-label">Distinct Variants</span>
          <strong className="kpi-value" data-testid="kpi-distinct-variants">{stats.distinctVars}</strong>
          <span className="kpi-sub">{stats.totalRows} / {stats.unfilteredRows} gene-link rows</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Small vs SV</span>
          <strong className="kpi-value">{stats.distinctSmall} / {stats.distinctSv}</strong>
          <span className="kpi-sub">Small variants / Structural</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Dominant / Recessive</span>
          <strong className="kpi-value">{stats.distinctDom} / {stats.distinctRec}</strong>
          <span className="kpi-sub">Distinct variants</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">De novo / Comp-Het</span>
          <strong className="kpi-value">{stats.distinctDnm} / {stats.distinctComp}</strong>
          <span className="kpi-sub">Distinct variants</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">ClinVar P/LP</span>
          <strong className="kpi-value">{stats.distinctClinvar}</strong>
          <span className="kpi-sub">Filter-bypass table</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">GADO Matched Genes</span>
          <strong className="kpi-value">{stats.gadoHits}</strong>
          <span className="kpi-sub">{gadoData ? 'GADO active' : 'No GADO loaded'}</span>
        </div>
      </div>

      {showSingleFamilyPedigree && (
        <div className="panel-card" data-testid="overview-pedigree-panel">
          <h3>Pedigree Structure &amp; Summary — Family {activeFamilyId}</h3>
          {pedigree.length <= 1 ? (
            <p className="muted-text" data-testid="pedigree-singleton-badge">
              <span className="badge badge-info">SINGLETON</span>{' '}
              {pedigree.length === 1
                ? `Sample ${pedigree[0].iid} (Phenotype: ${pedigree[0].phenotype === 2 ? 'Affected' : 'Unaffected/Unknown'})`
                : 'No pedigree metadata rows loaded.'}
            </p>
          ) : (
            <>
              <PedigreeDiagram pedigree={pedigree} familyId={activeFamilyId} />
              <div className="table-scroll mt-sm">
                <table className="data-table compact" data-testid="pedigree-table">
                  <thead>
                    <tr>
                      <th>Family ID</th>
                      <th>Sample ID (IID)</th>
                      <th>Father (PID)</th>
                      <th>Mother (MID)</th>
                      <th>Sex</th>
                      <th>Phenotype</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedigree.map((p) => (
                      <tr key={`${p.fid}::${p.iid}`}>
                        <td>{p.fid}</td>
                        <td><strong>{p.iid}</strong></td>
                        <td>{p.pid}</td>
                        <td>{p.mid}</td>
                        <td>{p.sex === 1 ? 'Male (1)' : p.sex === 2 ? 'Female (2)' : 'Unknown (0)'}</td>
                        <td>
                          <span className={`badge ${p.phenotype === 2 ? 'badge-affected' : 'badge-unaffected'}`}>
                            {p.phenotype === 2 ? 'Affected (2)' : p.phenotype === 1 ? 'Unaffected (1)' : 'Missing (0)'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <div className="charts-grid">
        <SimpleBarChart
          title="Inheritance Models (Distinct Variants)"
          data={inheritanceChart}
          exportFileName="inheritance_models.svg"
        />
        <SimpleBarChart
          title="Variant Types (Small vs SV)"
          data={typeChart}
          exportFileName="variant_types.svg"
        />
        <SimpleBarChart
          title="Top Consequences (Gene-Link Rows)"
          data={consequenceChart}
          exportFileName="consequences.svg"
        />
        <SimpleBarChart
          title="Chromosome Distribution"
          data={chromChart}
          exportFileName="chromosomes.svg"
        />

        {missingAfMessages.length > 0 ? (
          <div className="chart-card" data-testid="af-distribution-warning" role="alert">
            <div className="chart-header">
              <h4>AF Distribution (Cohort vs Population)</h4>
            </div>
            <div className="status-banner warn">
              <strong>Missing AF column(s):</strong> {missingAfMessages.join(' and ')} not found as
              numeric INFO fields in the loaded Parquet data.
              {numericInfoColumns.length > 0 && (
                <span>
                  {' '}
                  Available numeric INFO fields:{' '}
                  <code>{numericInfoColumns.map((c) => c.label).join(', ')}</code>.
                </span>
              )}{' '}
              Update the Cohort AF / Population AF fields above or via a Session Config JSON.
            </div>
          </div>
        ) : (
          <SimpleBarChart
            title={`AF Distribution (${resolvedCohortAfCol!.label} vs ${resolvedPopAfCol!.label})`}
            data={afDistributionData}
            grouped
            barColor="#0369a1"
            secondaryColor="#d97706"
            primaryLegend={`Cohort (${resolvedCohortAfCol!.label})`}
            secondaryLegend={`Population (${resolvedPopAfCol!.label})`}
            exportFileName="af_distribution.svg"
          />
        )}

        {missingAfMessages.length > 0 ? (
          <div className="chart-card" data-testid="af-scatter-warning" role="alert">
            <div className="chart-header">
              <h4>AF Scatter (Population vs Cohort)</h4>
            </div>
            <div className="status-banner warn">
              <strong>Missing AF column(s):</strong> {missingAfMessages.join(' and ')} required to
              contrast Cohort AF against Population AF.
              {numericInfoColumns.length > 0 && (
                <span>
                  {' '}
                  Available numeric INFO fields:{' '}
                  <code>{numericInfoColumns.map((c) => c.label).join(', ')}</code>.
                </span>
              )}{' '}
              Configure the AF fields above or in your Session Config JSON.
            </div>
          </div>
        ) : (
          <SimpleScatterChart
            title={`AF Scatter (${resolvedPopAfCol!.label} vs ${resolvedCohortAfCol!.label})`}
            points={afScatterPoints}
            xLabel={`Population AF (${resolvedPopAfCol!.label})`}
            yLabel={`Cohort AF (${resolvedCohortAfCol!.label})`}
            exportFileName="af_scatter.svg"
          />
        )}

        <SimpleBarChart
          title={`Detected ROH Intervals (${rohRegions.length} regions)`}
          data={rohSizeBars}
          exportFileName="roh_lengths.svg"
        />
      </div>
    </div>
  );
};
