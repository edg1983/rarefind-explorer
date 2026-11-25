import React, { useEffect, useMemo, useState } from 'react';
import {
  BedInterval,
  FilterState,
  GadoTableData,
  InfoColumnMeta,
  LoadedParquetFile,
  PedSample,
  RohParams,
  RohRegion,
  SavedVariantEntry,
  VariantRow,
} from './types/variant';
import {
  buildRohIntervalMap,
  computeFilterFunnel,
  createDefaultFilterState,
  filterVariants,
  loadLastFiltersFromStorage,
  saveLastFiltersToStorage,
} from './lib/filters';
import { formatGenotypesSummary } from './lib/genotypes';
import {
  computeAffectedSharedRohIntervals,
  DEFAULT_ROH_PARAMS,
  detectClientRohRegions,
} from './lib/roh';
import { FileLoader } from './components/FileLoader';
import { SummaryDashboard } from './components/SummaryDashboard';
import { FilterSidebar } from './components/FilterSidebar';
import { VariantTable } from './components/VariantTable';
import { CombinationExplorer } from './components/CombinationExplorer';
import { RohView } from './components/RohView';
import { FilterExplorerView } from './components/FilterExplorerView';
import { PedigreeView } from './components/PedigreeView';
import { GeneGadoView } from './components/GeneGadoView';
import { ClinvarView } from './components/ClinvarView';
import { SavedVariantsView } from './components/SavedVariantsView';

type TabId =
  | 'overview'
  | 'variants'
  | 'combinations'
  | 'roh'
  | 'funnel'
  | 'pedigree'
  | 'genes'
  | 'clinvar'
  | 'saved';

