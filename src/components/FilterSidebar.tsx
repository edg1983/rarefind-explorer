import React, { useState } from 'react';
import {
  CarrierCountRule,
  FilterState,
  InfoColumnMeta,
  InheritanceModel,
  PedSample,
  ProvenanceMode,
  SegregationApplyMode,
  SegregationConfig,
} from '../types/variant';
import {
  applySegregationPreset,
  createDefaultFilterState,
  FILTER_PRESETS,
} from '../lib/filters';
import { exportFilterSettingsJson, triggerTextDownload } from '../lib/export';

interface FilterSidebarProps {
  filter: FilterState;
  onChange: (next: FilterState) => void;
  familyIds: string[];
  svTypes: string[];
  infoColumns: InfoColumnMeta[];
  pedigree: PedSample[];
  customGeneCount: number;
  hasGado: boolean;
  onRestoreLastFilters: () => void;
}

const MODELS: InheritanceModel[] = ['dominant', 'recessive', 'denovo', 'compound_het'];
const IMPACTS = ['HIGH', 'MODERATE', 'LOW', 'MODIFIER'];

export const FilterSidebar: React.FC<FilterSidebarProps> = ({
  filter,
  onChange,
  familyIds,
  svTypes,
  infoColumns,
  pedigree,
  customGeneCount,
  hasGado,
  onRestoreLastFilters,
}) => {
  const [selectedPreset, setSelectedPreset] = useState('default');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const toggleInList = <T extends string>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<FilterState>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid filter JSON object');
      }
      const defaults = createDefaultFilterState();
      const defaultSeg = defaults.segregation;
      const parsedSeg: Partial<SegregationConfig> =
        parsed.segregation &&
        typeof parsed.segregation === 'object' &&
        !Array.isArray(parsed.segregation)
          ? parsed.segregation
          : {};
      const mergeCarrierRule = (fallback: CarrierCountRule, raw: unknown): CarrierCountRule => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
        const r = raw as Partial<CarrierCountRule>;
        return {
          enabled: typeof r.enabled === 'boolean' ? r.enabled : fallback.enabled,
          op:
            r.op === '>=' || r.op === '<=' || r.op === '==' || r.op === '>' || r.op === '<'
              ? r.op
              : fallback.op,
          value:
            typeof r.value === 'number' && Number.isFinite(r.value) ? r.value : fallback.value,
        };
      };
      onChange({
        ...defaults,
        ...parsed,
        inheritanceModels: Array.isArray(parsed.inheritanceModels)
          ? parsed.inheritanceModels
          : defaults.inheritanceModels,
        sourceTypes: Array.isArray(parsed.sourceTypes)
          ? parsed.sourceTypes
          : defaults.sourceTypes,
        svTypes: Array.isArray(parsed.svTypes) ? parsed.svTypes : defaults.svTypes,
        impacts: Array.isArray(parsed.impacts) ? parsed.impacts : defaults.impacts,
        linkSources: Array.isArray(parsed.linkSources)
          ? parsed.linkSources
          : defaults.linkSources,
        infoFilters:
          parsed.infoFilters &&
          typeof parsed.infoFilters === 'object' &&
          !Array.isArray(parsed.infoFilters)
            ? parsed.infoFilters
            : {},
        segregation: {
          ...defaultSeg,
          ...parsedSeg,
          homAffected: mergeCarrierRule(defaultSeg.homAffected, parsedSeg.homAffected),
          homUnaffected: mergeCarrierRule(defaultSeg.homUnaffected, parsedSeg.homUnaffected),
          hetAffected: mergeCarrierRule(defaultSeg.hetAffected, parsedSeg.hetAffected),
          hetUnaffected: mergeCarrierRule(defaultSeg.hetUnaffected, parsedSeg.hetUnaffected),
          comphetAffected: mergeCarrierRule(defaultSeg.comphetAffected, parsedSeg.comphetAffected),
          dnmAffected: mergeCarrierRule(defaultSeg.dnmAffected, parsedSeg.dnmAffected),
          sampleGenotypes:
            parsedSeg.sampleGenotypes &&
            typeof parsedSeg.sampleGenotypes === 'object' &&
            !Array.isArray(parsedSeg.sampleGenotypes)
              ? parsedSeg.sampleGenotypes
              : defaultSeg.sampleGenotypes,
        },
      });
      setJsonError(null);
    } catch {
      setJsonError('Invalid filter settings JSON file.');
    }
    e.target.value = '';
  };

  return (
    <aside className="filter-sidebar" aria-label="Variant Filters">
      <div className="sidebar-header">
        <h3>Filters</h3>
        <div className="btn-row-tight">
          <button
            type="button"
            className="btn-xs"
            onClick={() => {
              setSelectedPreset('default');
              onChange({ ...createDefaultFilterState(), familyId: filter.familyId });
            }}
          >
            Reset
          </button>
          <button type="button" className="btn-xs" onClick={onRestoreLastFilters}>
            Last Used
          </button>
        </div>
      </div>

      <div className="filter-group">
        <label htmlFor="filter-preset-select">Preset</label>
        <select
          id="filter-preset-select"
          value={selectedPreset}
          onChange={(e) => {
            const p = FILTER_PRESETS.find((x) => x.id === e.target.value);
            setSelectedPreset(e.target.value);
            if (p) onChange(p.apply(filter));
          }}
        >
          {FILTER_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label htmlFor="filter-family-select">Family Scope</label>
        <select
          id="filter-family-select"
          data-testid="filter-family-select"
          value={filter.familyId}
          onChange={(e) => onChange({ ...filter, familyId: e.target.value })}
        >
          <option value="ALL">All Families (Cohort)</option>
          {familyIds.map((fid) => (
            <option key={fid} value={fid}>
              {fid}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label htmlFor="filter-search">Quick Search</label>
        <input
          id="filter-search"
          data-testid="filter-search"
          type="text"
          value={filter.searchText}
          onChange={(e) => onChange({ ...filter, searchText: e.target.value })}
          placeholder="Variant, gene, regionID, ClinVar..."
        />
      </div>

      <div className="filter-group">
        <label htmlFor="filter-gene-search">Gene Filter &amp; List Mode</label>
        <input
          id="filter-gene-search"
          type="text"
          value={filter.geneSearch}
          onChange={(e) => onChange({ ...filter, geneSearch: e.target.value })}
          placeholder="Comma/space separated genes"
        />
        <div className="radio-row">
          <label>
            <input
              type="radio"
              name="geneListMode"
              checked={filter.geneListMode === 'all'}
              onChange={() => onChange({ ...filter, geneListMode: 'all' })}
            />
            ALL GENES
          </label>
          <label>
            <input
              type="radio"
              name="geneListMode"
              checked={filter.geneListMode === 'custom'}
              onChange={() => onChange({ ...filter, geneListMode: 'custom' })}
            />
            CUSTOM LIST ({customGeneCount})
          </label>
        </div>
      </div>

      <div className="filter-group">
        <label htmlFor="filter-chrom-region">Chromosome / Region</label>
        <input
          id="filter-chrom-region"
          type="text"
          value={filter.chromRegion}
          onChange={(e) => onChange({ ...filter, chromRegion: e.target.value })}
          placeholder="e.g. chr1 or chr1:1000-50000"
        />
      </div>

      <div className="filter-group">
        <span className="group-label">Variant Source Type</span>
        <div className="chip-group">
          {(['small', 'sv'] as const).map((st) => (
            <label key={st} className="checkbox-inline">
              <input
                type="checkbox"
                data-testid={`source-type-${st}`}
                checked={filter.sourceTypes.includes(st)}
                onChange={() =>
                  onChange({ ...filter, sourceTypes: toggleInList(filter.sourceTypes, st) })
                }
              />
              {st.toUpperCase()}
            </label>
          ))}
        </div>
        {svTypes.length > 0 && (
          <div className="chip-group mt-xs">
            {svTypes.map((svt) => (
              <label key={svt} className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={filter.svTypes.includes(svt)}
                  onChange={() =>
                    onChange({ ...filter, svTypes: toggleInList(filter.svTypes, svt) })
                  }
                />
                {svt}
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="filter-group">
        <div className="group-header-row">
          <span className="group-label">Inheritance Models</span>
          <select
            aria-label="Inheritance match mode"
            value={filter.inheritanceMode}
            onChange={(e) =>
              onChange({
                ...filter,
                inheritanceMode: e.target.value as FilterState['inheritanceMode'],
              })
            }
          >
            <option value="ANY">ANY</option>
            <option value="ALL">ALL</option>
            <option value="EXACT">EXACT</option>
          </select>
        </div>
        <div className="chip-grid">
          {MODELS.map((m) => (
            <label key={m} className="checkbox-inline">
              <input
                type="checkbox"
                data-testid={`inh-${m}`}
                checked={filter.inheritanceModels.includes(m)}
                onChange={() =>
                  onChange({
                    ...filter,
                    inheritanceModels: toggleInList(filter.inheritanceModels, m),
                  })
                }
              />
              {m}
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label htmlFor="provenance-mode-select">Link Provenance (Closest vs Controlled)</label>
        <select
          id="provenance-mode-select"
          data-testid="provenance-mode-select"
          value={filter.provenanceMode}
          onChange={(e) =>
            onChange({ ...filter, provenanceMode: e.target.value as ProvenanceMode })
          }
        >
          <option value="all">All Links (Coding + Regulatory + Non-genic)</option>
          <option value="coding">Coding Links</option>
          <option value="regulatory_any">Any Regulatory Link</option>
          <option value="regulatory_closest">Closest Gene Only (is_closest_gene)</option>
          <option value="regulatory_controlled">Controlled Gene Only (is_controlled_gene)</option>
          <option value="regulatory_both">Both Closest &amp; Controlled</option>
        </select>
      </div>

      <div className="filter-group">
        <span className="group-label">Impact &amp; Consequence</span>
        <div className="chip-grid">
          {IMPACTS.map((imp) => (
            <label key={imp} className="checkbox-inline">
              <input
                type="checkbox"
                checked={filter.impacts.includes(imp)}
                onChange={() =>
                  onChange({ ...filter, impacts: toggleInList(filter.impacts, imp) })
                }
              />
              {imp}
            </label>
          ))}
        </div>
        <input
          type="text"
          className="mt-xs"
          aria-label="Consequence filter"
          value={filter.consequenceQuery}
          onChange={(e) => onChange({ ...filter, consequenceQuery: e.target.value })}
          placeholder="Consequence contains (e.g. missense)"
        />
      </div>

      <div className="filter-group">
        <span className="group-label">Proband Quality (GQ / DP / AB)</span>
        <div className="two-col">
          <input
            type="number"
            aria-label="Min proband GQ"
            value={filter.minProbandGq}
            onChange={(e) => onChange({ ...filter, minProbandGq: e.target.value })}
            placeholder="Min GQ"
          />
          <input
            type="number"
            aria-label="Min proband DP"
            value={filter.minProbandDp}
            onChange={(e) => onChange({ ...filter, minProbandDp: e.target.value })}
            placeholder="Min DP"
          />
          <input
            type="number"
            step="0.05"
            aria-label="Min proband AB"
            value={filter.minProbandAb}
            onChange={(e) => onChange({ ...filter, minProbandAb: e.target.value })}
            placeholder="Min AB"
          />
          <input
            type="number"
            step="0.05"
            aria-label="Max proband AB"
            value={filter.maxProbandAb}
            onChange={(e) => onChange({ ...filter, maxProbandAb: e.target.value })}
            placeholder="Max AB"
          />
        </div>
        <label className="checkbox-inline mt-xs">
          <input
            type="checkbox"
            checked={filter.excludeSvFromGq}
            onChange={(e) => onChange({ ...filter, excludeSvFromGq: e.target.checked })}
          />
          Exempt SVs from GQ threshold
        </label>
      </div>

      {hasGado && (
        <div className="filter-group">
          <span className="group-label">GADO Priority Filter</span>
          <div className="two-col">
            <input
              type="number"
              step="0.1"
              aria-label="Min GADO Z-score"
              value={filter.minGadoZscore}
              onChange={(e) => onChange({ ...filter, minGadoZscore: e.target.value })}
              placeholder="Min Zscore"
            />
            <input
              type="number"
              aria-label="Max GADO Rank"
              value={filter.maxGadoRank}
              onChange={(e) => onChange({ ...filter, maxGadoRank: e.target.value })}
              placeholder="Max Rank"
            />
          </div>
          <label className="checkbox-inline mt-xs">
            <input
              type="checkbox"
              checked={filter.includeUnmatchedGado}
              onChange={(e) => onChange({ ...filter, includeUnmatchedGado: e.target.checked })}
            />
            Include genes without GADO score
          </label>
        </div>
      )}

      <div className="filter-group">
        <span className="group-label">ROH &amp; BED Regions</span>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            data-testid="filter-roh-only"
            checked={filter.rohOnly}
            onChange={(e) => onChange({ ...filter, rohOnly: e.target.checked })}
          />
          ROH Only (min {filter.minRohKb} kb)
        </label>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={filter.customBedOnly}
            onChange={(e) => onChange({ ...filter, customBedOnly: e.target.checked })}
          />
          Custom BED Only
        </label>
      </div>

      {infoColumns.length > 0 && (
        <details className="filter-group">
          <summary className="group-label">Dynamic INFO Columns ({infoColumns.length})</summary>
          <div className="dynamic-info-list">
            {infoColumns.map((col) => {
              const rule = filter.infoFilters[col.name] ?? {
                min: '',
                max: '',
                text: '',
                boolValue: 'any',
                includeMissing: true,
              };
              const updateRule = (patch: Partial<typeof rule>) =>
                onChange({
                  ...filter,
                  infoFilters: {
                    ...filter.infoFilters,
                    [col.name]: { ...rule, ...patch },
                  },
                });
              return (
                <div key={col.name} className="info-filter-item">
                  <strong>{col.label}</strong>
                  {col.kind === 'number' ? (
                    <div className="two-col">
                      <input
                        type="number"
                        step="any"
                        data-testid={`info-min-${col.name}`}
                        aria-label={`${col.label} min`}
                        value={rule.min}
                        onChange={(e) => updateRule({ min: e.target.value })}
                        placeholder="Min"
                      />
                      <input
                        type="number"
                        step="any"
                        data-testid={`info-max-${col.name}`}
                        aria-label={`${col.label} max`}
                        value={rule.max}
                        onChange={(e) => updateRule({ max: e.target.value })}
                        placeholder="Max"
                      />
                    </div>
                  ) : col.kind === 'boolean' ? (
                    <select
                      aria-label={`${col.label} value`}
                      value={rule.boolValue}
                      onChange={(e) =>
                        updateRule({ boolValue: e.target.value as 'any' | 'true' | 'false' })
                      }
                    >
                      <option value="any">Any</option>
                      <option value="true">True</option>
                      <option value="false">False</option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      data-testid={`info-text-${col.name}`}
                      aria-label={`${col.label} contains`}
                      value={rule.text}
                      onChange={(e) => updateRule({ text: e.target.value })}
                      placeholder="Contains..."
                    />
                  )}
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={rule.includeMissing}
                      onChange={(e) => updateRule({ includeMissing: e.target.checked })}
                    />
                    Include missing
                  </label>
                </div>
              );
            })}
          </div>
        </details>
      )}

      <details className="filter-group">
        <summary className="group-label">Segregation &amp; Genotype Matrix</summary>
        <label htmlFor="seg-apply-mode">Evaluation Mode</label>
        <select
          id="seg-apply-mode"
          value={filter.segregation.applyMode}
          onChange={(e) =>
            onChange({
              ...filter,
              segregation: {
                ...filter.segregation,
                applyMode: e.target.value as SegregationApplyMode,
              },
            })
          }
        >
          <option value="off">Off</option>
          <option value="segregation_only">Carrier Segregation Only</option>
          <option value="genotype_only">Per-Sample Genotype Matrix Only</option>
          <option value="seg_or_geno">Segregation OR Genotype Matrix</option>
          <option value="seg_and_geno">Segregation AND Genotype Matrix</option>
        </select>

        <label htmlFor="seg-preset" className="mt-xs">Segregation Preset</label>
        <select
          id="seg-preset"
          value={filter.segregation.preset}
          onChange={(e) =>
            onChange({
              ...filter,
              segregation: applySegregationPreset(filter.segregation, e.target.value),
            })
          }
        >
          <option value="free">Custom / Free</option>
          <option value="perfect_recessive">Perfect Recessive</option>
          <option value="perfect_dominant">Perfect Dominant</option>
          <option value="dnm_permissive">De Novo Permissive</option>
          <option value="dnm_highconf">De Novo High-Conf</option>
        </select>

        {pedigree.length > 0 && (
          <div className="sample-matrix-box mt-xs">
            <span className="group-label">Per-Sample Expected Genotypes</span>
            {pedigree.map((p) => {
              const cur = filter.segregation.sampleGenotypes[p.iid] ?? {
                expected: 'any' as const,
                allowNA: true,
              };
              return (
                <div key={p.iid} className="sample-gt-row">
                  <span title={p.phenotype === 2 ? 'Affected' : 'Unaffected'}>
                    {p.iid} ({p.phenotype === 2 ? 'Aff' : p.phenotype === 1 ? 'Unaff' : '?'})
                  </span>
                  <select
                    aria-label={`Expected genotype for ${p.iid}`}
                    value={cur.expected}
                    onChange={(e) =>
                      onChange({
                        ...filter,
                        segregation: {
                          ...filter.segregation,
                          sampleGenotypes: {
                            ...filter.segregation.sampleGenotypes,
                            [p.iid]: {
                              ...cur,
                              expected: e.target.value as 'any' | '0' | '1' | '2',
                            },
                          },
                        },
                      })
                    }
                  >
                    <option value="any">Any</option>
                    <option value="0">0/0</option>
                    <option value="1">0/1</option>
                    <option value="2">1/1</option>
                  </select>
                </div>
              );
            })}
          </div>
        )}
      </details>

      <div className="filter-group">
        <span className="group-label">Filter Config JSON</span>
        <div className="btn-row-tight">
          <button
            type="button"
            className="btn-xs"
            onClick={() =>
              triggerTextDownload(
                exportFilterSettingsJson(filter),
                'variant_explorer_filters.json',
                'application/json'
              )
            }
          >
            Save JSON
          </button>
          <label className="btn-xs file-btn">
            Load JSON
            <input type="file" accept=".json" onChange={(e) => void handleImportJson(e)} />
          </label>
        </div>
        {jsonError && <p className="error-text">{jsonError}</p>}
      </div>
    </aside>
  );
};
