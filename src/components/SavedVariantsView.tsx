import React, { useState } from 'react';
import { SavedVariantEntry } from '../types/variant';
import { serializeSavedVariants, triggerTextDownload } from '../lib/export';

interface SavedVariantsViewProps {
  savedVariants: SavedVariantEntry[];
  activeFamilyId: string;
  onUpdateNote: (key: string, note: string) => void;
  onRemoveEntry: (key: string) => void;
  onClearAll: () => void;
  onImportEntries: (entries: SavedVariantEntry[]) => void;
}

export const SavedVariantsView: React.FC<SavedVariantsViewProps> = ({
  savedVariants,
  activeFamilyId,
  onUpdateNote,
  onRemoveEntry,
  onClearAll,
  onImportEntries,
}) => {
  const [importError, setImportError] = useState<string | null>(null);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
      onImportEntries(parsed as SavedVariantEntry[]);
      setImportError(null);
    } catch {
      setImportError('Failed to import saved variants JSON.');
    }
    e.target.value = '';
  };

  return (
    <div className="tab-view" role="region" aria-label="Saved Variants">
      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>Saved / Bookmarked Variants ({savedVariants.length})</h2>
            <p className="muted-text">
              Persisted in browser localStorage. Variants saved in the active family are highlighted red in Variant Explorer; variants saved in another family are highlighted amber.
            </p>
          </div>
          <div className="btn-row-tight">
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerTextDownload(
                  serializeSavedVariants(savedVariants, 'csv'),
                  'saved_variants.csv',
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
                  serializeSavedVariants(savedVariants, 'tsv'),
                  'saved_variants.tsv',
                  'text/tab-separated-values'
                )
              }
            >
              Export TSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerTextDownload(
                  JSON.stringify(savedVariants, null, 2),
                  'saved_variants.json',
                  'application/json'
                )
              }
            >
              Export JSON
            </button>
            <label className="btn-secondary file-btn">
              Import JSON
              <input type="file" accept=".json" onChange={(e) => void handleImportJson(e)} />
            </label>
            {savedVariants.length > 0 && (
              <button type="button" className="btn-ghost" onClick={onClearAll}>
                Clear All
              </button>
            )}
          </div>
        </div>

        {importError && <p className="status-banner error">{importError}</p>}

        {savedVariants.length === 0 ? (
          <p className="empty-box">No bookmarked variants yet. Click "Save" on any row in Variant Explorer.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" data-testid="saved-variants-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Variant</th>
                  <th>Gene</th>
                  <th>Provenance</th>
                  <th>Models</th>
                  <th>Genotypes</th>
                  <th>Note (Editable)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {savedVariants.map((entry) => (
                  <tr
                    key={entry.key}
                    className={
                      activeFamilyId !== 'ALL' && entry.familyId === activeFamilyId
                        ? 'row-saved-current'
                        : ''
                    }
                  >
                    <td>{entry.familyId}</td>
                    <td className="mono-small">{entry.variantId}</td>
                    <td><strong>{entry.geneSymbol || '—'}</strong></td>
                    <td>{entry.linkSource}</td>
                    <td>{entry.inheritanceModels}</td>
                    <td className="mono-small">{entry.genotypesSummary}</td>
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
