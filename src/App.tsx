import React, { useEffect, useMemo, useState } from 'react';
import {
  AfFieldConfig,
  BedInterval,
  CandidateClassification,
  CompHetPair,
  ConsequenceGroupingConfig,
  CustomFilterPreset,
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
  createCompHetCandidateEntry,
  createVariantCandidateEntry,
  normalizeCandidateEntry,
} from './lib/candidates';
import {
  loadAfConfigFromStorage,
  loadCustomPresetsFromStorage,
  mergeFilterState,
  ParsedSessionConfig,
  parseSessionConfigJson,
  parseSessionConfigObject,
  saveAfConfigToStorage,
  saveCustomPresetsToStorage,
  serializeSessionConfigJson,
} from './lib/appConfig';
import { filterRelevantClinvarRows } from './lib/acmg';
import {
  applyConsequenceGroupingToRows,
  countReclassifiedRows,
  loadConsequenceGroupingFromStorage,
  saveConsequenceGroupingToStorage,
} from './lib/consequenceGrouping';
import { triggerTextDownload } from './lib/export';
import {
  buildRohIntervalMap,
  computeFilterFunnel,
  createDefaultFilterState,
  FILTER_PRESETS,
  filterVariants,
  loadLastFiltersFromStorage,
  saveLastFiltersToStorage,
} from './lib/filters';
import {
  computeAffectedSharedRohIntervals,
  DEFAULT_ROH_PARAMS,
  detectClientRohRegions,
} from './lib/roh';
import { FileLoader } from './components/FileLoader';
import { SummaryDashboard } from './components/SummaryDashboard';
import { FilterSidebar } from './components/FilterSidebar';
import { ConsequenceGroupingEditor } from './components/ConsequenceGroupingEditor';
import { VariantTable } from './components/VariantTable';
import { CombinationExplorer } from './components/CombinationExplorer';
import { RohView } from './components/RohView';
import { FilterExplorerView } from './components/FilterExplorerView';
import { GeneGadoView } from './components/GeneGadoView';
import { ClinvarView } from './components/ClinvarView';
import { SavedVariantsView } from './components/SavedVariantsView';
import { DocsView } from './components/DocsView';

type TabId =
  | 'overview'
  | 'variants'
  | 'combinations'
  | 'roh'
  | 'funnel'
  | 'genes'
  | 'clinvar'
  | 'saved'
  | 'docs';

