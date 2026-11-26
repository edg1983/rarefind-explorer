import React, { useEffect, useMemo, useState } from 'react';
import { PedSample, VariantRow } from '../types/variant';
import {
  evaluateAcmgSecondaryFindings,
  filterRelevantClinvarRows,
  getDefaultAcmgTable,
  parseAcmgTableTsv,
  ParsedAcmgTable,
} from '../lib/acmg';
import { formatGenotypesSummary } from '../lib/genotypes';
import {
  serializeDelimitedTable,
  serializeVariantsTable,
  triggerTextDownload,
} from '../lib/export';

interface ClinvarViewProps {
  clinvarRows: VariantRow[];
  activeFamilyId: string;
  pedigreeByFamily?: Map<string, PedSample[]>;
}

export const ClinvarView: React.FC<ClinvarViewProps> = ({
  clinvarRows,
  activeFamilyId,
  pedigreeByFamily = new Map(),
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'rescued' | 'passed'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [acmgTable, setAcmgTable] = useState<ParsedAcmgTable>(() => getDefaultAcmgTable());
  const [acmgError, setAcmgError] = useState<string | null>(null);
  const [isCustomAcmg, setIsCustomAcmg] = useState(false);

  const relevantClinvarRows = useMemo(
    () => filterRelevantClinvarRows(clinvarRows),
    [clinvarRows]
  );

  const acmgEvaluation = useMemo(
    () =>
      evaluateAcmgSecondaryFindings(
        relevantClinvarRows,
        acmgTable,
        pedigreeByFamily,
        activeFamilyId
      ),
    [relevantClinvarRows, acmgTable, pedigreeByFamily, activeFamilyId]
  );

  const handleUploadCustomAcmg = async (file: File | undefined) => {
    if (!file) return;
    setAcmgError(null);
    const text = await file.text();
    const parsed = parseAcmgTableTsv(text, file.name);
    if (parsed.entries.length === 0) {
      setAcmgError(
        parsed.warnings.join(' | ') || 'Could not parse any ACMG genes from uploaded file.'
      );
      return;
    }
    setAcmgTable(parsed);
    setIsCustomAcmg(true);
  };

  const handleResetAcmg = () => {
    setAcmgTable(getDefaultAcmgTable());
    setIsCustomAcmg(false);
    setAcmgError(null);
  };

  const handleExportAcmg = (fmt: 'csv' | 'tsv') => {
    const headers = [
      'family_id',
      'gene',
      'diseases',
      'disorder_mim',
      'category',
      'inheritance',
      'variants_to_report_rule',
      'carrier_summary',
      'reason',
      'variant_ids',
    ];
    const rows = acmgEvaluation.actionable.map((f) => [
      f.familyId,
      f.gene,
      f.diseases.join('; '),
      f.disorderMims.join('; '),
      f.categories.join('; '),
      f.inheritances.join('/'),
      f.matchedRule,
      f.carrierSummary,
      f.reason,
      f.variants.map((v) => v.variant_id).join(','),
    ]);
    triggerTextDownload(
      serializeDelimitedTable(headers, rows, fmt),
      `acmg_secondary_findings.${fmt}`,
      fmt === 'csv' ? 'text/csv' : 'text/tab-separated-values'
    );
  };

  const scoped = useMemo(() => {
    return relevantClinvarRows.filter((r) => {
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
  }, [relevantClinvarRows, activeFamilyId, filterMode, search]);

  const rescuedCount = useMemo(
    () =>
      relevantClinvarRows.filter(
        (r) =>
          (activeFamilyId === 'ALL' || r.family_id === activeFamilyId) &&
          !r.passed_configured_filters
      ).length,
    [relevantClinvarRows, activeFamilyId]
  );

  useEffect(() => {
    setPage(0);
  }, [clinvarRows, activeFamilyId, filterMode, search]);

  const totalPages = Math.max(1, Math.ceil(scoped.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedScoped = useMemo(
    () => scoped.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [scoped, safePage, pageSize]
  );

  return (
    <div className="tab-view" role="region" aria-label="ClinVar Pathogenic and Likely Pathogenic Variants">
      <div className="panel-card" data-testid="acmg-section">
        <div className="toolbar-row">
          <div>
            <h2>
              ACMG Actionable Secondary Findings ({acmgEvaluation.actionable.length})
            </h2>
            <p className="muted-text">
              Evaluated independently against{' '}
              <strong data-testid="acmg-source-label">{acmgTable.sourceName}</strong> (
              {acmgTable.byGene.size} actionable genes / {acmgTable.entries.length} gene-disease
              entries) using each gene&apos;s <code>Variants to report</code> threshold.
            </p>
          </div>
          <div className="btn-row-tight">
            <label className="btn-secondary file-btn">
              Override ACMG TSV
              <input
                type="file"
                data-testid="acmg-upload-input"
                accept=".tsv,.txt"
                onChange={(e) => {
                  void handleUploadCustomAcmg(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {isCustomAcmg && (
              <button
                type="button"
                className="btn-ghost"
                data-testid="acmg-reset-btn"
                onClick={handleResetAcmg}
              >
                Reset to ACMG v3.3
              </button>
            )}
            {acmgEvaluation.actionable.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleExportAcmg('csv')}
                >
                  Export ACMG CSV
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleExportAcmg('tsv')}
                >
                  Export ACMG TSV
                </button>
              </>
            )}
          </div>
        </div>

        {acmgError && (
          <p className="status-banner error mb-sm" role="alert" data-testid="acmg-error">
            {acmgError}
          </p>
        )}

        {acmgEvaluation.actionable.length === 0 ? (
          <p className="empty-box" data-testid="acmg-empty-state">
            No ACMG actionable secondary findings meeting reporting criteria in the loaded ClinVar
            P/LP variants.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" data-testid="acmg-findings-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Gene</th>
                  <th>Disease / Phenotype</th>
                  <th>Category</th>
                  <th>Inh.</th>
                  <th>Variants to Report Rule</th>
                  <th>Carrier Status &amp; Reason</th>
                  <th>Matching Variants</th>
                </tr>
              </thead>
              <tbody>
                {acmgEvaluation.actionable.map((f) => (
                  <tr key={f.id}>
                    <td>{f.familyId}</td>
                    <td>
                      <strong>{f.gene}</strong>{' '}
                      <span className="badge badge-rescued" data-testid="acmg-actionable-badge">
                        ACMG Actionable
                      </span>
                    </td>
                    <td>
                      {f.diseases.join('; ') || '—'}
                      {f.disorderMims.length > 0 && (
                        <div className="muted-small">MIM: {f.disorderMims.join(', ')}</div>
                      )}
                    </td>
                    <td>{f.categories.join(', ') || '—'}</td>
                    <td>{f.inheritances.join('/') || '—'}</td>
                    <td>{f.matchedRule}</td>
                    <td>
                      <div>{f.carrierSummary}</div>
                      <div className="muted-small">{f.reason}</div>
                    </td>
                    <td className="mono-small">
                      {f.variants.map((v) => `${v.variant_id} (${v.clinvar_sig ?? 'P/LP'})`).join('; ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {acmgEvaluation.nonReportableCarriers.length > 0 && (
          <details className="mt-sm" data-testid="acmg-nonreportable-details">
            <summary className="group-label">
              ACMG Gene Variants Not Meeting Secondary Finding Threshold (
              {acmgEvaluation.nonReportableCarriers.length})
            </summary>
            <div className="table-scroll mt-xs">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>Family</th>
                    <th>Gene</th>
                    <th>Rule</th>
                    <th>Why Not Reported</th>
                    <th>Carriers</th>
                  </tr>
                </thead>
                <tbody>
                  {acmgEvaluation.nonReportableCarriers.map((f) => (
                    <tr key={f.id}>
                      <td>{f.familyId}</td>
                      <td><strong>{f.gene}</strong></td>
                      <td>{f.matchedRule}</td>
                      <td>{f.reason}</td>
                      <td>{f.carrierSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>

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
          <>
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
                  {pagedScoped.map((r) => (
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

            <div className="pagination-bar" data-testid="clinvar-pagination">
              <div>
                Page {safePage + 1} of {totalPages} ({scoped.length} total variants)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="ClinVar rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safePage === 0}
                  onClick={() => setPage(safePage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage(safePage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
