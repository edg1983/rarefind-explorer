import React, { useMemo } from 'react';
import {
  GadoTableData,
  LoadedParquetFile,
  PedSample,
  RohRegion,
  VariantRow,
} from '../types/variant';
import { matchGadoForRow } from '../lib/gado';
import { compareChrom } from '../lib/genotypes';
import { summarizeRohRegions } from '../lib/roh';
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
}

export const SummaryDashboard: React.FC<SummaryDashboardProps> = ({
  loadedFiles,
  activeFamilyId,
  candidateRows,
  filteredCandidateRows,
  clinvarRows,
  pedigree,
  rohRegions,
  gadoData,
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
      const csq = (r.consequence ?? 'unannotated').split('&')[0];
      counts.set(csq, (counts.get(csq) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([label, value]) => ({ label, value, color: '#0f766e' }));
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

  // Auto-detect numeric AF column from infoColumns for AF distribution & scatter
  const afInfoColumns = useMemo(() => {
    const cols = new Set<string>();
    for (const lf of loadedFiles) {
      for (const c of lf.infoColumns) {
        if (c.kind === 'number' && /(af|freq|popmax)/i.test(c.name)) {
          cols.add(c.name);
        }
      }
    }
    return [...cols];
  }, [loadedFiles]);

  const afBinsChart: BarDatum[] = useMemo(() => {
    const col = afInfoColumns[0];
    if (!col) return [];
    const bins = { 'VERY_RARE (<=0.005)': 0, 'RARE (<=0.01)': 0, 'LOW_FREQ (<=0.05)': 0, 'COMMON (>0.05)': 0 };
    const seen = new Set<string>();
    for (const r of filteredCandidateRows) {
      const k = `${r.family_id}::${r.variant_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const val = r.infoColumns[col];
      if (typeof val !== 'number') continue;
      if (val <= 0.005) bins['VERY_RARE (<=0.005)']++;
      else if (val <= 0.01) bins['RARE (<=0.01)']++;
      else if (val <= 0.05) bins['LOW_FREQ (<=0.05)']++;
      else bins['COMMON (>0.05)']++;
    }
    return Object.entries(bins).map(([label, value]) => ({ label, value, color: '#0369a1' }));
  }, [filteredCandidateRows, afInfoColumns]);

  const afScatterPoints: ScatterPoint[] = useMemo(() => {
    const colX = afInfoColumns[0];
    if (!colX) return [];
    const colY = afInfoColumns[1];
    const pts: ScatterPoint[] = [];
    for (const r of filteredCandidateRows) {
      const x = r.infoColumns[colX];
      const y = colY ? r.infoColumns[colY] : r.proband_ab;
      if (typeof x === 'number' && typeof y === 'number') {
        pts.push({
          x,
          y,
          label: `${r.variant_id} (${r.gene_symbol ?? 'non-genic'})`,
          passed: true,
        });
      }
    }
    return pts;
  }, [filteredCandidateRows, afInfoColumns]);

  const rohSummary = useMemo(() => summarizeRohRegions(rohRegions), [rohRegions]);
  const rohSizeBars: BarDatum[] = [
    { label: '<500 kb', value: rohSummary.sizeBins.small, color: '#0ea5e9' },
    { label: '500 kb - 2 Mb', value: rohSummary.sizeBins.medium, color: '#6366f1' },
    { label: '>=2 Mb', value: rohSummary.sizeBins.large, color: '#be185d' },
  ];

  const activeMetadata = loadedFiles.find(
    (f) => activeFamilyId === 'ALL' || f.metadata.family_id === activeFamilyId
  )?.metadata;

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

      <div className="panel-card">
        <h3>Pedigree Summary</h3>
        {pedigree.length <= 1 ? (
          <p className="muted-text" data-testid="pedigree-singleton-badge">
            <span className="badge badge-info">SINGLETON</span>{' '}
            {pedigree.length === 1
              ? `Sample ${pedigree[0].iid} (Phenotype: ${pedigree[0].phenotype === 2 ? 'Affected' : 'Unaffected/Unknown'})`
              : 'No pedigree metadata rows loaded.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table compact">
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
        )}
      </div>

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
        {afBinsChart.length > 0 && (
          <SimpleBarChart
            title={`AF Distribution (${afInfoColumns[0].replace(/^info_/, '')})`}
            data={afBinsChart}
            exportFileName="af_distribution.svg"
          />
        )}
        {afScatterPoints.length > 0 && (
          <SimpleScatterChart
            title={`AF Scatter (${afInfoColumns[0].replace(/^info_/, '')} vs ${
              afInfoColumns[1]?.replace(/^info_/, '') ?? 'Proband AB'
            })`}
            points={afScatterPoints}
            xLabel={afInfoColumns[0].replace(/^info_/, '')}
            yLabel={afInfoColumns[1]?.replace(/^info_/, '') ?? 'proband_ab'}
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
