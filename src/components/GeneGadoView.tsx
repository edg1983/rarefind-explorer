import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FilterState,
  GadoColumnMapping,
  GadoTableData,
  VariantRow,
} from '../types/variant';
import {
  formatGadoZscore,
  HgncSymbolMap,
  matchGadoForRow,
  parseGadoFolderFiles,
  parseGadoHeaders,
  parseGadoSingleTable,
  parseHgncSymbolMapTsv,
} from '../lib/gado';
import { buildIgvSessionXml, serializeDelimitedTable, triggerTextDownload } from '../lib/export';
import {
  fetchPanelAppGenes,
  PanelAppConfidenceFilter,
  PanelAppPanelSummary,
  searchPanelAppPanels,
} from '../lib/panelapp';
import { BarDatum, SimpleBarChart } from './SvgChart';

interface GeneGadoViewProps {
  knownFamilyIds: string[];
  activeFamilyId: string;
  filteredRows: VariantRow[];
  allRows: VariantRow[];
  gadoData: GadoTableData | null;
  onSetGadoData: (data: GadoTableData | null) => void;
  customGenes: Set<string>;
  onChangeCustomGenes: (genes: Set<string>) => void;
  filter: FilterState;
  onChangeFilter: (next: FilterState) => void;
  selectedGene: string | null;
  onSelectGene: (gene: string | null) => void;
}

