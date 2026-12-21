import React, { useMemo, useState } from 'react';
import {
  ConsequenceInfoCondition,
  ConsequenceInfoOperator,
  ConsequenceInfoRule,
  ConsequenceRuleMode,
  CustomFilterPreset,
  FilterState,
  InfoColumnMeta,
  InheritanceModel,
  PedSample,
  ProvenanceMode,
  SegregationApplyMode,
} from '../types/variant';
import {
  applySegregationPreset,
  createDefaultFilterState,
  FILTER_PRESETS,
} from '../lib/filters';
import { mergeFilterState } from '../lib/appConfig';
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
  customPresets?: CustomFilterPreset[];
  onSaveCustomPreset?: (preset: CustomFilterPreset) => void;
  onDeleteCustomPreset?: (id: string) => void;
  availableConsequences?: string[];
  onOpenGroupingEditor?: () => void;
}

const MODELS: InheritanceModel[] = ['dominant', 'recessive', 'denovo', 'compound_het'];
const IMPACTS = ['HIGH', 'MODERATE', 'LOW', 'MODIFIER'];
const DEFAULT_CONSEQUENCES = [
  'missense_variant',
  'splice_region_variant',
  'splice_donor_variant',
  'splice_acceptor_variant',
  'stop_gained',
  'frameshift_variant',
  'inframe_deletion',
  'inframe_insertion',
  'start_lost',
  'stop_lost',
  'synonymous_variant',
  'intron_variant',
  '5_prime_UTR_variant',
  '3_prime_UTR_variant',
  'upstream_gene_variant',
  'downstream_gene_variant',
  'greendb_enhancer',
  'greendb_promoter',
  'greendb_bivalent',
  'greendb_silencer',
  'greendb_insulator',
];
const CONSEQUENCE_OPS: ConsequenceInfoOperator[] = ['>', '>=', '<', '<=', '==', '!=', 'contains'];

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
  customPresets = [],
  onSaveCustomPreset,
  onDeleteCustomPreset,
  availableConsequences = [],
  onOpenGroupingEditor,
}) => {
  const [selectedPreset, setSelectedPreset] = useState('default');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetDesc, setNewPresetDesc] = useState('');
  const [ruleConseqSearch, setRuleConseqSearch] = useState<Record<string, string>>({});

  const consequenceOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CONSEQUENCES);
    availableConsequences.forEach((c) => {
      if (c.trim()) set.add(c.trim());
    });
    return [...set].sort();
  }, [availableConsequences]);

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
      onChange(mergeFilterState(parsed));
      setJsonError(null);
    } catch {
      setJsonError('Invalid filter settings JSON file.');
    }
    e.target.value = '';
  };

  const handleApplyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const builtIn = FILTER_PRESETS.find((x) => x.id === presetId);
    if (builtIn) {
      onChange(builtIn.apply(filter));
      return;
    }
    const custom = customPresets.find((x) => x.id === presetId);
    if (custom) {
      onChange({
        ...mergeFilterState(custom.filter),
        familyId: filter.familyId,
      });
    }
  };

  const handleCreateCustomPreset = () => {
    const label = newPresetLabel.trim();
    if (!label || !onSaveCustomPreset) return;
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const id = `custom_${slug || Date.now()}`;
    const { familyId: _omitFamily, ...filterSnapshot } = filter;
    onSaveCustomPreset({
      id,
      label,
      description: newPresetDesc.trim() || undefined,
      filter: filterSnapshot,
    });
    setSelectedPreset(id);
    setNewPresetLabel('');
    setNewPresetDesc('');
    setShowPresetForm(false);
  };

  const addConsequenceRule = () => {
    const ruleId = `crule_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const defaultCol = infoColumns[0]?.label ?? '';
    const nextRule: ConsequenceInfoRule = {
      id: ruleId,
      enabled: true,
      consequences: ['missense_variant'],
      conditionLogic: 'AND',
      conditions: [
        {
          id: `${ruleId}_c1`,
          infoColumn: defaultCol,
          op: '>=',
          value: '',
          includeMissing: false,
        },
      ],
    };
    onChange({
      ...filter,
      consequenceInfoRules: [...filter.consequenceInfoRules, nextRule],
    });
  };

  const updateConsequenceRule = (ruleId: string, updater: (r: ConsequenceInfoRule) => ConsequenceInfoRule) => {
    onChange({
      ...filter,
      consequenceInfoRules: filter.consequenceInfoRules.map((r) => (r.id === ruleId ? updater(r) : r)),
    });
  };

  const removeConsequenceRule = (ruleId: string) => {
    onChange({
      ...filter,
      consequenceInfoRules: filter.consequenceInfoRules.filter((r) => r.id !== ruleId),
    });
  };

  const addRuleCondition = (ruleId: string) => {
    const defaultCol = infoColumns[0]?.label ?? '';
    const newCond: ConsequenceInfoCondition = {
      id: `cond_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      infoColumn: defaultCol,
      op: '>=',
      value: '',
      includeMissing: false,
    };
    updateConsequenceRule(ruleId, (r) => ({ ...r, conditions: [...r.conditions, newCond] }));
  };

  const isSelectedCustomPreset = customPresets.some((p) => p.id === selectedPreset);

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
        <div className="group-header-row">
          <label htmlFor="filter-preset-select">Preset</label>
          {onSaveCustomPreset && (
            <button
              type="button"
              className="btn-xs"
              data-testid="toggle-create-preset-btn"
              onClick={() => setShowPresetForm((v) => !v)}
            >
              {showPresetForm ? 'Cancel' : '+ Save Preset'}
            </button>
          )}
        </div>
        <select
          id="filter-preset-select"
          data-testid="filter-preset-select"
          value={selectedPreset}
          onChange={(e) => handleApplyPreset(e.target.value)}
        >
          <optgroup label="Built-in Presets">
            {FILTER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </optgroup>
          {customPresets.length > 0 && (
            <optgroup label="Custom Presets">
              {customPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  ★ {p.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        {isSelectedCustomPreset && onDeleteCustomPreset && (
          <div className="btn-row-tight mt-xs">
            <button
              type="button"
              className="btn-xs"
              data-testid="delete-custom-preset-btn"
              onClick={() => {
                onDeleteCustomPreset(selectedPreset);
                setSelectedPreset('default');
              }}
            >
              Delete Selected Preset
            </button>
          </div>
        )}

        {showPresetForm && onSaveCustomPreset && (
          <div className="preset-creator mt-xs" data-testid="custom-preset-form">
            <input
              type="text"
              data-testid="custom-preset-name-input"
              value={newPresetLabel}
              onChange={(e) => setNewPresetLabel(e.target.value)}
              placeholder="Preset name (e.g. Missense CADD>20 + Splice)"
            />
            <input
              type="text"
              className="mt-xs"
              data-testid="custom-preset-desc-input"
              value={newPresetDesc}
              onChange={(e) => setNewPresetDesc(e.target.value)}
              placeholder="Optional description..."
            />
            <button
              type="button"
              className="btn-primary btn-xs mt-xs"
              data-testid="save-custom-preset-btn"
              disabled={!newPresetLabel.trim()}
              onClick={handleCreateCustomPreset}
            >
              Save Current Filters as Preset
            </button>
          </div>
        )}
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
        <div className="group-header-row">
          <label htmlFor="provenance-mode-select">Link Provenance &amp; Gene Region</label>
          {onOpenGroupingEditor && (
            <button
              type="button"
              className="btn-xs"
              data-testid="sidebar-open-grouping-btn"
              onClick={onOpenGroupingEditor}
            >
              Adjust Groups
            </button>
          )}
        </div>
        <select
          id="provenance-mode-select"
          data-testid="provenance-mode-select"
          value={filter.provenanceMode}
          onChange={(e) =>
            onChange({ ...filter, provenanceMode: e.target.value as ProvenanceMode })
          }
        >
          <option value="all">All Links (Coding + Exonic + Genic + Regulatory + Flanking)</option>
          <option value="coding">Coding Only (CDS &amp; Splice)</option>
          <option value="exonic">Exonic (Coding + UTR / ncRNA Exons)</option>
          <option value="genic">Genic (Exonic + Intronic)</option>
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

      <details
        className="filter-group"
        open={filter.consequenceInfoRules.length > 0}
        data-testid="consequence-info-rules-section"
      >
        <summary className="group-label">
          Consequence-Specific INFO Rules ({filter.consequenceInfoRules.length})
        </summary>
        <p className="muted-small mt-xs">
          Combine separate INFO thresholds per consequence (e.g. missense with CADD &gt; 20 +
          splice_region with spliceAI &gt;= 0.5).
        </p>
        <label className="mt-xs" htmlFor="consequence-rule-mode-select">
          Rule Combination Mode
        </label>
        <select
          id="consequence-rule-mode-select"
          data-testid="consequence-rule-mode-select"
          value={filter.consequenceRuleMode}
          onChange={(e) =>
            onChange({
              ...filter,
              consequenceRuleMode: e.target.value as ConsequenceRuleMode,
            })
          }
        >
          <option value="include_matching">Keep only variants matching a rule (Union / OR)</option>
          <option value="gate_by_consequence">
            Gate matching consequences; keep other consequences
          </option>
        </select>

        <datalist id="consequence-terms-datalist">
          {consequenceOptions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <datalist id="info-fields-datalist">
          {infoColumns.map((c) => (
            <option key={c.name} value={c.label} />
          ))}
        </datalist>

        <div className="consequence-rules-list mt-xs">
          {filter.consequenceInfoRules.map((rule, rIdx) => {
            const csqFilter = (ruleConseqSearch[rule.id] ?? '').trim().toLowerCase();
            const filteredCsqOptions = csqFilter
              ? consequenceOptions.filter((c) => c.toLowerCase().includes(csqFilter))
              : consequenceOptions;
            const logic = rule.conditionLogic ?? 'AND';
            return (
              <div
                key={rule.id}
                className="consequence-rule-card"
                data-testid={`consequence-rule-${rIdx}`}
              >
                <div className="group-header-row">
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        updateConsequenceRule(rule.id, (r) => ({ ...r, enabled: e.target.checked }))
                      }
                    />
                    <strong>Rule #{rIdx + 1}</strong>
                  </label>
                  <button
                    type="button"
                    className="btn-xs"
                    onClick={() => removeConsequenceRule(rule.id)}
                  >
                    Remove
                  </button>
                </div>

                <div className="mt-xs">
                  <span className="muted-small">
                    Selected Consequences ({rule.consequences.length}):
                  </span>
                  <div className="conseq-chip-row mt-xs" data-testid={`consequence-rule-chips-${rIdx}`}>
                    {rule.consequences.length === 0 ? (
                      <span className="muted-small">Any consequence</span>
                    ) : (
                      rule.consequences.map((csq) => (
                        <span key={csq} className="conseq-chip">
                          {csq}
                          <button
                            type="button"
                            className="chip-close"
                            aria-label={`Remove consequence ${csq}`}
                            onClick={() =>
                              updateConsequenceRule(rule.id, (r) => ({
                                ...r,
                                consequences: r.consequences.filter((x) => x !== csq),
                              }))
                            }
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  <div className="btn-row-tight mt-xs">
                    <input
                      type="text"
                      data-testid={`consequence-rule-csq-${rIdx}`}
                      aria-label={`Search or add consequences for rule ${rIdx + 1}`}
                      value={ruleConseqSearch[rule.id] ?? ''}
                      onChange={(e) =>
                        setRuleConseqSearch((prev) => ({ ...prev, [rule.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const raw = (ruleConseqSearch[rule.id] ?? '').trim();
                          if (!raw) return;
                          const toAdd = raw
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          updateConsequenceRule(rule.id, (r) => ({
                            ...r,
                            consequences: [...new Set([...r.consequences, ...toAdd])],
                          }));
                          setRuleConseqSearch((prev) => ({ ...prev, [rule.id]: '' }));
                        }
                      }}
                      placeholder="Filter / add consequence..."
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    <button
                      type="button"
                      className="btn-xs"
                      data-testid={`consequence-rule-add-csq-${rIdx}`}
                      onClick={() => {
                        const raw = (ruleConseqSearch[rule.id] ?? '').trim();
                        if (!raw) return;
                        const toAdd = raw
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        updateConsequenceRule(rule.id, (r) => ({
                          ...r,
                          consequences: [...new Set([...r.consequences, ...toAdd])],
                        }));
                        setRuleConseqSearch((prev) => ({ ...prev, [rule.id]: '' }));
                      }}
                    >
                      Add
                    </button>
                  </div>

                  <div
                    className="conseq-multi-picker mt-xs"
                    data-testid={`consequence-rule-picker-${rIdx}`}
                    role="group"
                    aria-label={`Select multiple consequences for rule ${rIdx + 1}`}
                  >
                    {filteredCsqOptions.map((csq) => {
                      const checked = rule.consequences.includes(csq);
                      return (
                        <label key={csq} className="checkbox-inline conseq-option">
                          <input
                            type="checkbox"
                            data-testid={`consequence-opt-${rIdx}-${csq}`}
                            checked={checked}
                            onChange={() =>
                              updateConsequenceRule(rule.id, (r) => ({
                                ...r,
                                consequences: checked
                                  ? r.consequences.filter((x) => x !== csq)
                                  : [...r.consequences, csq],
                              }))
                            }
                          />
                          <span>{csq}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <label className="mt-xs" htmlFor={`rule-logic-${rule.id}`}>
                  INFO Condition Logic (within this consequence group)
                </label>
                <select
                  id={`rule-logic-${rule.id}`}
                  data-testid={`consequence-rule-logic-${rIdx}`}
                  value={logic}
                  onChange={(e) =>
                    updateConsequenceRule(rule.id, (r) => ({
                      ...r,
                      conditionLogic: e.target.value as 'AND' | 'OR',
                    }))
                  }
                >
                  <option value="AND">ALL conditions must match (AND)</option>
                  <option value="OR">ANY condition can match (OR)</option>
                </select>

                {rule.conditions.map((cond, cIdx) => (
                  <div key={cond.id} className="rule-cond-block mt-xs">
                    <input
                      type="text"
                      list="info-fields-datalist"
                      data-testid={`consequence-rule-col-${rIdx}-${cIdx}`}
                      aria-label={`Rule ${rIdx + 1} condition ${cIdx + 1} INFO column`}
                      value={cond.infoColumn}
                      onChange={(e) =>
                        updateConsequenceRule(rule.id, (r) => ({
                          ...r,
                          conditions: r.conditions.map((c) =>
                            c.id === cond.id ? { ...c, infoColumn: e.target.value } : c
                          ),
                        }))
                      }
                      placeholder="INFO column (e.g. cadd_phred)"
                    />
                    <div className="two-col mt-xs">
                      <select
                        data-testid={`consequence-rule-op-${rIdx}-${cIdx}`}
                        aria-label={`Rule ${rIdx + 1} condition ${cIdx + 1} operator`}
                        value={cond.op}
                        onChange={(e) =>
                          updateConsequenceRule(rule.id, (r) => ({
                            ...r,
                            conditions: r.conditions.map((c) =>
                              c.id === cond.id
                                ? { ...c, op: e.target.value as ConsequenceInfoOperator }
                                : c
                            ),
                          }))
                        }
                      >
                        {CONSEQUENCE_OPS.map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        data-testid={`consequence-rule-val-${rIdx}-${cIdx}`}
                        aria-label={`Rule ${rIdx + 1} condition ${cIdx + 1} value`}
                        value={cond.value}
                        onChange={(e) =>
                          updateConsequenceRule(rule.id, (r) => ({
                            ...r,
                            conditions: r.conditions.map((c) =>
                              c.id === cond.id ? { ...c, value: e.target.value } : c
                            ),
                          }))
                        }
                        placeholder="Value (e.g. 20)"
                      />
                    </div>
                    <div className="group-header-row mt-xs">
                      <label className="checkbox-inline">
                        <input
                          type="checkbox"
                          checked={cond.includeMissing}
                          onChange={(e) =>
                            updateConsequenceRule(rule.id, (r) => ({
                              ...r,
                              conditions: r.conditions.map((c) =>
                                c.id === cond.id ? { ...c, includeMissing: e.target.checked } : c
                              ),
                            }))
                          }
                        />
                        Include missing
                      </label>
                      {rule.conditions.length > 1 && (
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() =>
                            updateConsequenceRule(rule.id, (r) => ({
                              ...r,
                              conditions: r.conditions.filter((c) => c.id !== cond.id),
                            }))
                          }
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-xs mt-xs"
                  data-testid={`consequence-rule-add-cond-${rIdx}`}
                  onClick={() => addRuleCondition(rule.id)}
                >
                  + Add {logic} Condition
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="btn-secondary btn-xs mt-xs"
          data-testid="add-consequence-rule-btn"
          onClick={addConsequenceRule}
        >
          + Add Consequence INFO Rule
        </button>
      </details>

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
                'rarefind_explorer_filters.json',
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
