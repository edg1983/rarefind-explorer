import React, { useEffect, useMemo, useState } from 'react';
import {
  CandidateClassification,
  CombinationCondition,
  CompHetPair,
  ImpactLevel,
  InheritanceModel,
  ProvenanceMode,
  SavedVariantEntry,
  SourceType,
  VariantRow,
} from '../types/variant';
import { buildCompHetCandidateKey } from '../lib/candidates';
import { extractCompHetPairs, findGeneCombinations } from '../lib/combinations';
import { formatGenotypesSummary } from '../lib/genotypes';
import { serializeCompHetPairs, triggerTextDownload } from '../lib/export';

interface CombinationExplorerProps {
  allCandidateRows: VariantRow[];
  filteredCandidateRows: VariantRow[];
  activeFamilyId: string;
  savedVariants?: SavedVariantEntry[];
  onSaveCompHetPair?: (
    pair: CompHetPair,
    classification: CandidateClassification,
    note: string
  ) => void;
}

export const CombinationExplorer: React.FC<CombinationExplorerProps> = ({
  allCandidateRows,
  filteredCandidateRows,
  activeFamilyId,
  savedVariants = [],
  onSaveCompHetPair,
}) => {
  const [enforceGeneralFilterOnPairs, setEnforceGeneralFilterOnPairs] = useState(true);
  const [comphetImpactReq, setComphetImpactReq] = useState<'any' | ImpactLevel>('any');
  const [minDistinctGeneVars, setMinDistinctGeneVars] = useState(2);
  const [pairsPage, setPairsPage] = useState(0);
  const [pairsPageSize, setPairsPageSize] = useState(25);
  const [combosPage, setCombosPage] = useState(0);
  const [combosPageSize, setCombosPageSize] = useState(25);
  const [markPairTarget, setMarkPairTarget] = useState<CompHetPair | null>(null);
  const [markPairClassification, setMarkPairClassification] =
    useState<CandidateClassification>('candidate');
  const [markPairNote, setMarkPairNote] = useState('');

  const savedCompHetByKey = useMemo(() => {
    const map = new Map<string, SavedVariantEntry>();
    for (const s of savedVariants) {
      if (s.entryType === 'comphet') map.set(s.key, s);
    }
    return map;
  }, [savedVariants]);

  const [conditions, setConditions] = useState<CombinationCondition[]>([
    {
      id: 'cond_1',
      label: 'Variant A (e.g. Coding / Small)',
      sourceType: 'any',
      provenance: 'coding',
      inheritanceModel: 'any',
      impact: 'any',
    },
    {
      id: 'cond_2',
      label: 'Variant B (e.g. Regulatory)',
      sourceType: 'any',
      provenance: 'regulatory_any',
      inheritanceModel: 'any',
      impact: 'any',
    },
  ]);

  const pairInputRows = useMemo(() => {
    if (enforceGeneralFilterOnPairs) return filteredCandidateRows;
    return activeFamilyId === 'ALL'
      ? allCandidateRows
      : allCandidateRows.filter((r) => r.family_id === activeFamilyId);
  }, [enforceGeneralFilterOnPairs, filteredCandidateRows, allCandidateRows, activeFamilyId]);

  const comphetCriteriaKeys = useMemo(() => {
    if (comphetImpactReq === 'any') return undefined;
    return new Set(pairInputRows.filter((r) => r.impact === comphetImpactReq).map((r) => r.rowKey));
  }, [pairInputRows, comphetImpactReq]);

  const compHetResult = useMemo(
    () => extractCompHetPairs(pairInputRows, undefined, comphetCriteriaKeys),
    [pairInputRows, comphetCriteriaKeys]
  );

  const displayedPairs = useMemo(() => {
    if (!enforceGeneralFilterOnPairs) return compHetResult.pairs;
    return compHetResult.pairs.filter((p) => p.passesComphetRule);
  }, [compHetResult.pairs, enforceGeneralFilterOnPairs]);

  const comboMatches = useMemo(
    () => findGeneCombinations(filteredCandidateRows, conditions, minDistinctGeneVars),
    [filteredCandidateRows, conditions, minDistinctGeneVars]
  );

  useEffect(() => {
    setPairsPage(0);
  }, [enforceGeneralFilterOnPairs, comphetImpactReq, activeFamilyId, filteredCandidateRows, allCandidateRows]);

  useEffect(() => {
    setCombosPage(0);
  }, [filteredCandidateRows, conditions, minDistinctGeneVars, activeFamilyId]);

  const totalPairPages = Math.max(1, Math.ceil(displayedPairs.length / pairsPageSize));
  const safePairsPage = Math.min(pairsPage, totalPairPages - 1);
  const pagedPairs = useMemo(
    () =>
      displayedPairs.slice(safePairsPage * pairsPageSize, (safePairsPage + 1) * pairsPageSize),
    [displayedPairs, safePairsPage, pairsPageSize]
  );

  const totalComboPages = Math.max(1, Math.ceil(comboMatches.length / combosPageSize));
  const safeCombosPage = Math.min(combosPage, totalComboPages - 1);
  const pagedCombos = useMemo(
    () =>
      comboMatches.slice(safeCombosPage * combosPageSize, (safeCombosPage + 1) * combosPageSize),
    [comboMatches, safeCombosPage, combosPageSize]
  );

  const updateCond = (id: string, patch: Partial<CombinationCondition>) => {
    setConditions((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  return (
    <div className="tab-view" role="region" aria-label="Combinations and Compound-Het Explorer">
      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>Compound Heterozygote Pairs ({displayedPairs.length})</h2>
            <p className="muted-text">
              Pairs where both partners pass general filters and at least one meets compound-het priority criteria (including Small+SV and Coding+Regulatory pairs).
            </p>
          </div>
          <div className="btn-row-tight">
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerTextDownload(
                  serializeCompHetPairs(displayedPairs, 'csv'),
                  'compound_het_pairs.csv',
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
                  serializeCompHetPairs(displayedPairs, 'tsv'),
                  'compound_het_pairs.tsv',
                  'text/tab-separated-values'
                )
              }
            >
              Export TSV
            </button>
          </div>
        </div>

        <div className="inline-controls">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={enforceGeneralFilterOnPairs}
              onChange={(e) => setEnforceGeneralFilterOnPairs(e.target.checked)}
            />
            Require both partners pass active Variant Explorer filters
          </label>
          <label className="inline-field">
            <span>At least 1 partner impact:</span>
            <select
              value={comphetImpactReq}
              onChange={(e) => setComphetImpactReq(e.target.value as 'any' | ImpactLevel)}
            >
              <option value="any">Any Impact</option>
              <option value="HIGH">HIGH</option>
              <option value="MODERATE">MODERATE</option>
            </select>
          </label>
        </div>

        {displayedPairs.length === 0 ? (
          <p className="empty-box">No qualifying compound heterozygote pairs found.</p>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table" data-testid="comphet-pairs-table">
                <thead>
                  <tr>
                    <th>Family</th>
                    <th>Gene</th>
                    <th>Pair Class</th>
                    <th>Partner 1</th>
                    <th>Partner 2</th>
                    <th>Trans Genotypes</th>
                    {onSaveCompHetPair && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {pagedPairs.map((pair) => {
                    const pairKey = buildCompHetCandidateKey(
                      pair.familyId,
                      pair.geneSymbol,
                      pair.variant1.variant_id,
                      pair.variant2.variant_id
                    );
                    const savedEntry = savedCompHetByKey.get(pairKey);
                    const savedCls = savedEntry?.classification;
                    return (
                      <tr
                        key={pair.id}
                        className={
                          savedCls === 'causative'
                            ? 'row-causative'
                            : savedCls === 'candidate'
                            ? 'row-saved-current'
                            : ''
                        }
                      >
                        <td>{pair.familyId}</td>
                        <td><strong>{pair.geneSymbol}</strong></td>
                        <td>
                          <span className="badge badge-model">{pair.pairType}</span>
                          {pair.involvesClosest && <span className="badge badge-closest">Closest</span>}
                          {pair.involvesControlled && (
                            <span className="badge badge-controlled">Controlled</span>
                          )}
                        </td>
                        <td>
                          <div className="mono-small">{pair.variant1.variant_id}</div>
                          <div className="muted-small">
                            {pair.variant1.link_source} · {pair.variant1.impact ?? '—'} ·{' '}
                            {pair.variant1.consequence ?? '—'}
                          </div>
                        </td>
                        <td>
                          <div className="mono-small">{pair.variant2.variant_id}</div>
                          <div className="muted-small">
                            {pair.variant2.link_source} · {pair.variant2.impact ?? '—'} ·{' '}
                            {pair.variant2.consequence ?? '—'}
                          </div>
                        </td>
                        <td className="mono-small">
                          <div>P1: {formatGenotypesSummary(pair.variant1)}</div>
                          <div>P2: {formatGenotypesSummary(pair.variant2)}</div>
                        </td>
                        {onSaveCompHetPair && (
                          <td>
                            <div className="btn-row-tight">
                              {savedCls && (
                                <span
                                  className={`badge ${
                                    savedCls === 'causative'
                                      ? 'badge-causative'
                                      : 'badge-candidate'
                                  }`}
                                >
                                  {savedCls === 'causative' ? 'Causative' : 'Candidate'}
                                </span>
                              )}
                              <button
                                type="button"
                                className="btn-xs"
                                data-testid={`mark-comphet-btn-${pair.geneSymbol}`}
                                onClick={() => {
                                  setMarkPairTarget(pair);
                                  setMarkPairClassification(savedCls ?? 'candidate');
                                  setMarkPairNote(savedEntry?.note ?? '');
                                }}
                              >
                                {savedEntry ? 'Edit Mark' : 'Mark Pair'}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar" data-testid="comphet-pagination">
              <div>
                Page {safePairsPage + 1} of {totalPairPages} ({displayedPairs.length} total pairs)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="Compound-het pairs rows per page"
                  data-testid="comphet-page-size"
                  value={pairsPageSize}
                  onChange={(e) => {
                    setPairsPageSize(Number(e.target.value));
                    setPairsPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  data-testid="comphet-prev-btn"
                  disabled={safePairsPage === 0}
                  onClick={() => setPairsPage(safePairsPage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  data-testid="comphet-next-btn"
                  disabled={safePairsPage >= totalPairPages - 1}
                  onClick={() => setPairsPage(safePairsPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>Gene-Level Multi-Condition Combination Builder ({comboMatches.length} genes)</h2>
            <p className="muted-text">
              Find genes carrying combinations across inheritance models, variant types (Small + SV), and link provenance (Coding + Closest/Controlled Regulatory).
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              setConditions((prev) => [
                ...prev,
                {
                  id: `cond_${Date.now()}`,
                  label: `Condition ${prev.length + 1}`,
                  sourceType: 'any',
                  provenance: 'all',
                  inheritanceModel: 'any',
                  impact: 'any',
                },
              ])
            }
          >
            + Add Condition
          </button>
        </div>

        <div className="inline-controls">
          <label className="inline-field">
            <span>Min distinct variants in gene:</span>
            <input
              type="number"
              min={1}
              value={minDistinctGeneVars}
              onChange={(e) => setMinDistinctGeneVars(Math.max(1, Number(e.target.value) || 1))}
            />
          </label>
        </div>

        <div className="condition-list">
          {conditions.map((cond, idx) => (
            <div key={cond.id} className="condition-row">
              <strong>#{idx + 1}</strong>
              <select
                aria-label={`Condition ${idx + 1} source type`}
                value={cond.sourceType}
                onChange={(e) =>
                  updateCond(cond.id, { sourceType: e.target.value as 'any' | SourceType })
                }
              >
                <option value="any">Any Source (Small/SV)</option>
                <option value="small">Small Variant</option>
                <option value="sv">Structural Variant (SV)</option>
              </select>
              <select
                aria-label={`Condition ${idx + 1} provenance`}
                value={cond.provenance}
                onChange={(e) =>
                  updateCond(cond.id, { provenance: e.target.value as ProvenanceMode })
                }
              >
                <option value="all">Any Provenance</option>
                <option value="coding">Coding (CDS &amp; Splice)</option>
                <option value="exonic">Exonic (Coding + UTR)</option>
                <option value="genic">Genic (Exonic + Intronic)</option>
                <option value="regulatory_any">Any Regulatory</option>
                <option value="regulatory_closest">Closest Gene Regulatory</option>
                <option value="regulatory_controlled">Controlled Gene Regulatory</option>
              </select>
              <select
                aria-label={`Condition ${idx + 1} inheritance model`}
                value={cond.inheritanceModel}
                onChange={(e) =>
                  updateCond(cond.id, {
                    inheritanceModel: e.target.value as 'any' | InheritanceModel,
                  })
                }
              >
                <option value="any">Any Inheritance</option>
                <option value="dominant">Dominant</option>
                <option value="recessive">Recessive</option>
                <option value="denovo">De novo</option>
                <option value="compound_het">Compound Het</option>
              </select>
              <select
                aria-label={`Condition ${idx + 1} impact`}
                value={cond.impact}
                onChange={(e) =>
                  updateCond(cond.id, { impact: e.target.value as 'any' | ImpactLevel })
                }
              >
                <option value="any">Any Impact</option>
                <option value="HIGH">HIGH</option>
                <option value="MODERATE">MODERATE</option>
                <option value="LOW">LOW</option>
                <option value="MODIFIER">MODIFIER</option>
              </select>
              {conditions.length > 1 && (
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => setConditions((prev) => prev.filter((x) => x.id !== cond.id))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>

        {comboMatches.length === 0 ? (
          <p className="empty-box">No genes match all selected combination conditions.</p>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table compact" data-testid="gene-combinations-table">
                <thead>
                  <tr>
                    <th>Family</th>
                    <th>Gene</th>
                    <th>Distinct Variants</th>
                    <th>Source Types</th>
                    <th>Models</th>
                    <th>Provenance Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedCombos.map((m) => (
                    <tr key={`${m.familyId}::${m.geneSymbol}`}>
                      <td>{m.familyId}</td>
                      <td><strong>{m.geneSymbol}</strong></td>
                      <td>{m.distinctVariants}</td>
                      <td>{m.sourceTypes.join(', ')}</td>
                      <td>{m.models.join(', ')}</td>
                      <td>
                        {m.hasCoding && <span className="badge badge-coding">Coding</span>}{' '}
                        {m.hasExonic && <span className="badge badge-exonic">Exonic</span>}{' '}
                        {m.hasGenic && <span className="badge badge-genic">Genic</span>}{' '}
                        {m.hasClosestReg && <span className="badge badge-closest">Closest</span>}{' '}
                        {m.hasControlledReg && (
                          <span className="badge badge-controlled">Controlled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar" data-testid="combos-pagination">
              <div>
                Page {safeCombosPage + 1} of {totalComboPages} ({comboMatches.length} total genes)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="Gene combinations rows per page"
                  data-testid="combos-page-size"
                  value={combosPageSize}
                  onChange={(e) => {
                    setCombosPageSize(Number(e.target.value));
                    setCombosPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  data-testid="combos-prev-btn"
                  disabled={safeCombosPage === 0}
                  onClick={() => setCombosPage(safeCombosPage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  data-testid="combos-next-btn"
                  disabled={safeCombosPage >= totalComboPages - 1}
                  onClick={() => setCombosPage(safeCombosPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {markPairTarget && onSaveCompHetPair && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mark Compound-Het Pair"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3>
                Mark Comp-Het Pair: {markPairTarget.geneSymbol} ({markPairTarget.familyId})
              </h3>
              <button type="button" className="btn-xs" onClick={() => setMarkPairTarget(null)}>
                Close
              </button>
            </div>
            <p className="muted-small">
              P1: <code>{markPairTarget.variant1.variant_id}</code> + P2:{' '}
              <code>{markPairTarget.variant2.variant_id}</code> ({markPairTarget.pairType})
            </p>
            <div className="filter-group">
              <span className="group-label">
                Classification for Family {markPairTarget.familyId}
              </span>
              <div className="radio-row">
                <label>
                  <input
                    type="radio"
                    name="comphetClassification"
                    data-testid="comphet-radio-candidate"
                    checked={markPairClassification === 'candidate'}
                    onChange={() => setMarkPairClassification('candidate')}
                  />
                  Candidate
                </label>
                <label>
                  <input
                    type="radio"
                    name="comphetClassification"
                    data-testid="comphet-radio-causative"
                    checked={markPairClassification === 'causative'}
                    onChange={() => setMarkPairClassification('causative')}
                  />
                  Causative
                </label>
              </div>
            </div>
            <label htmlFor="comphet-note-input">Analyst Note</label>
            <textarea
              id="comphet-note-input"
              data-testid="comphet-note-input"
              rows={3}
              value={markPairNote}
              onChange={(e) => setMarkPairNote(e.target.value)}
              placeholder="Optional curation note for this compound-het combination..."
            />
            <div className="modal-footer">
              <button
                type="button"
                className="btn-primary"
                data-testid="confirm-comphet-mark-btn"
                onClick={() => {
                  onSaveCompHetPair(
                    markPairTarget,
                    markPairClassification,
                    markPairNote.replace(/[\t\r\n]+/g, ' ').trim()
                  );
                  setMarkPairTarget(null);
                }}
              >
                Save as {markPairClassification === 'causative' ? 'Causative' : 'Candidate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