export const GeneGadoView: React.FC<GeneGadoViewProps> = ({
  knownFamilyIds,
  activeFamilyId,
  filteredRows,
  allRows,
  gadoData,
  onSetGadoData,
  customGenes,
  onChangeCustomGenes,
  filter,
  onChangeFilter,
  selectedGene,
  onSelectGene,
}) => {
  const gadoFolderRef = useRef<HTMLInputElement | null>(null);
  const [hgncMap, setHgncMap] = useState<HgncSymbolMap | undefined>(undefined);
  const [hgncCount, setHgncCount] = useState(0);

  // Single-table staging state
  const [singleText, setSingleText] = useState<string>('');
  const [singleFileName, setSingleFileName] = useState<string>('');
  const [singleHeaders, setSingleHeaders] = useState<string[]>([]);
  const [singlePreview, setSinglePreview] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<GadoColumnMapping>({
    familyIdCol: '',
    hgncCol: '',
    ensgCol: '',
    zscoreCol: '',
    rankCol: '',
  });

  // Custom gene list input
  const [customGeneInput, setCustomGeneInput] = useState('');
  const [panelAppQuery, setPanelAppQuery] = useState('');
  const [panelAppConfidence, setPanelAppConfidence] = useState<PanelAppConfidenceFilter>('green');
  const [panelAppResults, setPanelAppResults] = useState<PanelAppPanelSummary[]>([]);
  const [panelAppBusy, setPanelAppBusy] = useState(false);
  const [panelAppError, setPanelAppError] = useState<string | null>(null);
  const [panelAppStatus, setPanelAppStatus] = useState<string | null>(null);
  const [gadoError, setGadoError] = useState<string | null>(null);
  const [genesPage, setGenesPage] = useState(0);
  const [genesPageSize, setGenesPageSize] = useState(25);
  const [detailPage, setDetailPage] = useState(0);
  const [detailPageSize, setDetailPageSize] = useState(25);

  useEffect(() => {
    if (gadoFolderRef.current) {
      gadoFolderRef.current.setAttribute('webkitdirectory', '');
      gadoFolderRef.current.setAttribute('directory', '');
    }
  }, []);

  const handleFolderOrMultiFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setGadoError(null);
    const files: Array<{ name: string; content: string }> = [];
    for (const f of Array.from(fileList)) {
      files.push({ name: f.name, content: await f.text() });
    }
    const parsed = parseGadoFolderFiles(files, knownFamilyIds, hgncMap);
    if (parsed.entriesByFamily.size === 0) {
      onSetGadoData(null);
      setGadoError(
        parsed.warnings.length > 0
          ? parsed.warnings.join(' | ')
          : 'Invalid or malformed GADO files: no valid gene entries found.'
      );
      return;
    }
    onSetGadoData(parsed);
  };

  const handleSingleTableUpload = async (file: File | undefined) => {
    if (!file) return;
    setGadoError(null);
    const text = await file.text();
    const { headers, suggestedMapping, previewRows } = parseGadoHeaders(text);
    if (headers.length < 2 || previewRows.length === 0) {
      setSingleText('');
      setSingleFileName(file.name);
      setSingleHeaders([]);
      setSinglePreview([]);
      setMapping({ familyIdCol: '', hgncCol: '', ensgCol: '', zscoreCol: '', rankCol: '' });
      onSetGadoData(null);
      setGadoError(
        'Invalid or malformed GADO table: expected at least 2 tab/comma-separated columns and 1 data row.'
      );
      return;
    }
    setSingleText(text);
    setSingleFileName(file.name);
    setSingleHeaders(headers);
    setSinglePreview(previewRows);
    setMapping(suggestedMapping);
    // Auto-apply immediately if Family ID + distinct (Hgnc or Ensg) + (Zscore or Rank) detected
    const hasDistinctHgnc = Boolean(
      suggestedMapping.hgncCol && suggestedMapping.hgncCol !== suggestedMapping.familyIdCol
    );
    const hasDistinctEnsg = Boolean(
      suggestedMapping.ensgCol && suggestedMapping.ensgCol !== suggestedMapping.familyIdCol
    );
    if (
      suggestedMapping.familyIdCol &&
      (hasDistinctHgnc || hasDistinctEnsg) &&
      (suggestedMapping.zscoreCol || suggestedMapping.rankCol)
    ) {
      const parsed = parseGadoSingleTable(
        text,
        file.name,
        suggestedMapping,
        knownFamilyIds,
        hgncMap
      );
      if (parsed.entriesByFamily.size === 0) {
        onSetGadoData(null);
        setGadoError(
          parsed.warnings.length > 0
            ? parsed.warnings.join(' | ')
            : 'Invalid or malformed GADO table: no valid gene entries could be parsed.'
        );
        return;
      }
      onSetGadoData(parsed);
    }
  };

  const applySingleMapping = () => {
    if (!singleText) return;
    setGadoError(null);
    if (!mapping.familyIdCol) {
      onSetGadoData(null);
      setGadoError('Invalid GADO column mapping: please select a Family ID column.');
      return;
    }
    if (!mapping.hgncCol && !mapping.ensgCol) {
      onSetGadoData(null);
      setGadoError('Invalid GADO column mapping: select at least one gene column (Hgnc or Ensg).');
      return;
    }
    if (mapping.familyIdCol === mapping.hgncCol || mapping.familyIdCol === mapping.ensgCol) {
      onSetGadoData(null);
      setGadoError(
        `Invalid GADO column mapping: Family ID column "${mapping.familyIdCol}" cannot be the same as a gene column.`
      );
      return;
    }
    const parsed = parseGadoSingleTable(
      singleText,
      singleFileName,
      mapping,
      knownFamilyIds,
      hgncMap
    );
    if (parsed.entriesByFamily.size === 0) {
      onSetGadoData(null);
      setGadoError(
        parsed.warnings.length > 0
          ? parsed.warnings.join(' | ')
          : 'Invalid or malformed GADO table: no valid gene entries could be parsed.'
      );
      return;
    }
    onSetGadoData(parsed);
  };

  const handleHgncMapUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseHgncSymbolMapTsv(text);
    setHgncMap(parsed);
    setHgncCount(parsed.size);
  };

  const geneSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        familyId: string;
        geneSymbol: string;
        ensemblId: string | null;
        variantIds: Set<string>;
        models: Set<string>;
        hasCoding: boolean;
        hasExonic: boolean;
        hasGenic: boolean;
        hasClosest: boolean;
        hasControlled: boolean;
        maxImpact: string | null;
        gadoZscore: number | null;
        gadoRank: number | null;
        gadoPerc: number | null;
      }
    >();

    const impactRank: Record<string, number> = { HIGH: 0, MODERATE: 1, LOW: 2, MODIFIER: 3 };

    for (const r of filteredRows) {
      if (!r.gene_symbol) continue;
      const key = `${r.family_id}::${r.gene_symbol}`;
      let entry = map.get(key);
      if (!entry) {
        const gado = matchGadoForRow(r, gadoData);
        entry = {
          familyId: r.family_id,
          geneSymbol: r.gene_symbol,
          ensemblId: r.ensembl_gene_id ?? gado?.ensg ?? null,
          variantIds: new Set<string>(),
          models: new Set<string>(),
          hasCoding: false,
          hasExonic: false,
          hasGenic: false,
          hasClosest: false,
          hasControlled: false,
          maxImpact: null,
          gadoZscore: gado?.zscore ?? null,
          gadoRank: gado?.rank ?? null,
          gadoPerc: gado?.percentile ?? null,
        };
        map.set(key, entry);
      }
      entry.variantIds.add(r.variant_id);
      r.modelsList.forEach((m) => entry!.models.add(m));
      if (r.link_source === 'coding' || r.link_source.startsWith('coding+')) entry.hasCoding = true;
      if (r.link_source === 'exonic' || r.link_source.startsWith('exonic+')) entry.hasExonic = true;
      if (r.link_source === 'genic' || r.link_source.startsWith('genic+')) entry.hasGenic = true;
      if (r.is_closest_gene) entry.hasClosest = true;
      if (r.is_controlled_gene) entry.hasControlled = true;
      if (
        r.impact &&
        (!entry.maxImpact || (impactRank[r.impact] ?? 9) < (impactRank[entry.maxImpact] ?? 9))
      ) {
        entry.maxImpact = r.impact;
      }
    }

    return [...map.values()].sort((a, b) => {
      const zDiff = (b.gadoZscore ?? -999) - (a.gadoZscore ?? -999);
      if (zDiff !== 0) return zDiff;
      const vDiff = b.variantIds.size - a.variantIds.size;
      if (vDiff !== 0) return vDiff;
      if (a.geneSymbol !== b.geneSymbol) return a.geneSymbol < b.geneSymbol ? -1 : 1;
      return 0;
    });
  }, [filteredRows, gadoData]);

  useEffect(() => {
    setGenesPage(0);
  }, [filteredRows, gadoData, activeFamilyId]);

  const totalGenePages = Math.max(1, Math.ceil(geneSummaries.length / genesPageSize));
  const safeGenesPage = Math.min(genesPage, totalGenePages - 1);
  const pagedGeneSummaries = useMemo(
    () =>
      geneSummaries.slice(safeGenesPage * genesPageSize, (safeGenesPage + 1) * genesPageSize),
    [geneSummaries, safeGenesPage, genesPageSize]
  );

  // GADO Z-score histogram
  const gadoHistData: BarDatum[] = useMemo(() => {
    if (!gadoData) return [];
    const fam = activeFamilyId === 'ALL' ? knownFamilyIds[0] : activeFamilyId;
    const entries = fam
      ? gadoData.entriesByFamily.get(fam) ?? [...gadoData.entriesByFamily.values()].flat()
      : [...gadoData.entriesByFamily.values()].flat();
    const scores = entries.map((e) => e.zscore).filter((z): z is number => z !== null);
    if (scores.length === 0) return [];
    const bins = [
      { label: '<0', min: -Infinity, max: 0 },
      { label: '0-1', min: 0, max: 1 },
      { label: '1-2', min: 1, max: 2 },
      { label: '2-3', min: 2, max: 3 },
      { label: '3-5', min: 3, max: 5 },
      { label: '>=5', min: 5, max: Infinity },
    ];
    return bins.map((b) => ({
      label: b.label,
      value: scores.filter((s) => s >= b.min && s < b.max).length,
      color: b.min >= 3 ? '#dc2626' : '#2563eb',
    }));
  }, [gadoData, activeFamilyId, knownFamilyIds]);

  const activeGado90 = useMemo(() => {
    if (!gadoData) return null;
    const fam = activeFamilyId === 'ALL' ? knownFamilyIds[0] : activeFamilyId;
    return fam ? gadoData.gado90ByFamily.get(fam) ?? null : null;
  }, [gadoData, activeFamilyId, knownFamilyIds]);

  const selectedGeneRows = useMemo(() => {
    if (!selectedGene) return [];
    return allRows.filter(
      (r) =>
        r.gene_symbol === selectedGene &&
        (activeFamilyId === 'ALL' || r.family_id === activeFamilyId)
    );
  }, [allRows, selectedGene, activeFamilyId]);

  useEffect(() => {
    setDetailPage(0);
  }, [selectedGene, allRows, activeFamilyId]);

  const totalDetailPages = Math.max(1, Math.ceil(selectedGeneRows.length / detailPageSize));
  const safeDetailPage = Math.min(detailPage, totalDetailPages - 1);
  const pagedSelectedGeneRows = useMemo(
    () =>
      selectedGeneRows.slice(
        safeDetailPage * detailPageSize,
        (safeDetailPage + 1) * detailPageSize
      ),
    [selectedGeneRows, safeDetailPage, detailPageSize]
  );

  const addCustomGenesFromText = (text: string) => {
    const tokens = text
      .split(/[\s,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const next = new Set(customGenes);
    tokens.forEach((t) => next.add(t));
    onChangeCustomGenes(next);
  };

  const handleSearchPanelApp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = panelAppQuery.trim();
    if (!q) return;
    setPanelAppBusy(true);
    setPanelAppError(null);
    setPanelAppStatus(null);
    try {
      const panels = await searchPanelAppPanels(q);
      setPanelAppResults(panels);
      if (panels.length === 0) {
        setPanelAppStatus(`No PanelApp panels found matching "${q}".`);
      } else {
        setPanelAppStatus(
          `Found ${panels.length} PanelApp panel(s) matching "${q}"${panels.length > 15 ? ' (showing top 15)' : ''}.`
        );
      }
    } catch (err) {
      setPanelAppError(`PanelApp search failed: ${(err as Error).message}`);
      setPanelAppResults([]);
    } finally {
      setPanelAppBusy(false);
    }
  };

  const handleImportPanelApp = async (panel: PanelAppPanelSummary) => {
    setPanelAppBusy(true);
    setPanelAppError(null);
    setPanelAppStatus(null);
    try {
      const imported = await fetchPanelAppGenes(panel.id, panelAppConfidence);
      const next = new Set(customGenes);
      for (const rawSym of imported.genes) {
        const mapped = hgncMap?.get(rawSym.toUpperCase())?.official ?? rawSym;
        next.add(mapped.toUpperCase());
      }
      onChangeCustomGenes(next);
      const tierLabel = panelAppConfidence === 'green' ? 'Green' : 'Green + Orange';
      setPanelAppStatus(
        `Imported ${imported.genes.length} ${tierLabel} genes from PanelApp "${imported.panelName}" (v${imported.version || 'latest'}).`
      );
    } catch (err) {
      setPanelAppError(`Failed to import panel ${panel.id}: ${(err as Error).message}`);
    } finally {
      setPanelAppBusy(false);
    }
  };

  const handleExportGenes = (fmt: 'csv' | 'tsv') => {
    const headers = [
      'family_id',
      'gene_symbol',
      'ensembl_gene_id',
      'distinct_variants',
      'inheritance_models',
      'has_coding',
      'has_closest_gene',
      'has_controlled_gene',
      'max_impact',
      'gado_zscore',
      'gado_rank',
      'gado_percentile',
    ];
    const rows = geneSummaries.map((g) => [
      g.familyId,
      g.geneSymbol,
      g.ensemblId ?? '',
      g.variantIds.size,
      [...g.models].join(','),
      g.hasCoding,
      g.hasClosest,
      g.hasControlled,
      g.maxImpact ?? '',
      g.gadoZscore ?? '',
      g.gadoRank ?? '',
      g.gadoPerc !== null ? g.gadoPerc.toFixed(3) : '',
    ]);
    triggerTextDownload(
      serializeDelimitedTable(headers, rows, fmt),
      `rarefind_explorer_genes.${fmt}`,
      fmt === 'csv' ? 'text/csv' : 'text/tab-separated-values'
    );
  };

  return (
    <div className="tab-view" role="region" aria-label="Gene Summary and GADO Priority Loader">
      <div className="two-col-panel">
        <div className="panel-card">
          <h2>GADO Loader — Mode 1: Per-Family Folder / Files</h2>
          <p className="muted-text">
            Select a GADO output folder or multiple <code>&lt;FID&gt;.txt</code> /{' '}
            <code>&lt;FID&gt;.tsv</code> / <code>&lt;FID&gt;.gado.txt</code> files (automatically ignores{' '}
            <code>samples.txt</code> and handles <code>Rank</code> before <code>Zscore</code>).
          </p>
          <div className="btn-row-tight">
            <label className="btn-primary file-btn">
              Select GADO Files (Multiple)
              <input
                type="file"
                multiple
                data-testid="gado-multi-input"
                accept=".txt,.tsv"
                onChange={(e) => {
                  void handleFolderOrMultiFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="btn-secondary file-btn">
              Select GADO Folder
              <input
                ref={gadoFolderRef}
                type="file"
                multiple
                data-testid="gado-folder-input"
                onChange={(e) => {
                  void handleFolderOrMultiFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {gadoData && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setGadoError(null);
                  onSetGadoData(null);
                }}
              >
                Clear GADO
              </button>
            )}
          </div>

          <hr className="divider" />
          <div className="btn-row-tight">
            <label className="btn-xs file-btn">
              Optional: Load hgnc_symbol_map.tsv ({hgncCount} aliases)
              <input
                type="file"
                accept=".tsv,.txt"
                onChange={(e) => {
                  void handleHgncMapUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <div className="panel-card">
          <h2>GADO Loader — Mode 2: Single Table (Configurable FID Column)</h2>
          <p className="muted-text">
            Upload a combined TSV/CSV and choose which column identifies the Family ID, HGNC, Ensembl, Z-score, and Rank.
          </p>
          <div className="btn-row-tight">
            <label className="btn-primary file-btn">
              Upload Single GADO Table (TSV/CSV)
              <input
                type="file"
                data-testid="gado-single-input"
                accept=".tsv,.csv,.txt"
                onChange={(e) => {
                  void handleSingleTableUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {singleFileName && (
              <span className="muted-text">
                Loaded: <strong>{singleFileName}</strong>
              </span>
            )}
          </div>

          {singleHeaders.length > 0 && (
            <div className="mt-sm">
              <div className="form-grid">
                <label>
                  <span>Family ID Column</span>
                  <select
                    data-testid="gado-fid-col-select"
                    value={mapping.familyIdCol}
                    onChange={(e) => setMapping({ ...mapping, familyIdCol: e.target.value })}
                  >
                    <option value="">-- Select --</option>
                    {singleHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Gene (Hgnc) Column</span>
                  <select
                    data-testid="gado-hgnc-col-select"
                    value={mapping.hgncCol}
                    onChange={(e) => setMapping({ ...mapping, hgncCol: e.target.value })}
                  >
                    <option value="">-- None --</option>
                    {singleHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Ensembl (Ensg) Column</span>
                  <select
                    data-testid="gado-ensg-col-select"
                    value={mapping.ensgCol}
                    onChange={(e) => setMapping({ ...mapping, ensgCol: e.target.value })}
                  >
                    <option value="">-- None --</option>
                    {singleHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Z-score Column</span>
                  <select
                    data-testid="gado-zscore-col-select"
                    value={mapping.zscoreCol}
                    onChange={(e) => setMapping({ ...mapping, zscoreCol: e.target.value })}
                  >
                    <option value="">-- None --</option>
                    {singleHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Rank Column</span>
                  <select
                    data-testid="gado-rank-col-select"
                    value={mapping.rankCol}
                    onChange={(e) => setMapping({ ...mapping, rankCol: e.target.value })}
                  >
                    <option value="">-- None --</option>
                    {singleHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                className="btn-secondary mt-xs"
                data-testid="gado-apply-mapping-btn"
                onClick={applySingleMapping}
              >
                Apply GADO Column Mapping
              </button>

              {singlePreview.length > 0 && (
                <div className="table-scroll mt-xs">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        {singleHeaders.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {singlePreview.map((r, i) => (
                        <tr key={i}>
                          {singleHeaders.map((_h, ci) => (
                            <td key={ci}>{r[ci] ?? ''}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {gadoError && (
        <p className="status-banner error" role="alert" data-testid="gado-error">
          {gadoError}
        </p>
      )}

      {gadoData && (
        <div className="panel-card">
          <div className="toolbar-row">
            <div>
              <strong>GADO Status:</strong> Mode=<code>{gadoData.mode}</code> · Families loaded:{' '}
              <strong>{gadoData.entriesByFamily.size}</strong>
              {activeGado90 !== null && (
                <span> · 90th percentile Z-score (gado90): {formatGadoZscore(activeGado90)}</span>
              )}
            </div>
          </div>
          {gadoData.warnings.length > 0 && (
            <p className="status-banner warn" role="alert" data-testid="gado-warning">
              Warning: {gadoData.warnings.join(' | ')}
            </p>
          )}
          {gadoHistData.length > 0 && (
            <SimpleBarChart
              title="GADO Z-score Distribution"
              data={gadoHistData}
              exportFileName="gado_zscore_histogram.svg"
            />
          )}
        </div>
      )}

      <div className="panel-card">
        <h3>Custom Gene List Builder ({customGenes.size} genes)</h3>
        <div className="inline-controls">
          <textarea
            rows={2}
            value={customGeneInput}
            onChange={(e) => setCustomGeneInput(e.target.value)}
            placeholder="Paste gene symbols (comma, space, or newline separated)..."
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              addCustomGenesFromText(customGeneInput);
              setCustomGeneInput('');
            }}
          >
            Add Genes
          </button>
          <label className="btn-secondary file-btn">
            Upload .txt
            <input
              type="file"
              accept=".txt,.tsv,.csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) addCustomGenesFromText(await f.text());
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onChangeCustomGenes(new Set())}
          >
            Reset List
          </button>
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={filter.geneListMode === 'custom'}
              onChange={(e) =>
                onChangeFilter({
                  ...filter,
                  geneListMode: e.target.checked ? 'custom' : 'all',
                })
              }
            />
            Filter Variant Explorer to Custom List
          </label>
        </div>

        <hr className="divider" />

        <div className="panelapp-box" data-testid="panelapp-section">
          <h4>Import Disease Panel from Genomics England PanelApp</h4>
          <p className="muted-small">
            Search{' '}
            <a
              href="https://panelapp.genomicsengland.co.uk/"
              target="_blank"
              rel="noreferrer"
            >
              PanelApp
            </a>{' '}
            by disease or phenotype and import Green (high evidence) or Green + Orange (amber) genes
            into your Custom Gene List.
          </p>
          <form className="inline-controls mt-xs" onSubmit={(e) => void handleSearchPanelApp(e)}>
            <input
              type="text"
              data-testid="panelapp-search-input"
              value={panelAppQuery}
              onChange={(e) => setPanelAppQuery(e.target.value)}
              placeholder="Search disease/panel (e.g. epilepsy, cardiomyopathy)..."
            />
            <div className="radio-row" role="radiogroup" aria-label="PanelApp gene confidence">
              <label>
                <input
                  type="radio"
                  name="panelAppConfidence"
                  data-testid="panelapp-conf-green"
                  checked={panelAppConfidence === 'green'}
                  onChange={() => setPanelAppConfidence('green')}
                />
                Green only
              </label>
              <label>
                <input
                  type="radio"
                  name="panelAppConfidence"
                  data-testid="panelapp-conf-green-amber"
                  checked={panelAppConfidence === 'green_amber'}
                  onChange={() => setPanelAppConfidence('green_amber')}
                />
                Green + Orange
              </label>
            </div>
            <button
              type="submit"
              className="btn-primary"
              data-testid="panelapp-search-btn"
              disabled={panelAppBusy || !panelAppQuery.trim()}
            >
              {panelAppBusy ? 'Searching...' : 'Search PanelApp'}
            </button>
          </form>

          {panelAppError && (
            <p className="status-banner error mt-xs" role="alert" data-testid="panelapp-error">
              {panelAppError}
            </p>
          )}
          {panelAppStatus && (
            <p className="status-banner success mt-xs" role="status" data-testid="panelapp-status">
              {panelAppStatus}
            </p>
          )}

          {panelAppResults.length > 0 && (
            <div className="table-scroll mt-xs">
              <table className="data-table compact" data-testid="panelapp-results-table">
                <thead>
                  <tr>
                    <th>Panel Name</th>
                    <th>Version</th>
                    <th>Disease Group</th>
                    <th>Genes</th>
                    <th>Import</th>
                  </tr>
                </thead>
                <tbody>
                  {panelAppResults.slice(0, 15).map((panel) => (
                    <tr key={panel.id}>
                      <td>
                        <strong>{panel.name}</strong>{' '}
                        <span className="muted-small">(#{panel.id})</span>
                      </td>
                      <td>{panel.version || '—'}</td>
                      <td>{panel.diseaseGroup || '—'}</td>
                      <td>{panel.numberOfGenes || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-xs"
                          data-testid={`panelapp-import-${panel.id}`}
                          disabled={panelAppBusy}
                          onClick={() => void handleImportPanelApp(panel)}
                        >
                          Import ({panelAppConfidence === 'green' ? 'Green' : 'Green+Orange'})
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

      <div className="panel-card">
        <div className="toolbar-row">
          <h3>Prioritized Genes Summary ({geneSummaries.length})</h3>
          <div className="btn-row-tight">
            <button type="button" className="btn-secondary" onClick={() => handleExportGenes('csv')}>
              Export CSV
            </button>
            <button type="button" className="btn-secondary" onClick={() => handleExportGenes('tsv')}>
              Export TSV
            </button>
          </div>
        </div>
        {geneSummaries.length === 0 ? (
          <p className="empty-box">No gene-linked candidate variants match current filters.</p>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table" data-testid="genes-summary-table">
                <thead>
                  <tr>
                    <th>Family</th>
                    <th>Gene</th>
                    <th>Ensembl</th>
                    <th>Distinct Vars</th>
                    <th>Models</th>
                    <th>Provenance</th>
                    <th>Max Impact</th>
                    <th>GADO Z</th>
                    <th>GADO Rank</th>
                    <th>GADO %</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedGeneSummaries.map((g) => (
                    <tr
                      key={`${g.familyId}::${g.geneSymbol}`}
                      className={selectedGene === g.geneSymbol ? 'row-selected' : ''}
                    >
                      <td>{g.familyId}</td>
                      <td>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => onSelectGene(g.geneSymbol)}
                        >
                          <strong>{g.geneSymbol}</strong>
                        </button>
                      </td>
                      <td className="mono-small">{g.ensemblId ?? '—'}</td>
                      <td>{g.variantIds.size}</td>
                      <td>{[...g.models].join(', ')}</td>
                      <td>
                        {g.hasCoding && <span className="badge badge-coding">Coding</span>}{' '}
                        {g.hasExonic && <span className="badge badge-exonic">Exonic</span>}{' '}
                        {g.hasGenic && <span className="badge badge-genic">Genic</span>}{' '}
                        {g.hasClosest && <span className="badge badge-closest">Closest</span>}{' '}
                        {g.hasControlled && (
                          <span className="badge badge-controlled">Controlled</span>
                        )}
                      </td>
                      <td>{g.maxImpact ?? '—'}</td>
                      <td>{g.gadoZscore !== null ? formatGadoZscore(g.gadoZscore) : '—'}</td>
                      <td>{g.gadoRank ?? '—'}</td>
                      <td>{g.gadoPerc !== null ? `${(g.gadoPerc * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar" data-testid="genes-pagination">
              <div>
                Page {safeGenesPage + 1} of {totalGenePages} ({geneSummaries.length} total genes)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="Genes per page"
                  value={genesPageSize}
                  onChange={(e) => {
                    setGenesPageSize(Number(e.target.value));
                    setGenesPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeGenesPage === 0}
                  onClick={() => setGenesPage(safeGenesPage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeGenesPage >= totalGenePages - 1}
                  onClick={() => setGenesPage(safeGenesPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {selectedGene && (
        <div className="panel-card" data-testid="gene-detail-panel">
          <div className="toolbar-row">
            <h3>Gene Detail: {selectedGene}</h3>
            <button type="button" className="btn-xs" onClick={() => onSelectGene(null)}>
              Close Detail
            </button>
          </div>
          <p className="muted-text">
            Showing all {selectedGeneRows.length} loaded candidate row(s) linked to {selectedGene}.
          </p>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Variant</th>
                  <th>Provenance</th>
                  <th>Regions</th>
                  <th>Models</th>
                  <th>IGV</th>
                </tr>
              </thead>
              <tbody>
                {pagedSelectedGeneRows.map((r) => (
                  <tr key={r.rowKey}>
                    <td>{r.family_id}</td>
                    <td className="mono-small">{r.variant_id}</td>
                    <td>{r.link_source}</td>
                    <td>{r.regulatory_region_ids ?? '—'}</td>
                    <td>{r.inheritance_models}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          triggerTextDownload(
                            buildIgvSessionXml(r),
                            `${r.family_id}_${selectedGene}_igv.xml`,
                            'application/xml'
                          )
                        }
                      >
                        IGV XML
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selectedGeneRows.length > 0 && (
            <div className="pagination-bar" data-testid="gene-detail-pagination">
              <div>
                Page {safeDetailPage + 1} of {totalDetailPages} ({selectedGeneRows.length} total rows)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="Gene detail rows per page"
                  value={detailPageSize}
                  onChange={(e) => {
                    setDetailPageSize(Number(e.target.value));
                    setDetailPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeDetailPage === 0}
                  onClick={() => setDetailPage(safeDetailPage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeDetailPage >= totalDetailPages - 1}
                  onClick={() => setDetailPage(safeDetailPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