const SAVED_VARIANTS_STORAGE_KEY = 'variant_explorer_saved_variants_v1';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview & Charts' },
  { id: 'variants', label: 'Variant Explorer' },
  { id: 'combinations', label: 'Combinations & Comp-Het' },
  { id: 'roh', label: 'ROH & Regions' },
  { id: 'funnel', label: 'Filter Explorer' },
  { id: 'pedigree', label: 'Pedigree & Samples' },
  { id: 'genes', label: 'Genes & GADO' },
  { id: 'clinvar', label: 'ClinVar P/LP' },
  { id: 'saved', label: 'Saved Variants' },
];

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loadedFiles, setLoadedFiles] = useState<LoadedParquetFile[]>([]);
  const [filter, setFilter] = useState<FilterState>(createDefaultFilterState);
  const [rohParams, setRohParams] = useState<RohParams>(DEFAULT_ROH_PARAMS);
  const [uploadedRohBed, setUploadedRohBed] = useState<BedInterval[]>([]);
  const [customBedIntervals, setCustomBedIntervals] = useState<BedInterval[]>([]);
  const [gadoData, setGadoData] = useState<GadoTableData | null>(null);
  const [customGenes, setCustomGenes] = useState<Set<string>>(() => new Set());
  const [selectedGene, setSelectedGene] = useState<string | null>(null);

  const [savedVariants, setSavedVariants] = useState<SavedVariantEntry[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_VARIANTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedVariantEntry[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_VARIANTS_STORAGE_KEY, JSON.stringify(savedVariants));
    } catch {
      // ignore storage errors
    }
  }, [savedVariants]);

  const updateFilter = (next: FilterState) => {
    setFilter(next);
    saveLastFiltersToStorage(next);
  };

  const handleFilesLoaded = (newFiles: LoadedParquetFile[]) => {
    setLoadedFiles((prev) => {
      const map = new Map<string, LoadedParquetFile>();
      for (const f of prev) map.set(f.id, f);
      for (const f of newFiles) map.set(f.id, f);
      return [...map.values()];
    });
  };

  const familyIds = useMemo(() => {
    const set = new Set<string>();
    loadedFiles.forEach((f) => set.add(f.metadata.family_id));
    return [...set].sort();
  }, [loadedFiles]);

  const candidateFiles = useMemo(
    () => loadedFiles.filter((f) => f.metadata.table_type === 'candidates'),
    [loadedFiles]
  );

  const clinvarFiles = useMemo(
    () => loadedFiles.filter((f) => f.metadata.table_type === 'clinvar'),
    [loadedFiles]
  );

  const allCandidateRows = useMemo(
    () => candidateFiles.flatMap((f) => f.rows),
    [candidateFiles]
  );

  const allClinvarRows = useMemo(
    () => clinvarFiles.flatMap((f) => f.rows),
    [clinvarFiles]
  );

  const pedigreeByFamily = useMemo(() => {
    const map = new Map<string, PedSample[]>();
    for (const f of loadedFiles) {
      if (!map.has(f.metadata.family_id) || (map.get(f.metadata.family_id)?.length ?? 0) === 0) {
        map.set(f.metadata.family_id, f.metadata.pedigree);
      }
    }
    return map;
  }, [loadedFiles]);

  const activePedigree = useMemo(() => {
    if (filter.familyId !== 'ALL') {
      return pedigreeByFamily.get(filter.familyId) ?? [];
    }
    return [...pedigreeByFamily.values()].flat();
  }, [pedigreeByFamily, filter.familyId]);

  const activeSamples = useMemo(() => {
    const relevant = loadedFiles.filter(
      (f) => filter.familyId === 'ALL' || f.metadata.family_id === filter.familyId
    );
    const set = new Set<string>();
    relevant.forEach((f) => f.metadata.samples.forEach((s) => set.add(s)));
    return [...set];
  }, [loadedFiles, filter.familyId]);

  const allInfoColumns: InfoColumnMeta[] = useMemo(() => {
    const map = new Map<string, InfoColumnMeta>();
    for (const lf of candidateFiles) {
      for (const col of lf.infoColumns) {
        const existing = map.get(col.name);
        if (!existing) {
          map.set(col.name, { ...col });
        } else if (col.kind === 'number') {
          existing.kind = 'number';
          if (col.min !== undefined) {
            existing.min = existing.min === undefined ? col.min : Math.min(existing.min, col.min);
          }
          if (col.max !== undefined) {
            existing.max = existing.max === undefined ? col.max : Math.max(existing.max, col.max);
          }
        }
      }
    }
    return [...map.values()];
  }, [candidateFiles]);

  const svTypes = useMemo(() => {
    const set = new Set<string>();
    allCandidateRows.forEach((r) => {
      if (r.sv_type) set.add(r.sv_type);
    });
    return [...set].sort();
  }, [allCandidateRows]);

  const scopedCandidateRows = useMemo(
    () =>
      filter.familyId === 'ALL'
        ? allCandidateRows
        : allCandidateRows.filter((r) => r.family_id === filter.familyId),
    [allCandidateRows, filter.familyId]
  );

  const allComputedRohRegions = useMemo(() => {
    const regions: RohRegion[] = [];
    for (const fid of familyIds) {
      const famRows = allCandidateRows.filter((r) => r.family_id === fid);
      const famPed = pedigreeByFamily.get(fid) ?? [];
      const famSamples =
        loadedFiles.find((f) => f.metadata.family_id === fid)?.metadata.samples ?? [];
      const detected = detectClientRohRegions(famRows, famPed, famSamples, rohParams);
      for (const reg of detected) {
        regions.push(reg);
      }
    }
    return regions;
  }, [familyIds, allCandidateRows, pedigreeByFamily, loadedFiles, rohParams]);

  const computedRohRegions = useMemo(
    () =>
      filter.familyId === 'ALL'
        ? allComputedRohRegions
        : allComputedRohRegions.filter((r) => r.familyId === filter.familyId),
    [allComputedRohRegions, filter.familyId]
  );

  const affectedSharedBed = useMemo(
    () => computeAffectedSharedRohIntervals(uploadedRohBed, activePedigree),
    [uploadedRohBed, activePedigree]
  );

  const rohIntervalsByFamily = useMemo(
    () =>
      buildRohIntervalMap(
        computedRohRegions,
        uploadedRohBed,
        affectedSharedBed,
        filter.rohSample
      ),
    [computedRohRegions, uploadedRohBed, affectedSharedBed, filter.rohSample]
  );

  const filterCtx = useMemo(
    () => ({
      pedigreeByFamily,
      customGenes,
      gadoData,
      rohIntervalsByFamily,
      customBedIntervals,
    }),
    [pedigreeByFamily, customGenes, gadoData, rohIntervalsByFamily, customBedIntervals]
  );

  const filteredCandidateRows = useMemo(
    () => filterVariants(allCandidateRows, filter, filterCtx),
    [allCandidateRows, filter, filterCtx]
  );

  const funnelStages = useMemo(
    () =>
      activeTab === 'funnel'
        ? computeFilterFunnel(scopedCandidateRows, filter, filterCtx)
        : [],
    [activeTab, scopedCandidateRows, filter, filterCtx]
  );

  const handleSaveVariant = (row: VariantRow, note: string) => {
    const key = `${row.family_id}::${row.variant_id}::${row.gene_symbol ?? ''}`;
    const entry: SavedVariantEntry = {
      key,
      familyId: row.family_id,
      variantId: row.variant_id,
      geneSymbol: row.gene_symbol ?? '',
      chrom: row.chrom,
      pos: row.pos,
      end: row.end,
      ref: row.ref_allele,
      alt: row.alt_allele,
      sourceType: row.source_type,
      linkSource: row.link_source,
      inheritanceModels: row.inheritance_models,
      clinvarSig: row.clinvar_sig,
      genotypesSummary: formatGenotypesSummary(row),
      note,
      savedAt: new Date().toISOString(),
    };
    setSavedVariants((prev) => {
      const idx = prev.findIndex((x) => x.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
  };

  const hasSubtleCrypto = Boolean(globalThis.crypto?.subtle);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-brand">
          <h1>Variant Explorer</h1>
          <span className="subtitle">
            Client-Side Rare-Disease Genomics · Parquet + CVARENC1 + Regulatory Provenance + GADO
          </span>
        </div>
        <div className="header-status">
          <label className="inline-field">
            <span>Active Family:</span>
            <select
              data-testid="active-family-select"
              value={filter.familyId}
              onChange={(e) => updateFilter({ ...filter, familyId: e.target.value })}
            >
              <option value="ALL">All Families ({familyIds.length})</option>
              {familyIds.map((fid) => (
                <option key={fid} value={fid}>
                  {fid}
                </option>
              ))}
            </select>
          </label>
          <span className="status-pill" data-testid="session-counts">
            {familyIds.length} fam · {filteredCandidateRows.length}/{allCandidateRows.length} cand ·{' '}
            {allClinvarRows.length} ClinVar
          </span>
        </div>
      </header>

      {!hasSubtleCrypto && (
        <div className="status-banner warn" role="alert">
          Warning: <code>window.crypto.subtle</code> is unavailable in this browser context.
          Decryption of <code>.parquet.enc</code> files requires a Secure Context (
          <code>https://</code>, <code>http://127.0.0.1</code>, or <code>http://localhost</code>).
        </div>
      )}

      <main className="app-main">
        <FileLoader
          loadedFiles={loadedFiles}
          onFilesLoaded={handleFilesLoaded}
          onRemoveFile={(id) => setLoadedFiles((prev) => prev.filter((f) => f.id !== id))}
          onClearAll={() => {
            setLoadedFiles([]);
            setSelectedGene(null);
          }}
        />

        <nav className="tab-bar" role="tablist" aria-label="Explorer Views">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              data-testid={`tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'tab-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              {tab.id === 'clinvar' && allClinvarRows.length > 0 && (
                <span className="tab-count">{allClinvarRows.length}</span>
              )}
              {tab.id === 'saved' && savedVariants.length > 0 && (
                <span className="tab-count">{savedVariants.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="tab-content" role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
          {activeTab === 'overview' && (
            <SummaryDashboard
              loadedFiles={loadedFiles}
              activeFamilyId={filter.familyId}
              candidateRows={allCandidateRows}
              filteredCandidateRows={filteredCandidateRows}
              clinvarRows={allClinvarRows}
              pedigree={activePedigree}
              rohRegions={computedRohRegions}
              gadoData={gadoData}
            />
          )}

          {activeTab === 'variants' && (
            <div className="explorer-split">
              <FilterSidebar
                filter={filter}
                onChange={updateFilter}
                familyIds={familyIds}
                svTypes={svTypes}
                infoColumns={allInfoColumns}
                pedigree={activePedigree}
                customGeneCount={customGenes.size}
                hasGado={Boolean(gadoData)}
                onRestoreLastFilters={() => {
                  const last = loadLastFiltersFromStorage();
                  if (last) setFilter(last);
                }}
              />
              <VariantTable
                rows={filteredCandidateRows}
                infoColumns={allInfoColumns}
                gadoData={gadoData}
                savedVariants={savedVariants}
                onSaveVariant={handleSaveVariant}
                onSelectGene={(gene) => {
                  setSelectedGene(gene);
                  setActiveTab('genes');
                }}
              />
            </div>
          )}

          {activeTab === 'combinations' && (
            <CombinationExplorer
              allCandidateRows={allCandidateRows}
              filteredCandidateRows={filteredCandidateRows}
              activeFamilyId={filter.familyId}
            />
          )}

          {activeTab === 'roh' && (
            <RohView
              rohParams={rohParams}
              onChangeRohParams={setRohParams}
              computedRohRegions={computedRohRegions}
              uploadedRohBed={uploadedRohBed}
              affectedSharedBed={affectedSharedBed}
              onUploadRohBed={(ivs) => setUploadedRohBed(ivs)}
              customBedIntervals={customBedIntervals}
              onUploadCustomBed={(ivs) => setCustomBedIntervals(ivs)}
              filter={filter}
              onChangeFilter={updateFilter}
              pedigree={activePedigree}
            />
          )}

          {activeTab === 'funnel' && (
            <FilterExplorerView
              funnelStages={funnelStages}
              allRows={scopedCandidateRows}
              filteredRows={filteredCandidateRows}
              infoColumns={allInfoColumns}
              gadoData={gadoData}
            />
          )}

          {activeTab === 'pedigree' && (
            <PedigreeView
              pedigree={activePedigree}
              samples={activeSamples}
              filteredRows={filteredCandidateRows}
            />
          )}

          {activeTab === 'genes' && (
            <GeneGadoView
              knownFamilyIds={familyIds}
              activeFamilyId={filter.familyId}
              filteredRows={filteredCandidateRows}
              allRows={allCandidateRows}
              gadoData={gadoData}
              onSetGadoData={setGadoData}
              customGenes={customGenes}
              onChangeCustomGenes={setCustomGenes}
              filter={filter}
              onChangeFilter={updateFilter}
              selectedGene={selectedGene}
              onSelectGene={setSelectedGene}
            />
          )}

          {activeTab === 'clinvar' && (
            <ClinvarView clinvarRows={allClinvarRows} activeFamilyId={filter.familyId} />
          )}

          {activeTab === 'saved' && (
            <SavedVariantsView
              savedVariants={savedVariants}
              activeFamilyId={filter.familyId}
              onUpdateNote={(key, note) =>
                setSavedVariants((prev) =>
                  prev.map((e) => (e.key === key ? { ...e, note } : e))
                )
              }
              onRemoveEntry={(key) =>
                setSavedVariants((prev) => prev.filter((e) => e.key !== key))
              }
              onClearAll={() => setSavedVariants([])}
              onImportEntries={(entries) =>
                setSavedVariants((prev) => {
                  const map = new Map(prev.map((x) => [x.key, x]));
                  entries.forEach((e) => {
                    if (e.key) map.set(e.key, e);
                  });
                  return [...map.values()];
                })
              }
            />
          )}
        </div>
      </main>
    </div>
  );
};

export default App;
