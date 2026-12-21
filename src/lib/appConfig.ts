import {
  AfFieldConfig,
  AppSessionConfig,
  CarrierCountRule,
  ConsequenceGroupingConfig,
  ConsequenceInfoCondition,
  ConsequenceInfoOperator,
  ConsequenceInfoRule,
  CustomFilterPreset,
  FilterState,
  InfoColumnMeta,
  SegregationConfig,
} from '../types/variant';
import {
  isDefaultConsequenceGrouping,
  sanitizeConsequenceGrouping,
} from './consequenceGrouping';
import { createDefaultFilterState } from './filters';

export const DEFAULT_AF_CONFIG: AfFieldConfig = {
  cohortAfField: 'AF',
  populationAfField: 'gnomad_af',
};

const CUSTOM_PRESETS_STORAGE_KEY = 'rarefind_explorer_custom_presets_v1';
const AF_CONFIG_STORAGE_KEY = 'rarefind_explorer_af_config_v1';

const VALID_CONSEQUENCE_OPS: ConsequenceInfoOperator[] = [
  '>',
  '>=',
  '<',
  '<=',
  '==',
  '!=',
  'contains',
];

function mergeCarrierRule(fallback: CarrierCountRule, raw: unknown): CarrierCountRule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  const r = raw as Partial<CarrierCountRule>;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : fallback.enabled,
    op: r.op === '>=' || r.op === '<=' || r.op === '==' ? r.op : fallback.op,
    value: typeof r.value === 'number' && Number.isFinite(r.value) ? r.value : fallback.value,
  };
}

export function sanitizeConsequenceInfoRules(raw: unknown): ConsequenceInfoRule[] {
  if (!Array.isArray(raw)) return [];
  const out: ConsequenceInfoRule[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Partial<ConsequenceInfoRule>;
    const consequences = Array.isArray(r.consequences)
      ? r.consequences.map((c) => String(c).trim()).filter(Boolean)
      : [];
    const conditions: ConsequenceInfoCondition[] = [];
    if (Array.isArray(r.conditions)) {
      for (let j = 0; j < r.conditions.length; j++) {
        const c = r.conditions[j] as Partial<ConsequenceInfoCondition> | null;
        if (!c || typeof c !== 'object') continue;
        const op = VALID_CONSEQUENCE_OPS.includes(c.op as ConsequenceInfoOperator)
          ? (c.op as ConsequenceInfoOperator)
          : '>=';
        conditions.push({
          id: typeof c.id === 'string' && c.id.trim() ? c.id : `cond_${i}_${j}`,
          infoColumn: typeof c.infoColumn === 'string' ? c.infoColumn.trim() : '',
          op,
          value: c.value !== undefined && c.value !== null ? String(c.value) : '',
          includeMissing: typeof c.includeMissing === 'boolean' ? c.includeMissing : false,
        });
      }
    }
    out.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id : `crule_${i + 1}`,
      label: typeof r.label === 'string' ? r.label : undefined,
      enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
      consequences,
      conditionLogic: r.conditionLogic === 'OR' ? 'OR' : 'AND',
      conditions,
    });
  }
  return out;
}

export function mergeFilterState(
  raw: Partial<FilterState>,
  base?: FilterState
): FilterState {
  const defaults = base ? { ...createDefaultFilterState(), ...base } : createDefaultFilterState();
  const defaultSeg = defaults.segregation;
  const parsedSeg: Partial<SegregationConfig> =
    raw.segregation && typeof raw.segregation === 'object' && !Array.isArray(raw.segregation)
      ? raw.segregation
      : {};

  return {
    ...defaults,
    ...raw,
    inheritanceModels: Array.isArray(raw.inheritanceModels)
      ? raw.inheritanceModels
      : defaults.inheritanceModels,
    sourceTypes: Array.isArray(raw.sourceTypes) ? raw.sourceTypes : defaults.sourceTypes,
    svTypes: Array.isArray(raw.svTypes) ? raw.svTypes : defaults.svTypes,
    impacts: Array.isArray(raw.impacts) ? raw.impacts : defaults.impacts,
    linkSources: Array.isArray(raw.linkSources) ? raw.linkSources : defaults.linkSources,
    infoFilters:
      raw.infoFilters && typeof raw.infoFilters === 'object' && !Array.isArray(raw.infoFilters)
        ? raw.infoFilters
        : defaults.infoFilters,
    consequenceInfoRules:
      raw.consequenceInfoRules !== undefined
        ? sanitizeConsequenceInfoRules(raw.consequenceInfoRules)
        : defaults.consequenceInfoRules,
    consequenceRuleMode:
      raw.consequenceRuleMode === 'include_matching' ||
      raw.consequenceRuleMode === 'gate_by_consequence'
        ? raw.consequenceRuleMode
        : defaults.consequenceRuleMode,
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
  };
}

export function sanitizeAfConfig(raw: unknown): AfFieldConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_AF_CONFIG };
  }
  const obj = raw as Partial<AfFieldConfig>;
  return {
    cohortAfField:
      typeof obj.cohortAfField === 'string' && obj.cohortAfField.trim()
        ? obj.cohortAfField.trim()
        : DEFAULT_AF_CONFIG.cohortAfField,
    populationAfField:
      typeof obj.populationAfField === 'string' && obj.populationAfField.trim()
        ? obj.populationAfField.trim()
        : DEFAULT_AF_CONFIG.populationAfField,
  };
}

