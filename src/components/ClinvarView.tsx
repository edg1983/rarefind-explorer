import React, { useMemo, useState } from 'react';
import { VariantRow } from '../types/variant';
import { formatGenotypesSummary } from '../lib/genotypes';
import { serializeVariantsTable, triggerTextDownload } from '../lib/export';

interface ClinvarViewProps {
  clinvarRows: VariantRow[];
  activeFamilyId: string;
}

export const ClinvarView: React.FC<ClinvarViewProps> = ({ clinvarRows, activeFamilyId }) => {
  const [filterMode, setFilterMode] = useState<'all' | 'rescued' | 'passed'>('all');
  const [search, setSearch] = useState('');

  const scoped = useMemo(() => {
    return clinvarRows.filter((r) => {
      if (activeFamilyId !== 'ALL' && r.family_id !== activeFamilyId) return false;
      if (filterMode === 'rescued' && r.passed_configured_filters) return false;
      if (filterMode === 'passed' && !r.passed_configured_filters) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${r.variant_id} ${r.gene_symbol ?? ''} ${r.clinvar_sig ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clinvarRows, activeFamilyId, filterMode, search]);

  const rescuedCount = useMemo(
    () =>
      clinvarRows.filter(
        (r) =>
          (activeFamilyId === 'ALL' || r.family_id === activeFamilyId) &&
          !r.passed_configured_filters
      ).length,
    [clinvarRows, activeFamilyId]
  );

  return (
    <div className="tab-view" role="region" aria-label="ClinVar Pathogenic and Likely Pathogenic Variants">
      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>ClinVar P/LP Filter-Bypass Table ({scoped.length})</h2>
            <p className="muted-text">
              Dedicated <code>.clinvar.parquet</code> table bypassing configured cohort INFO filters.{' '}
              <strong>{rescuedCount}</strong> row(s) were rescued (filtered out by cohort filters).
            </p>
          </div>
          <div className="btn-row-tight">
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerTextDownload(
                  serializeVariantsTable(scoped, 'csv'),
                  'clinvar_plp_variants.csv',
                  'text/csv'
                )
              }
            >
              Export CSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerTextDownload(
                  serializeVariantsTable(scoped, 'tsv'),
                  'clinvar_plp_variants.tsv',
                  'text/tab-separated-values'
                )
              }
            >
              Export TSV
            </button>
          </div>
        </div>

        <div className="inline-controls mb-sm">
          <select
            aria-label="ClinVar filter status mode"
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as 'all' | 'rescued' | 'passed')}
          >
            <option value="all">All ClinVar P/LP</option>
            <option value="rescued">Rescued Only (Bypassed Cohort Filters)</option>
            <option value="passed">Passed Cohort Filters Only</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by gene, variant, ClinVar sig..."
          />
        </div>

        {scoped.length === 0 ? (
          <p className="empty-box" data-testid="clinvar-empty-state">
            No ClinVar Pathogenic / Likely Pathogenic variants loaded for this view.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" data-testid="clinvar-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Cohort Filter Status</th>
                  <th>Variant</th>
                  <th>Gene</th>
                  <th>ClinVar Sig</th>
                  <th>Consequence / Impact</th>
                  <th>Inheritance</th>
                  <th>Genotypes</th>
                </tr>
              </thead>
              <tbody>
                {scoped.map((r) => (
                  <tr key={r.rowKey}>
                    <td>{r.family_id}</td>
                    <td>
                      {r.passed_configured_filters ? (
                        <span className="badge badge-pass" data-testid="clinvar-badge-passed">
                          Passed Filters
                        </span>
                      ) : (
                        <span className="badge badge-rescued" data-testid="clinvar-badge-rescued">
                          Rescued / Filtered Out by Cohort Filters
                        </span>
                      )}
                    </td>
                    <td className="mono-small">{r.variant_id}</td>
                    <td><strong>{r.gene_symbol ?? '—'}</strong></td>
                    <td>{r.clinvar_sig ?? '—'}</td>
                    <td>
                      {r.impact ?? '—'} · {r.consequence ?? '—'}
                    </td>
                    <td>{r.inheritance_models || '—'}</td>
                    <td className="mono-small">{formatGenotypesSummary(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
