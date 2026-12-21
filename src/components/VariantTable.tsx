import React, { useEffect, useMemo, useState } from 'react';
import { GadoTableData, InfoColumnMeta, SavedVariantEntry, VariantRow } from '../types/variant';
import { chromSortRank, formatGenotypesSummary } from '../lib/genotypes';
import { formatGadoZscore, matchGadoForRow } from '../lib/gado';
import { buildIgvSessionXml, serializeVariantsTable, triggerTextDownload } from '../lib/export';

const COLLATOR = new Intl.Collator();
const NUMERIC_COLLATOR = new Intl.Collator(undefined, { numeric: true });
const IMPACT_ORDER: Record<string, number> = { HIGH: 0, MODERATE: 1, LOW: 2, MODIFIER: 3 };

interface VariantTableProps {
  rows: VariantRow[];
  infoColumns: InfoColumnMeta[];
  gadoData: GadoTableData | null;
  savedVariants: SavedVariantEntry[];
  onSaveVariant: (row: VariantRow, note: string) => void;
  onSelectGene?: (geneSymbol: string) => void;
}

type SortKey = 'genomic' | 'gene' | 'impact' | 'gq' | 'gado_zscore';

export const VariantTable: React.FC<VariantTableProps> = ({
  rows,
  infoColumns,
  gadoData,
  savedVariants,
  onSaveVariant,
  onSelectGene,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('genomic');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [selectedRow, setSelectedRow] = useState<VariantRow | null>(null);
  const [bookmarkTarget, setBookmarkTarget] = useState<VariantRow | null>(null);
  const [bookmarkNote, setBookmarkNote] = useState('');

  useEffect(() => {
    setPage(0);
  }, [rows]);

  const savedKeysCurrent = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of savedVariants) {
      map.set(`${s.familyId}::${s.variantId}`, s.familyId);
    }
    return map;
  }, [savedVariants]);

  const savedByVariantId = useMemo(() => {
    const set = new Set<string>();
    for (const s of savedVariants) set.add(s.variantId);
    return set;
  }, [savedVariants]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    if (sortKey === 'genomic') {
      const chromRanks = new Map<string, number>();
      for (const r of copy) {
        if (!chromRanks.has(r.chrom)) chromRanks.set(r.chrom, chromSortRank(r.chrom));
      }
      copy.sort((a, b) => {
        const ra = chromRanks.get(a.chrom)!;
        const rb = chromRanks.get(b.chrom)!;
        let cmp = ra - rb;
        if (cmp === 0 && a.chrom !== b.chrom) {
          cmp = NUMERIC_COLLATOR.compare(a.chrom, b.chrom);
        }
        if (cmp === 0) cmp = a.pos - b.pos;
        return sortAsc ? cmp : -cmp;
      });
    } else if (sortKey === 'gene') {
      copy.sort((a, b) => {
        const cmp = COLLATOR.compare(a.gene_symbol ?? '~~~', b.gene_symbol ?? '~~~');
        return sortAsc ? cmp : -cmp;
      });
    } else if (sortKey === 'impact') {
      copy.sort((a, b) => {
        const cmp = (IMPACT_ORDER[a.impact ?? ''] ?? 9) - (IMPACT_ORDER[b.impact ?? ''] ?? 9);
        return sortAsc ? cmp : -cmp;
      });
    } else if (sortKey === 'gq') {
      copy.sort((a, b) => {
        const cmp = (a.proband_gq ?? -1) - (b.proband_gq ?? -1);
        return sortAsc ? cmp : -cmp;
      });
    } else if (sortKey === 'gado_zscore') {
      const zScores = new Map<VariantRow, number>();
      for (const r of copy) {
        zScores.set(r, matchGadoForRow(r, gadoData)?.zscore ?? -999);
      }
      copy.sort((a, b) => {
        const cmp = (zScores.get(a) ?? -999) - (zScores.get(b) ?? -999);
        return sortAsc ? cmp : -cmp;
      });
    }
    return copy;
  }, [rows, sortKey, sortAsc, gadoData]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = sortedRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key !== 'gq' && key !== 'gado_zscore');
    }
    setPage(0);
  };

  const infoNames = infoColumns.map((c) => c.name);

  return (
    <div className="variant-table-area">
      <div className="toolbar-row">
        <div>
          <strong>{rows.length}</strong> matching candidate gene-link row(s)
        </div>
        <div className="btn-row-tight">
          <button
            type="button"
            className="btn-secondary"
            data-testid="export-variants-csv"
            onClick={() =>
              triggerTextDownload(
                serializeVariantsTable(sortedRows, 'csv', infoNames),
                'rarefind_explorer_variants.csv',
                'text/csv;charset=utf-8'
              )
            }
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn-secondary"
            data-testid="export-variants-tsv"
            onClick={() =>
              triggerTextDownload(
                serializeVariantsTable(sortedRows, 'tsv', infoNames),
                'rarefind_explorer_variants.tsv',
                'text/tab-separated-values;charset=utf-8'
              )
            }
          >
            Export TSV
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="empty-box" data-testid="variants-empty-state">
          No candidate variants match the current filter criteria (or 0-row Parquet loaded).
        </div>
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table" data-testid="variants-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th aria-sort={sortKey === 'genomic' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('genomic')}>
                      Variant / Locus {sortKey === 'genomic' ? (sortAsc ? '▲' : '▼') : ''}
                    </button>
                  </th>
                  <th>Type</th>
                  <th aria-sort={sortKey === 'gene' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('gene')}>
                      Gene {sortKey === 'gene' ? (sortAsc ? '▲' : '▼') : ''}
                    </button>
                  </th>
                  <th>Provenance</th>
                  <th aria-sort={sortKey === 'impact' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('impact')}>
                      Consequence / Impact {sortKey === 'impact' ? (sortAsc ? '▲' : '▼') : ''}
                    </button>
                  </th>
                  <th>Inheritance</th>
                  <th aria-sort={sortKey === 'gq' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('gq')}>
                      Proband GQ/DP/AB {sortKey === 'gq' ? (sortAsc ? '▲' : '▼') : ''}
                    </button>
                  </th>
                  {gadoData && (
                    <th aria-sort={sortKey === 'gado_zscore' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                      <button
                        type="button"
                        className="sort-btn"
                        onClick={() => toggleSort('gado_zscore')}
                      >
                        GADO Z-score {sortKey === 'gado_zscore' ? (sortAsc ? '▲' : '▼') : ''}
                      </button>
                    </th>
                  )}
                  <th>ClinVar</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const gado = matchGadoForRow(row, gadoData);
                  const isSavedHere = savedKeysCurrent.has(`${row.family_id}::${row.variant_id}`);
                  const isSavedOther = !isSavedHere && savedByVariantId.has(row.variant_id);
                  const rowCls = isSavedHere
                    ? 'row-saved-current'
                    : isSavedOther
                    ? 'row-saved-other'
                    : '';

                  return (
                    <tr key={row.rowKey} className={rowCls} data-testid="variant-row">
                      <td>{row.family_id}</td>
                      <td>
                        <div className="mono-strong">{row.chrom}:{row.pos}</div>
                        <div className="muted-small">
                          {row.source_type === 'sv'
                            ? `${row.sv_type ?? 'SV'} (${row.sv_len ?? row.end - row.pos} bp)`
                            : `${row.ref_allele}>${row.alt_allele}`}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${row.source_type === 'sv' ? 'badge-sv' : 'badge-small'}`}>
                          {row.source_type.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        {row.gene_symbol ? (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => onSelectGene?.(row.gene_symbol!)}
                          >
                            <strong>{row.gene_symbol}</strong>
                          </button>
                        ) : (
                          <span className="muted-text">—</span>
                        )}
                        {row.ensembl_gene_id && (
                          <div className="muted-small">{row.ensembl_gene_id}</div>
                        )}
                      </td>
                      <td>
                        <div className="badge-stack">
                          {(row.link_source === 'coding' ||
                            row.link_source.startsWith('coding+')) && (
                            <span className="badge badge-coding">Coding</span>
                          )}
                          {(row.link_source === 'exonic' ||
                            row.link_source.startsWith('exonic+')) && (
                            <span className="badge badge-exonic">Exonic</span>
                          )}
                          {(row.link_source === 'genic' ||
                            row.link_source.startsWith('genic+')) && (
                            <span className="badge badge-genic">Genic</span>
                          )}
                          {row.link_source === 'flanking' && (
                            <span className="badge badge-flanking">Flanking</span>
                          )}
                          {row.is_closest_gene && (
                            <span className="badge badge-closest">Closest</span>
                          )}
                          {row.is_controlled_gene && (
                            <span className="badge badge-controlled">Controlled</span>
                          )}
                          {row.link_source === 'none' && (
                            <span className="badge badge-muted">Non-genic</span>
                          )}
                        </div>
                        {row.regulatory_region_ids && (
                          <div className="muted-small" title={row.regulatory_region_ids}>
                            {row.regulatory_region_ids}
                          </div>
                        )}
                      </td>
                      <td>
                        {row.impact && (
                          <span className={`badge badge-impact-${row.impact.toLowerCase()}`}>
                            {row.impact}
                          </span>
                        )}
                        <div className="muted-small">{row.consequence ?? '—'}</div>
                      </td>
                      <td>
                        <div className="badge-stack">
                          {row.modelsList.map((m) => (
                            <span key={m} className="badge badge-model">
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="mono-small">
                        GQ:{row.proband_gq ?? '—'} DP:{row.proband_dp ?? '—'} AB:
                        {row.proband_ab !== null ? row.proband_ab.toFixed(2) : '—'}
                      </td>
                      {gadoData && (
                        <td className="mono-small">
                          {gado ? (
                            <>
                              Z:{formatGadoZscore(gado.zscore)} R:{gado.rank ?? '—'}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      <td>{row.clinvar_sig ?? '—'}</td>
                      <td>
                        <div className="btn-row-tight">
                          <button
                            type="button"
                            className="btn-xs"
                            onClick={() => setSelectedRow(row)}
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            className="btn-xs"
                            onClick={() => {
                              setBookmarkTarget(row);
                              setBookmarkNote('');
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pagination-bar">
            <div>
              Page {safePage + 1} of {totalPages}
            </div>
            <div className="btn-row-tight">
              <select
                aria-label="Rows per page"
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

      {selectedRow && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Variant Details Drawer"
        >
          <div className="modal-card wide">
            <div className="modal-header">
              <h3>
                Variant Details: {selectedRow.variant_id} ({selectedRow.family_id})
              </h3>
              <button type="button" className="btn-xs" onClick={() => setSelectedRow(null)}>
                Close
              </button>
            </div>
            <div className="detail-grid">
              <div>
                <strong>Gene:</strong> {selectedRow.gene_symbol ?? '—'}{' '}
                {selectedRow.raw_gene_symbol && selectedRow.raw_gene_symbol !== selectedRow.gene_symbol
                  ? `(raw: ${selectedRow.raw_gene_symbol})`
                  : ''}
              </div>
              <div>
                <strong>Provenance:</strong> {selectedRow.link_source} (closest:{' '}
                {String(selectedRow.is_closest_gene)}, controlled:{' '}
                {String(selectedRow.is_controlled_gene)})
              </div>
              <div>
                <strong>Regulatory Regions:</strong> {selectedRow.regulatory_region_ids ?? '—'}
              </div>
              <div>
                <strong>Comp-Het Partners:</strong> {selectedRow.comp_het_partner_ids ?? '—'}
              </div>
              <div>
                <strong>ClinVar:</strong> {selectedRow.clinvar_sig ?? '—'}
              </div>
              <div>
                <strong>Transcript:</strong> {selectedRow.transcript_id ?? '—'}
              </div>
            </div>

            <h4>Sample Genotypes</h4>
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Sample</th>
                  <th>GT</th>
                  <th>GQ</th>
                  <th>DP</th>
                  <th>AB</th>
                  <th>AD / PR / SR</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(selectedRow.genotypesBySample).map(([iid, g]) => (
                  <tr key={iid}>
                    <td><strong>{iid}</strong></td>
                    <td className="mono-small">{g.gt}</td>
                    <td>{g.gq ?? '—'}</td>
                    <td>{g.dp ?? '—'}</td>
                    <td>{g.ab !== undefined ? g.ab.toFixed(3) : '—'}</td>
                    <td className="mono-small">
                      {g.ad ? `AD=${g.ad.join(',')}` : ''}{' '}
                      {g.pr ? `PR=${g.pr.join(',')}` : ''}{' '}
                      {g.sr ? `SR=${g.sr.join(',')}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h4>Extracted INFO Fields</h4>
            <pre className="json-pre">{JSON.stringify(selectedRow.infoMap, null, 2)}</pre>

            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  triggerTextDownload(
                    buildIgvSessionXml(selectedRow),
                    `${selectedRow.family_id}_${selectedRow.chrom}_${selectedRow.pos}_igv.xml`,
                    'application/xml'
                  )
                }
              >
                Download IGV Session XML
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  onSaveVariant(selectedRow, formatGenotypesSummary(selectedRow));
                  setSelectedRow(null);
                }}
              >
                Bookmark Variant
              </button>
            </div>
          </div>
        </div>
      )}

      {bookmarkTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Save Variant Note"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3>Save Variant: {bookmarkTarget.variant_id}</h3>
              <button type="button" className="btn-xs" onClick={() => setBookmarkTarget(null)}>
                Close
              </button>
            </div>
            <label htmlFor="bookmark-note-input">Analyst Note</label>
            <textarea
              id="bookmark-note-input"
              rows={3}
              value={bookmarkNote}
              onChange={(e) => setBookmarkNote(e.target.value)}
              placeholder="Optional curation note..."
            />
            <div className="modal-footer">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  onSaveVariant(bookmarkTarget, bookmarkNote.replace(/,/g, ';'));
                  setBookmarkTarget(null);
                }}
              >
                Confirm Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