export function sanitizeCustomPresets(raw: unknown): CustomFilterPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomFilterPreset[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const p = item as Partial<CustomFilterPreset>;
    const label = typeof p.label === 'string' ? p.label.trim() : '';
    if (!label) continue;
    const idBase =
      typeof p.id === 'string' && p.id.trim()
        ? p.id.trim()
        : `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    let id = idBase;
    let suffix = 2;
    while (seen.has(id)) {
      id = `${idBase}_${suffix++}`;
    }
    seen.add(id);
    const filterObj =
      p.filter && typeof p.filter === 'object' && !Array.isArray(p.filter) ? p.filter : {};
    out.push({
      id,
      label,
      description: typeof p.description === 'string' ? p.description.trim() : undefined,
      filter: filterObj,
    });
  }
  return out;
}

export interface ParsedSessionConfig {
  af: AfFieldConfig;
  presets: CustomFilterPreset[];
  defaultPresetId?: string;
  customGenes?: string[];
  activeFilter?: Partial<FilterState>;
  consequenceGrouping?: ConsequenceGroupingConfig;
}

export function parseSessionConfigObject(raw: unknown): ParsedSessionConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Configuration file must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  // Support both full AppSessionConfig and plain FilterState JSON files
  const looksLikeSessionConfig =
    'af' in obj ||
    'presets' in obj ||
    'defaultPresetId' in obj ||
    'activeFilter' in obj ||
    'customGenes' in obj ||
    'consequenceGrouping' in obj ||
    'version' in obj;

  if (!looksLikeSessionConfig) {
    return {
      af: { ...DEFAULT_AF_CONFIG },
      presets: [],
      activeFilter: obj as Partial<FilterState>,
    };
  }

  const cfg = obj as AppSessionConfig;
  const af = sanitizeAfConfig(cfg.af);
  const presets = sanitizeCustomPresets(cfg.presets);
  const defaultPresetId =
    typeof cfg.defaultPresetId === 'string' && cfg.defaultPresetId.trim()
      ? cfg.defaultPresetId.trim()
      : undefined;
  const customGenes = Array.isArray(cfg.customGenes)
    ? cfg.customGenes.map((g) => String(g).trim().toUpperCase()).filter(Boolean)
    : undefined;
  const activeFilter =
    cfg.activeFilter && typeof cfg.activeFilter === 'object' && !Array.isArray(cfg.activeFilter)
      ? cfg.activeFilter
      : undefined;
  const consequenceGrouping =
    cfg.consequenceGrouping &&
    typeof cfg.consequenceGrouping === 'object' &&
    !Array.isArray(cfg.consequenceGrouping)
      ? sanitizeConsequenceGrouping(cfg.consequenceGrouping)
      : undefined;

  return {
    af,
    presets,
    defaultPresetId,
    customGenes,
    activeFilter,
    consequenceGrouping,
  };
}

export function parseSessionConfigJson(text: string): ParsedSessionConfig {
  const parsed = JSON.parse(text) as unknown;
  return parseSessionConfigObject(parsed);
}

export function serializeSessionConfigJson(params: {
  af: AfFieldConfig;
  presets: CustomFilterPreset[];
  defaultPresetId?: string;
  customGenes?: Set<string>;
  activeFilter?: FilterState;
  consequenceGrouping?: ConsequenceGroupingConfig;
}): string {
  const payload: AppSessionConfig = {
    version: '1.0',
    af: {
      cohortAfField: params.af.cohortAfField,
      populationAfField: params.af.populationAfField,
    },
    ...(params.defaultPresetId ? { defaultPresetId: params.defaultPresetId } : {}),
    presets: params.presets,
    ...(params.customGenes && params.customGenes.size > 0
      ? { customGenes: [...params.customGenes].sort() }
      : {}),
    ...(params.consequenceGrouping && !isDefaultConsequenceGrouping(params.consequenceGrouping)
      ? { consequenceGrouping: params.consequenceGrouping }
      : {}),
    ...(params.activeFilter ? { activeFilter: params.activeFilter } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Resolve a user-configured INFO field name (e.g. "AF", "info_AF", "gnomad_af", "info_gnomad_af")
 * against the loaded Parquet infoColumns metadata (case-insensitive).
 */
export function resolveInfoColumnKey(
  infoColumns: InfoColumnMeta[],
  configuredField: string,
  requireNumeric = false
): InfoColumnMeta | null {
  const trimmed = configuredField.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const bare = lower.startsWith('info_') ? lower.slice(5) : lower;
  const prefixed = `info_${bare}`;

  // Prefer exact match first, then case-insensitive bare/prefixed match
  for (const col of infoColumns) {
    if (requireNumeric && col.kind !== 'number') continue;
    if (col.name === trimmed || col.label === trimmed) return col;
  }
  for (const col of infoColumns) {
    if (requireNumeric && col.kind !== 'number') continue;
    const cn = col.name.toLowerCase();
    const cl = col.label.toLowerCase();
    if (cn === lower || cn === prefixed || cl === bare || cl === lower) {
      return col;
    }
  }
  return null;
}

export function saveCustomPresetsToStorage(presets: CustomFilterPreset[]): void {
  try {
    localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage errors
  }
}

export function loadCustomPresetsFromStorage(): CustomFilterPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomPresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveAfConfigToStorage(af: AfFieldConfig): void {
  try {
    localStorage.setItem(AF_CONFIG_STORAGE_KEY, JSON.stringify(af));
  } catch {
    // Ignore storage errors
  }
}

export function loadAfConfigFromStorage(): AfFieldConfig {
  try {
    const raw = localStorage.getItem(AF_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AF_CONFIG };
    return sanitizeAfConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AF_CONFIG };
  }
}
