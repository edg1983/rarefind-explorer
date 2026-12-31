import React, { useMemo, useState } from 'react';
import {
  CandidateClassification,
  CandidateEntryType,
  SavedVariantEntry,
} from '../types/variant';
import {
  parseCandidateEntriesJson,
  parseCandidateEntriesTsv,
  serializeCandidateEntries,
  serializeCandidateEntriesJson,
} from '../lib/candidates';
import { triggerTextDownload } from '../lib/export';

interface SavedVariantsViewProps {
  savedVariants: SavedVariantEntry[];
  activeFamilyId: string;
  hasUnsavedChanges?: boolean;
  onUpdateNote: (key: string, note: string) => void;
  onUpdateClassification?: (key: string, classification: CandidateClassification) => void;
  onRemoveEntry: (key: string) => void;
  onClearAll: () => void;
  onImportEntries: (entries: SavedVariantEntry[]) => void;
  onMarkExported?: () => void;
}

export const SavedVariantsView: React.FC<SavedVariantsViewProps> = ({
  savedVariants,
  activeFamilyId,
  hasUnsavedChanges = false,
  onUpdateNote,
  onUpdateClassification,
  onRemoveEntry,
  onClearAll,
  onImportEntries,
  onMarkExported,
}) => {
  const [importError, setImportError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [familyFilter, setFamilyFilter] = useState<string>('ALL');
  const [classificationFilter, setClassificationFilter] = useState<'all' | CandidateClassification>(
    'all'
  );
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | CandidateEntryType>('all');

  const savedFamilies = useMemo(() => {
    const set = new Set<string>();
    for (const e of savedVariants) {
      if (e.familyId) set.add(e.familyId);
    }
    return [...set].sort();
  }, [savedVariants]);

  const counts = useMemo(() => {
    let causative = 0;
    let candidate = 0;
    let comphet = 0;
    for (const e of savedVariants) {
      if ((e.classification ?? 'candidate') === 'causative') causative++;
      else candidate++;
      if ((e.entryType ?? 'variant') === 'comphet') comphet++;
    }
    return {
      total: savedVariants.length,
      causative,
      candidate,
      comphet,
      families: savedFamilies.length,
    };
  }, [savedVariants, savedFamilies]);

  const filteredEntries = useMemo(() => {
    return savedVariants.filter((e) => {
      if (familyFilter !== 'ALL' && e.familyId !== familyFilter) return false;
      const cls = e.classification ?? 'candidate';
      if (classificationFilter !== 'all' && cls !== classificationFilter) return false;
      const et = e.entryType ?? 'variant';
      if (entryTypeFilter !== 'all' && et !== entryTypeFilter) return false;
      return true;
    });
  }, [savedVariants, familyFilter, classificationFilter, entryTypeFilter]);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const entries = parseCandidateEntriesJson(await f.text());
      onImportEntries(entries);
      setImportError(null);
      setImportStatus(`Imported ${entries.length} candidate entry(ies) from ${f.name}.`);
    } catch (err) {
      setImportStatus(null);
      setImportError(`Failed to import candidates JSON: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  const handleImportTsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const entries = parseCandidateEntriesTsv(await f.text());
      onImportEntries(entries);
      setImportError(null);
      setImportStatus(`Imported ${entries.length} candidate entry(ies) from ${f.name}.`);
    } catch (err) {
      setImportStatus(null);
      setImportError(`Failed to import candidates TSV: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  const handleExport = (format: 'json' | 'tsv' | 'csv') => {
    if (format === 'json') {
      triggerTextDownload(
        serializeCandidateEntriesJson(savedVariants),
        'rarefind_explorer_candidates.json',
        'application/json'
      );
    } else if (format === 'tsv') {
      triggerTextDownload(
        serializeCandidateEntries(savedVariants, 'tsv'),
        'rarefind_explorer_candidates.tsv',
        'text/tab-separated-values'
      );
    } else {
      triggerTextDownload(
        serializeCandidateEntries(savedVariants, 'csv'),
        'rarefind_explorer_candidates.csv',
        'text/csv'
      );
    }
    onMarkExported?.();
  };

  return (
    <div className="tab-view" role="region" aria-label="Candidate and Causative Variants">
      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>Candidate &amp; Causative Variants ({counts.total})</h2>
            <p className="muted-text">
              Curated single variants and compound-heterozygote combinations saved across pedigrees.
              Export to JSON or TSV to archive or share across sessions.
            </p>
          </div>
          <div className="btn-row-tight">
            <button
              type="button"
              className="btn-primary"
              data-testid="export-candidates-json-btn"
              disabled={savedVariants.length === 0}
              onClick={() => handleExport('json')}
            >
              Export JSON
            </button>
            <button
              type="button"
              className="btn-secondary"
              data-testid="export-candidates-tsv-btn"
              disabled={savedVariants.length === 0}
              onClick={() => handleExport('tsv')}
            >
              Export TSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              data-testid="export-candidates-csv-btn"
              disabled={savedVariants.length === 0}
              onClick={() => handleExport('csv')}
            >
              Export CSV
            </button>
            <label className="btn-secondary file-btn">
              Import JSON
              <input
                type="file"
                accept=".json"
                data-testid="import-candidates-json-input"
                onChange={(e) => void handleImportJson(e)}
              />
            </label>
            <label className="btn-secondary file-btn">
              Import TSV
              <input
                type="file"
                accept=".tsv,.txt"
                data-testid="import-candidates-tsv-input"
                onChange={(e) => void handleImportTsv(e)}
              />
            </label>
            {savedVariants.length > 0 && (
              <button type="button" className="btn-ghost" onClick={onClearAll}>
                Clear All
              </button>
            )}
          </div>
        </div>

        <div className="inline-controls mt-sm mb-sm" data-testid="candidate-summary-bar">
          <span className="status-pill">Pedigrees: {counts.families}</span>
          <span className="badge badge-causative">Causative: {counts.causative}</span>
          <span className="badge badge-candidate">Candidate: {counts.candidate}</span>
          <span className="badge badge-comphet">Comp-Het Pairs: {counts.comphet}</span>

          <label className="inline-field">
            <span>Pedigree:</span>
            <select
              data-testid="candidates-family-filter"
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
            >
              <option value="ALL">All Pedigrees ({savedFamilies.length})</option>
              {savedFamilies.map((fid) => (
                <option key={fid} value={fid}>
                  {fid}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-field">
            <span>Status:</span>
            <select
              data-testid="candidates-status-filter"
              value={classificationFilter}
              onChange={(e) =>
                setClassificationFilter(e.target.value as 'all' | CandidateClassification)
              }
            >
              <option value="all">All Statuses</option>
              <option value="causative">Causative Only</option>
              <option value="candidate">Candidate Only</option>
            </select>
          </label>
          <label className="inline-field">
            <span>Type:</span>
            <select
              data-testid="candidates-type-filter"
              value={entryTypeFilter}
              onChange={(e) => setEntryTypeFilter(e.target.value as 'all' | CandidateEntryType)}
            >
              <option value="all">All Types</option>
              <option value="variant">Single Variant</option>
              <option value="comphet">Compound Het</option>
            </select>
          </label>
        </div>

        {hasUnsavedChanges && savedVariants.length > 0 && (
          <div className="status-banner warn" role="status" data-testid="unsaved-candidates-banner">
            You have unsaved candidate/causative changes. Click <strong>Export JSON</strong> or{' '}
            <strong>Export TSV</strong> to save them before closing the app.
          </div>
        )}

        {importStatus && <p className="status-banner ok">{importStatus}</p>}
        {importError && <p className="status-banner error">{importError}</p>}

        {filteredEntries.length === 0 ? (
          <p className="empty-box">
            {savedVariants.length === 0
              ? 'No candidate or causative variants marked yet. Click "Mark" on any variant in Variant Explorer or "Mark Pair" in Combinations & Comp-Het, or import a JSON/TSV file.'
              : 'No saved candidate entries match the selected pedigree/status/type filters.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" data-testid="saved-variants-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Status</th>
                  <th>Type</th>
                  <th>Gene</th>
                  <th>Variant / Pair</th>
                  <th>Provenance</th>
                  <th>Models</th>
                  <th>Genotypes</th>
                  <th>Note (Editable)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const cls = entry.classification ?? 'candidate';
                  const isCompHet = (entry.entryType ?? 'variant') === 'comphet';
                  const rowHighlight =
                    cls === 'causative'
                      ? 'row-causative'
                      : activeFamilyId !== 'ALL' && entry.familyId === activeFamilyId
                      ? 'row-saved-current'
                      : '';
                  return (
                    <tr key={entry.key} className={rowHighlight} data-testid="saved-candidate-row">
                      <td>
                        <strong>{entry.familyId}</strong>
                      </td>
                      <td>
                        {onUpdateClassification ? (
                          <select
                            aria-label={`Classification for ${entry.variantId}`}
                            data-testid={`saved-status-select-${entry.key}`}
                            className={
                              cls === 'causative'
                                ? 'status-select-causative'
                                : 'status-select-candidate'
                            }
                            value={cls}
                            onChange={(e) =>
                              onUpdateClassification(
                                entry.key,
                                e.target.value as CandidateClassification
                              )
                            }
                          >
                            <option value="candidate">Candidate</option>
                            <option value="causative">Causative</option>
                          </select>
                        ) : (
                          <span
                            className={`badge ${
                              cls === 'causative' ? 'badge-causative' : 'badge-candidate'
                            }`}
                          >
                            {cls === 'causative' ? 'Causative' : 'Candidate'}
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge ${isCompHet ? 'badge-comphet' : 'badge-small'}`}
                        >
                          {isCompHet ? 'Comp-Het' : entry.sourceType.toUpperCase()}
                        </span>
                        {isCompHet && entry.pairType && (
                          <div className="muted-small">{entry.pairType}</div>
                        )}
                      </td>
                      <td>
                        <strong>{entry.geneSymbol || '—'}</strong>
                      </td>
                      <td className="mono-small">
                        <div>{isCompHet ? `P1: ${entry.variantId}` : entry.variantId}</div>
                        {isCompHet && entry.partnerVariantId && (
                          <div>P2: {entry.partnerVariantId}</div>
                        )}
                      </td>
                      <td className="muted-small">
                        <div>{entry.linkSource}</div>
                        {isCompHet && entry.partnerLinkSource && (
                          <div>{entry.partnerLinkSource}</div>
                        )}
                      </td>
                      <td>{entry.inheritanceModels || '—'}</td>
                      <td className="mono-small">
                        <div>
                          {isCompHet ? `P1: ${entry.genotypesSummary}` : entry.genotypesSummary}
                        </div>
                        {isCompHet && entry.partnerGenotypesSummary && (
                          <div>P2: {entry.partnerGenotypesSummary}</div>
                        )}
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label={`Note for ${entry.variantId}`}
                          value={entry.note}
                          onChange={(e) => onUpdateNote(entry.key, e.target.value)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() => onRemoveEntry(entry.key)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