const SAVED_VARIANTS_STORAGE_KEY = 'rarefind_explorer_saved_variants_v1';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview & Charts' },
  { id: 'variants', label: 'Variant Explorer' },
  { id: 'combinations', label: 'Combinations & Comp-Het' },
  { id: 'roh', label: 'ROH & Regions' },
  { id: 'funnel', label: 'Filter Explorer' },
  { id: 'genes', label: 'Genes & GADO' },
  { id: 'clinvar', label: 'ClinVar P/LP' },
  { id: 'saved', label: 'Candidate Variants' },
  { id: 'docs', label: 'Docs' },
];

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loadedFiles, setLoadedFiles] = useState<LoadedParquetFile[]>([]);
  const [filter, setFilter] = useState<FilterState>(createDefaultFilterState);
  const [afConfig, setAfConfig] = useState<AfFieldConfig>(() => loadAfConfigFromStorage());
  const [customPresets, setCustomPresets] = useState<CustomFilterPreset[]>(() =>
    loadCustomPresetsFromStorage()
  );
  const [consequenceGrouping, setConsequenceGrouping] = useState<ConsequenceGroupingConfig>(() =>
    loadConsequenceGroupingFromStorage()
  );
  const [showGroupingEditor, setShowGroupingEditor] = useState(false);
  const [sessionConfigLabel, setSessionConfigLabel] = useState<string | null>(null);
  const [sessionConfigError, setSessionConfigError] = useState<string | null>(null);
  const [rohParams, setRohParams] = useState<RohParams>(DEFAULT_ROH_PARAMS);
  const [uploadedRohBed, setUploadedRohBed] = useState<BedInterval[]>([]);
  const [customBedIntervals, setCustomBedIntervals] = useState<BedInterval[]>([]);
  const [gadoData, setGadoData] = useState<GadoTableData | null>(null);
  const [customGenes, setCustomGenes] = useState<Set<string>>(() => new Set());
  const [selectedGene, setSelectedGene] = useState<string | null>(null);

  const [savedVariants, setSavedVariants] = useState<SavedVariantEntry[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_VARIANTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item) => normalizeCandidateEntry(item as Partial<SavedVariantEntry>))
        .filter((e): e is SavedVariantEntry => e !== null);
    } catch {
      return [];
    }
  });
  const [hasUnsavedCandidates, setHasUnsavedCandidates] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_VARIANTS_STORAGE_KEY, JSON.stringify(savedVariants));
    } catch {
      // ignore storage errors
    }
  }, [savedVariants]);

  // Warn user before closing/reloading if unsaved candidate/causative entries exist
  useEffect(() => {
    if (!hasUnsavedCandidates || savedVariants.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const message =
        'You have unsaved candidate/causative variants. Please export them to JSON or TSV before closing.';
      e.preventDefault();
      e.returnValue = message;
      return message;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedCandidates, savedVariants.length]);

  const applyParsedSessionConfig = (parsed: ParsedSessionConfig, sourceLabel: string) => {
    setAfConfig(parsed.af);
    saveAfConfigToStorage(parsed.af);

    let mergedPresets = customPresets;
    if (parsed.presets.length > 0) {
      const map = new Map<string, CustomFilterPreset>();
      for (const p of customPresets) map.set(p.id, p);
      for (const p of parsed.presets) map.set(p.id, p);
      mergedPresets = [...map.values()];
      setCustomPresets(mergedPresets);
      saveCustomPresetsToStorage(mergedPresets);
    }

    if (parsed.customGenes && parsed.customGenes.length > 0) {
      setCustomGenes(new Set(parsed.customGenes));
    }

    if (parsed.consequenceGrouping) {
      setConsequenceGrouping(parsed.consequenceGrouping);
      saveConsequenceGroupingToStorage(parsed.consequenceGrouping);
    }

    if (parsed.activeFilter) {
      setFilter((prev) => ({
        ...mergeFilterState(parsed.activeFilter!),
        familyId: parsed.activeFilter?.familyId ?? prev.familyId,
      }));
    } else if (parsed.defaultPresetId) {
      const builtIn = FILTER_PRESETS.find((p) => p.id === parsed.defaultPresetId);
      const custom = mergedPresets.find((p) => p.id === parsed.defaultPresetId);
      if (builtIn) {
        setFilter((prev) => builtIn.apply(prev));
      } else if (custom) {
        setFilter((prev) => ({
          ...mergeFilterState(custom.filter),
          familyId: prev.familyId,
        }));
      }
    }

    setSessionConfigLabel(
      `${sourceLabel} (AF: ${parsed.af.cohortAfField} vs ${parsed.af.populationAfField}${
        parsed.presets.length > 0 ? ` · ${parsed.presets.length} preset(s)` : ''
      })`
    );
    setSessionConfigError(null);
  };

  // Auto-load CLI --config from standalone Go launcher (/api/config) if present
  useEffect(() => {
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload && payload.configured && payload.config) {
          const parsed = parseSessionConfigObject(payload.config);
          applyParsedSessionConfig(parsed, String(payload.fileName ?? 'CLI --config'));
        }
      })
      .catch(() => {
        // Not running behind standalone launcher or no --config passed
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoadSessionConfigFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSessionConfigJson(text);
      applyParsedSessionConfig(parsed, file.name);
    } catch (err) {
      setSessionConfigError(`Invalid session config JSON (${file.name}): ${(err as Error).message}`);
    }
  };

  const handleExportSessionConfig = () => {
    const json = serializeSessionConfigJson({
      af: afConfig,
      presets: customPresets,
      customGenes,
      activeFilter: filter,
      consequenceGrouping,
    });
    triggerTextDownload(json, 'rarefind_explorer_config.json', 'application/json');
  };

  const updateConsequenceGrouping = (next: ConsequenceGroupingConfig) => {
    setConsequenceGrouping(next);
    saveConsequenceGroupingToStorage(next);
  };

  const updateAfConfig = (next: AfFieldConfig) => {
    setAfConfig(next);
    saveAfConfigToStorage(next);
  };

  const handleSaveCustomPreset = (preset: CustomFilterPreset) => {
    setCustomPresets((prev) => {
      const idx = prev.findIndex((p) => p.id === preset.id);
      const next = idx >= 0 ? prev.map((p, i) => (i === idx ? preset : p)) : [...prev, preset];
      saveCustomPresetsToStorage(next);
      return next;
    });
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomPresetsToStorage(next);
      return next;
    });
  };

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

  const rawCandidateRows = useMemo(
    () => candidateFiles.flatMap((f) => f.rows),
    [candidateFiles]
  );

  const allCandidateRows = useMemo(
    () => applyConsequenceGroupingToRows(rawCandidateRows, consequenceGrouping),
    [rawCandidateRows, consequenceGrouping]
  );

  const reclassifiedCandidateCount = useMemo(
    () => countReclassifiedRows(rawCandidateRows, consequenceGrouping),
    [rawCandidateRows, consequenceGrouping]
  );

  const allClinvarRows = useMemo(
    () =>
      filterRelevantClinvarRows(
        applyConsequenceGroupingToRows(
          clinvarFiles.flatMap((f) => f.rows),
          consequenceGrouping
        )
      ),
    [clinvarFiles, consequenceGrouping]
  );

  const availableConsequences = useMemo(() => {
    const set = new Set<string>();
    for (const r of allCandidateRows) {
      if (!r.consequence) continue;
      r.consequence
        .split(/[&,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((t) => set.add(t));
    }
    return [...set].sort();
  }, [allCandidateRows]);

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

  const upsertCandidateEntry = (entry: SavedVariantEntry) => {
    setSavedVariants((prev) => {
      const idx = prev.findIndex((x) => x.key === entry.key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    setHasUnsavedCandidates(true);
  };

  const handleSaveVariant = (
    row: VariantRow,
    note: string,
    classification: CandidateClassification = 'candidate'
  ) => {
    upsertCandidateEntry(createVariantCandidateEntry(row, classification, note));
  };

  const handleSaveCompHetPair = (
    pair: CompHetPair,
    classification: CandidateClassification = 'candidate',
    note = ''
  ) => {
    upsertCandidateEntry(createCompHetCandidateEntry(pair, classification, note));
  };

  const hasSubtleCrypto = Boolean(globalThis.crypto?.subtle);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-brand">
          <h1>RAREFIND Explorer</h1>
          <span className="subtitle">
            Regulatory And Rare Exonic Family Inheritance &amp; Novel Discovery · Parquet + CVARENC1 + Regulatory Provenance + GADO + ACMG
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
          {hasUnsavedCandidates && savedVariants.length > 0 && (
            <button
              type="button"
              className="unsaved-pill"
              data-testid="header-unsaved-candidates-btn"
              title="Click to review and export unsaved candidate/causative variants"
              onClick={() => setActiveTab('saved')}
            >
              Unsaved candidates ({savedVariants.length}) — Export
            </button>
          )}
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
          sessionConfigLabel={sessionConfigLabel}
          sessionConfigError={sessionConfigError}
          onLoadSessionConfigFile={handleLoadSessionConfigFile}
          onExportSessionConfig={handleExportSessionConfig}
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
                <span className="tab-count">
                  {savedVariants.length}
                  {hasUnsavedCandidates ? ' •' : ''}
                </span>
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
              infoColumns={allInfoColumns}
              afConfig={afConfig}
              onChangeAfConfig={updateAfConfig}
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
                customPresets={customPresets}
                onSaveCustomPreset={handleSaveCustomPreset}
                onDeleteCustomPreset={handleDeleteCustomPreset}
                availableConsequences={availableConsequences}
                onOpenGroupingEditor={() => setShowGroupingEditor(true)}
                onRestoreLastFilters={() => {
                  const last = loadLastFiltersFromStorage();
                  if (last) setFilter(last);
                }}
              />
              <div className="variant-explorer-main">
                <ConsequenceGroupingEditor
                  grouping={consequenceGrouping}
                  onChange={updateConsequenceGrouping}
                  availableConsequences={availableConsequences}
                  reclassifiedCount={reclassifiedCandidateCount}
                  open={showGroupingEditor}
                  onToggleOpen={setShowGroupingEditor}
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
            </div>
          )}

          {activeTab === 'combinations' && (
            <CombinationExplorer
              allCandidateRows={allCandidateRows}
              filteredCandidateRows={filteredCandidateRows}
              activeFamilyId={filter.familyId}
              savedVariants={savedVariants}
              onSaveCompHetPair={handleSaveCompHetPair}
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
            <ClinvarView
              clinvarRows={allClinvarRows}
              activeFamilyId={filter.familyId}
              pedigreeByFamily={pedigreeByFamily}
            />
          )}

          {activeTab === 'saved' && (
            <SavedVariantsView
              savedVariants={savedVariants}
              activeFamilyId={filter.familyId}
              hasUnsavedChanges={hasUnsavedCandidates}
              onUpdateNote={(key, note) => {
                setSavedVariants((prev) =>
                  prev.map((e) => (e.key === key ? { ...e, note } : e))
                );
                setHasUnsavedCandidates(true);
              }}
              onUpdateClassification={(key, classification) => {
                setSavedVariants((prev) =>
                  prev.map((e) => (e.key === key ? { ...e, classification } : e))
                );
                setHasUnsavedCandidates(true);
              }}
              onRemoveEntry={(key) => {
                setSavedVariants((prev) => prev.filter((e) => e.key !== key));
                setHasUnsavedCandidates(true);
              }}
              onClearAll={() => {
                setSavedVariants([]);
                setHasUnsavedCandidates(false);
              }}
              onImportEntries={(entries) => {
                setSavedVariants((prev) => {
                  const map = new Map(prev.map((x) => [x.key, x]));
                  entries.forEach((e) => {
                    if (e.key) map.set(e.key, e);
                  });
                  return [...map.values()];
                });
                setHasUnsavedCandidates(false);
              }}
              onMarkExported={() => setHasUnsavedCandidates(false)}
            />
          )}

          {activeTab === 'docs' && <DocsView />}
        </div>
      </main>
    </div>
  );
};

export default App;
