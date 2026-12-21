import {
  BedInterval,
  CarrierCountRule,
  ConsequenceInfoCondition,
  ConsequenceInfoRule,
  ConsequenceRuleMode,
  CountOperator,
  DynamicInfoFilter,
  FilterState,
  FunnelStage,
  GadoTableData,
  PedSample,
  RohRegion,
  SegregationConfig,
  VariantRow,
} from '../types/variant';
import { classifyZygosity, genotypeToDosageCode, normalizeChromName } from './genotypes';
import { matchGadoForRow } from './gado';
import {
  buildIntervalIndex,
  IntervalIndex,
  variantOverlapsIndexedIntervals,
} from './roh';

const LAST_FILTERS_STORAGE_KEY = 'rarefind_explorer_last_filters_v1';

export function createDefaultSegregationConfig(): SegregationConfig {
  return {
    applyMode: 'off',
    preset: 'free',
    homAffected: { enabled: false, op: '>=', value: 1 },
    homUnaffected: { enabled: false, op: '==', value: 0 },
    hetAffected: { enabled: false, op: '>=', value: 1 },
    hetUnaffected: { enabled: false, op: '==', value: 0 },
    comphetAffected: { enabled: false, op: '>=', value: 1 },
    dnmAffected: { enabled: false, op: '>=', value: 1 },
    sampleGenotypes: {},
  };
}

export function createDefaultFilterState(): FilterState {
  return {
    familyId: 'ALL',
    searchText: '',
    geneSearch: '',
    geneListMode: 'all',
    chromRegion: '',
    sourceTypes: ['small', 'sv'],
    svTypes: [],
    inheritanceModels: [],
    inheritanceMode: 'ANY',
    provenanceMode: 'all',
    linkSources: [],
    impacts: [],
    consequenceQuery: '',
    clinvarQuery: '',
    gqTarget: 'AFFECTED',
    minProbandGq: '',
    excludeSvFromGq: true,
    minProbandDp: '',
    minProbandAb: '',
    maxProbandAb: '',
    minQual: '',
    filterStatusPassOnly: false,
    minGadoZscore: '',
    maxGadoRank: '',
    minGadoPercentile: '',
    includeUnmatchedGado: true,
    rohOnly: false,
    minRohKb: 0,
    rohSample: 'AUTO',
    customBedOnly: false,
    segregation: createDefaultSegregationConfig(),
    infoFilters: {},
    consequenceInfoRules: [],
    consequenceRuleMode: 'include_matching',
    logicMode: 'AND',
  };
}

export interface FilterPreset {
  id: string;
  label: string;
  description: string;
  apply: (base: FilterState) => FilterState;
}

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'default',
    label: 'Reset / All Candidates',
    description: 'Clear all active filters and show all loaded candidate rows.',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
    }),
  },
  {
    id: 'lof_strict',
    label: 'LoF Strict (HIGH Impact)',
    description: 'HIGH impact coding/exonic or SV variants with proband GQ >= 20 (SVs exempt).',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      impacts: ['HIGH'],
      minProbandGq: '20',
      excludeSvFromGq: true,
    }),
  },
  {
    id: 'protein_altering_rare',
    label: 'Protein-Altering (HIGH + MODERATE)',
    description: 'HIGH or MODERATE impact variants across all inheritance models.',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      impacts: ['HIGH', 'MODERATE'],
    }),
  },
  {
    id: 'denovo_highconf',
    label: 'De Novo High-Confidence',
    description: 'De novo candidates with proband GQ >= 30, DP >= 10, AB 0.30..0.70.',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      inheritanceModels: ['denovo'],
      minProbandGq: '30',
      minProbandDp: '10',
      minProbandAb: '0.3',
      maxProbandAb: '0.7',
      excludeSvFromGq: true,
    }),
  },
  {
    id: 'recessive_strict',
    label: 'Recessive / Homozygous',
    description: 'Recessive model candidates with segregation preset perfect_recessive.',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      inheritanceModels: ['recessive'],
      segregation: applySegregationPreset(createDefaultSegregationConfig(), 'perfect_recessive'),
    }),
  },
  {
    id: 'regulatory_closest',
    label: 'Regulatory — Closest Gene Only',
    description: 'Variants linked to regulatory regions via closestGene_symbol (is_closest_gene = true).',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      provenanceMode: 'regulatory_closest',
    }),
  },
  {
    id: 'regulatory_controlled',
    label: 'Regulatory — Controlled Gene Only',
    description: 'Variants linked to regulatory regions via controlled_genes (is_controlled_gene = true).',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      provenanceMode: 'regulatory_controlled',
    }),
  },
  {
    id: 'sv_rare',
    label: 'Structural Variants (SV)',
    description: 'Structural variants only across all inheritance models.',
    apply: (base) => ({
      ...createDefaultFilterState(),
      familyId: base.familyId,
      sourceTypes: ['sv'],
    }),
  },
];

export function applySegregationPreset(
  current: SegregationConfig,
  preset: string
): SegregationConfig {
  const base: SegregationConfig = {
    ...current,
    preset,
    homAffected: { enabled: false, op: '>=', value: 1 },
    homUnaffected: { enabled: false, op: '==', value: 0 },
    hetAffected: { enabled: false, op: '>=', value: 1 },
    hetUnaffected: { enabled: false, op: '==', value: 0 },
    comphetAffected: { enabled: false, op: '>=', value: 1 },
    dnmAffected: { enabled: false, op: '>=', value: 1 },
  };
  switch (preset) {
    case 'perfect_recessive':
      return {
        ...base,
        applyMode: 'segregation_only',
        homAffected: { enabled: true, op: '>=', value: 1 },
        homUnaffected: { enabled: true, op: '==', value: 0 },
        hetAffected: { enabled: true, op: '==', value: 0 },
      };
    case 'perfect_dominant':
      return {
        ...base,
        applyMode: 'segregation_only',
        hetAffected: { enabled: true, op: '>=', value: 1 },
        hetUnaffected: { enabled: true, op: '==', value: 0 },
        homUnaffected: { enabled: true, op: '==', value: 0 },
      };
    case 'dnm_permissive':
      return {
        ...base,
        applyMode: 'segregation_only',
        dnmAffected: { enabled: true, op: '>=', value: 1 },
        hetUnaffected: { enabled: true, op: '==', value: 0 },
      };
    case 'dnm_highconf':
      return {
        ...base,
        applyMode: 'segregation_only',
        dnmAffected: { enabled: true, op: '>=', value: 1 },
        hetUnaffected: { enabled: true, op: '==', value: 0 },
        homUnaffected: { enabled: true, op: '==', value: 0 },
      };
    default:
      return { ...base, applyMode: 'off' };
  }
}

function compareOp(actual: number, op: CountOperator, expected: number): boolean {
  if (op === '>=') return actual >= expected;
  if (op === '<=') return actual <= expected;
  return actual === expected;
}

function parseNumericThreshold(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function parseRegionQuery(
  raw: string
): { chrom: string; start?: number; end?: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^([A-Za-z0-9_.-]+)(?::(\d[\d,]*)(?:-(\d[\d,]*))?)?$/);
  if (!match) return { chrom: trimmed };
  const chrom = match[1];
  const start = match[2] ? Number(match[2].replace(/,/g, '')) : undefined;
  const end = match[3] ? Number(match[3].replace(/,/g, '')) : start;
  return { chrom, start, end };
}

export function evaluateProvenance(row: VariantRow, filter: FilterState): boolean {
  if (filter.linkSources.length > 0 && !filter.linkSources.includes(row.link_source)) {
    return false;
  }
  const ls = row.link_source;
  const isCoding = ls === 'coding' || ls.startsWith('coding+');
  const isExonic = isCoding || ls === 'exonic' || ls.startsWith('exonic+');
  const isGenic = isExonic || ls === 'genic' || ls.startsWith('genic+');
  switch (filter.provenanceMode) {
    case 'all':
      return true;
    case 'coding':
      return isCoding;
    case 'exonic':
      return isExonic;
    case 'genic':
      return isGenic;
    case 'regulatory_any':
      return row.is_closest_gene || row.is_controlled_gene || ls.includes('regulatory');
    case 'regulatory_closest':
      return row.is_closest_gene;
    case 'regulatory_controlled':
      return row.is_controlled_gene;
    case 'regulatory_both':
      return row.is_closest_gene && row.is_controlled_gene;
  }
}

export function evaluateInheritance(row: VariantRow, filter: FilterState): boolean {
  const selected = filter.inheritanceModels;
  if (selected.length === 0) return true;
  if (filter.inheritanceMode === 'ANY') {
    return selected.some((m) => row.modelsList.includes(m));
  }
  if (filter.inheritanceMode === 'ALL') {
    return selected.every((m) => row.modelsList.includes(m));
  }
  // EXACT
  return (
    selected.length === row.modelsList.length &&
    selected.every((m) => row.modelsList.includes(m))
  );
}

export function evaluateGqFilter(
  row: VariantRow,
  filter: FilterState,
  pedigreeByFamily: Map<string, PedSample[]>
): boolean {
  const minGq = parseNumericThreshold(filter.minProbandGq);
  const minDp = parseNumericThreshold(filter.minProbandDp);
  const minAb = parseNumericThreshold(filter.minProbandAb);
  const maxAb = parseNumericThreshold(filter.maxProbandAb);

  if (minGq !== null) {
    if (!(filter.excludeSvFromGq && row.source_type === 'sv')) {
      const famPed = pedigreeByFamily.get(row.family_id) ?? [];
      if (filter.gqTarget === 'AFFECTED') {
        const affected = famPed.filter((p) => p.phenotype === 2);
        if (affected.length > 0) {
          const hasGenotypesMap = Object.keys(row.genotypesBySample).length > 0;
          const allOk = affected.every((p) => {
            const gq = hasGenotypesMap ? row.genotypesBySample[p.iid]?.gq : row.proband_gq;
            return gq !== null && gq !== undefined && gq >= minGq;
          });
          if (!allOk) return false;
        } else if (row.proband_gq === null || row.proband_gq < minGq) {
          return false;
        }
      } else if (filter.gqTarget === 'ALL') {
        const entries = Object.values(row.genotypesBySample);
        if (entries.length === 0) {
          if (row.proband_gq === null || row.proband_gq < minGq) return false;
        } else if (entries.some((g) => g.gq === undefined || g.gq === null || g.gq < minGq)) {
          return false;
        }
      } else {
        // ANY
        const entries = Object.values(row.genotypesBySample);
        const anyPass =
          (row.proband_gq !== null && row.proband_gq >= minGq) ||
          entries.some((g) => g.gq !== undefined && g.gq >= minGq);
        if (!anyPass) return false;
      }
    }
  }

  if (minDp !== null && (row.proband_dp === null || row.proband_dp < minDp)) return false;
  if (minAb !== null && (row.proband_ab === null || row.proband_ab < minAb)) return false;
  if (maxAb !== null && (row.proband_ab === null || row.proband_ab > maxAb)) return false;
  return true;
}

export function evaluateDynamicInfoFilter(
  row: VariantRow,
  colName: string,
  rule: DynamicInfoFilter
): boolean {
  const rawVal = row.infoColumns[colName];
  const minVal = parseNumericThreshold(rule.min);
  const maxVal = parseNumericThreshold(rule.max);
  const textQ = rule.text.trim().toLowerCase();
  const hasNumericConstraint = minVal !== null || maxVal !== null;
  const hasBoolConstraint = rule.boolValue !== 'any';
  const hasTextConstraint = textQ.length > 0;

  if (!hasNumericConstraint && !hasBoolConstraint && !hasTextConstraint) {
    return true;
  }

  if (
    rawVal === null ||
    rawVal === undefined ||
    (typeof rawVal === 'string' && rawVal.trim() === '')
  ) {
    return rule.includeMissing;
  }

  if (hasNumericConstraint) {
    if (typeof rawVal === 'boolean') return rule.includeMissing;
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal);
    if (!Number.isFinite(num)) return rule.includeMissing;
    if (minVal !== null && num < minVal) return false;
    if (maxVal !== null && num > maxVal) return false;
  }

  if (hasBoolConstraint) {
    const boolVal =
      typeof rawVal === 'boolean' ? rawVal : String(rawVal).toLowerCase() === 'true';
    if (rule.boolValue === 'true' && !boolVal) return false;
    if (rule.boolValue === 'false' && boolVal) return false;
  }

  if (hasTextConstraint) {
    const str = String(rawVal).toLowerCase();
    if (!str.includes(textQ)) return false;
  }

  return true;
}

function resolveRowInfoValue(row: VariantRow, configuredField: string): unknown {
  const trimmed = configuredField.trim();
  if (!trimmed) return undefined;
  if (trimmed in row.infoColumns) return row.infoColumns[trimmed];
  const bare = trimmed.toLowerCase().startsWith('info_') ? trimmed.slice(5) : trimmed;
  const prefixed = `info_${bare}`;
  if (prefixed in row.infoColumns) return row.infoColumns[prefixed];
  const lower = trimmed.toLowerCase();
  const lowerBare = bare.toLowerCase();
  const lowerPrefixed = `info_${lowerBare}`;
  for (const [k, v] of Object.entries(row.infoColumns)) {
    const kl = k.toLowerCase();
    if (kl === lower || kl === lowerPrefixed || kl === lowerBare) {
      return v;
    }
  }
  if (trimmed in row.infoMap) return row.infoMap[trimmed];
  if (bare in row.infoMap) return row.infoMap[bare];
  for (const [k, v] of Object.entries(row.infoMap)) {
    if (k.toLowerCase() === lowerBare) return v;
  }
  return undefined;
}

export function evaluateConsequenceInfoCondition(
  row: VariantRow,
  cond: ConsequenceInfoCondition
): boolean {
  const field = cond.infoColumn.trim();
  const expectedRaw = cond.value.trim();
  if (!field || !expectedRaw) return true;

  const rawVal = resolveRowInfoValue(row, field);
  if (
    rawVal === null ||
    rawVal === undefined ||
    (typeof rawVal === 'string' && rawVal.trim() === '')
  ) {
    return cond.includeMissing;
  }

  if (cond.op === 'contains') {
    return String(rawVal).toLowerCase().includes(expectedRaw.toLowerCase());
  }

  const expectedNum = Number(expectedRaw);
  const actualNum =
    typeof rawVal === 'number'
      ? rawVal
      : typeof rawVal === 'boolean'
        ? Number.NaN
        : Number(rawVal);

  if (cond.op === '>' || cond.op === '>=' || cond.op === '<' || cond.op === '<=') {
    if (!Number.isFinite(expectedNum) || !Number.isFinite(actualNum)) {
      return cond.includeMissing;
    }
    if (cond.op === '>') return actualNum > expectedNum;
    if (cond.op === '>=') return actualNum >= expectedNum;
    if (cond.op === '<') return actualNum < expectedNum;
    return actualNum <= expectedNum;
  }

  // == or !=
  if (Number.isFinite(expectedNum) && Number.isFinite(actualNum)) {
    return cond.op === '==' ? actualNum === expectedNum : actualNum !== expectedNum;
  }
  const actualStr = String(rawVal).trim().toLowerCase();
  const expectedStr = expectedRaw.toLowerCase();
  return cond.op === '==' ? actualStr === expectedStr : actualStr !== expectedStr;
}

export function rowMatchesConsequenceTerms(row: VariantRow, consequences: string[]): boolean {
  const cleanTerms = consequences.map((c) => c.trim().toLowerCase()).filter(Boolean);
  if (cleanTerms.length === 0 || cleanTerms.includes('*') || cleanTerms.includes('any')) {
    return true;
  }
  const rawCsq = (row.consequence ?? '').toLowerCase();
  if (!rawCsq) return false;
  const rowTokens = rawCsq
    .split(/[&,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return cleanTerms.some(
    (term) => rawCsq.includes(term) || rowTokens.some((tok) => tok === term || tok.includes(term))
  );
}

export function evaluateConsequenceInfoRules(
  row: VariantRow,
  rules: ConsequenceInfoRule[],
  mode: ConsequenceRuleMode = 'include_matching'
): boolean {
  const activeRules = rules.filter(
    (r) =>
      r.enabled &&
      (r.consequences.some((c) => c.trim().length > 0) ||
        r.conditions.some((c) => c.infoColumn.trim().length > 0 && c.value.trim().length > 0))
  );
  if (activeRules.length === 0) return true;

  const evalConditions = (rule: ConsequenceInfoRule): boolean => {
    const activeConds = rule.conditions.filter(
      (c) => c.infoColumn.trim().length > 0 && c.value.trim().length > 0
    );
    if (activeConds.length === 0) return true;
    if (rule.conditionLogic === 'OR') {
      return activeConds.some((cond) => evaluateConsequenceInfoCondition(row, cond));
    }
    return activeConds.every((cond) => evaluateConsequenceInfoCondition(row, cond));
  };

  if (mode === 'gate_by_consequence') {
    const targeting = activeRules.filter((r) => rowMatchesConsequenceTerms(row, r.consequences));
    if (targeting.length === 0) return true;
    return targeting.some((r) => evalConditions(r));
  }

  // Default: include_matching (union across enabled rules)
  return activeRules.some(
    (r) => rowMatchesConsequenceTerms(row, r.consequences) && evalConditions(r)
  );
}

export function evaluateVariantAttributes(row: VariantRow, filter: FilterState): boolean {
  const checks: boolean[] = [];

  const hasNonDefaultSourceFilter =
    filter.sourceTypes.length > 0 &&
    !(filter.sourceTypes.includes('small') && filter.sourceTypes.includes('sv'));
  if (hasNonDefaultSourceFilter) {
    checks.push(filter.sourceTypes.includes(row.source_type));
  }
  if (filter.svTypes.length > 0) {
    checks.push(row.sv_type !== null && filter.svTypes.includes(row.sv_type));
  }
  if (filter.impacts.length > 0) {
    checks.push(row.impact !== null && filter.impacts.includes(row.impact));
  }
  if (filter.consequenceQuery.trim()) {
    const q = filter.consequenceQuery.trim().toLowerCase();
    checks.push((row.consequence ?? '').toLowerCase().includes(q));
  }
  if (filter.clinvarQuery.trim()) {
    const q = filter.clinvarQuery.trim().toLowerCase();
    checks.push((row.clinvar_sig ?? '').toLowerCase().includes(q));
  }
  const minQual = parseNumericThreshold(filter.minQual);
  if (minQual !== null) {
    checks.push(row.qual !== null && row.qual >= minQual);
  }
  if (filter.filterStatusPassOnly) {
    checks.push(row.filter_status.toUpperCase() === 'PASS');
  }

  if (filter.provenanceMode !== 'all' || filter.linkSources.length > 0) {
    checks.push(evaluateProvenance(row, filter));
  }

  if (filter.chromRegion.trim()) {
    const parsed = parseRegionQuery(filter.chromRegion);
    if (parsed) {
      const sameChrom = normalizeChromName(row.chrom) === normalizeChromName(parsed.chrom);
      let inSpan = sameChrom;
      if (sameChrom && parsed.start !== undefined && parsed.end !== undefined) {
        inSpan = row.pos <= parsed.end && Math.max(row.pos, row.end) >= parsed.start;
      }
      checks.push(inSpan);
    }
  }

  if (filter.searchText.trim()) {
    const q = filter.searchText.trim().toLowerCase();
    const haystack = [
      row.variant_id,
      row.chrom,
      String(row.pos),
      row.gene_symbol ?? '',
      row.raw_gene_symbol ?? '',
      row.ensembl_gene_id ?? '',
      row.consequence ?? '',
      row.clinvar_sig ?? '',
      row.regulatory_region_ids ?? '',
      row.link_source,
      row.inheritance_models,
    ]
      .join(' ')
      .toLowerCase();
    checks.push(haystack.includes(q));
  }

  for (const [colName, rule] of Object.entries(filter.infoFilters)) {
    const hasConstraint =
      parseNumericThreshold(rule.min) !== null ||
      parseNumericThreshold(rule.max) !== null ||
      rule.boolValue !== 'any' ||
      rule.text.trim().length > 0;
    if (hasConstraint) {
      checks.push(evaluateDynamicInfoFilter(row, colName, rule));
    }
  }

  if (Array.isArray(filter.consequenceInfoRules) && filter.consequenceInfoRules.length > 0) {
    const hasActiveRule = filter.consequenceInfoRules.some(
      (r) =>
        r.enabled &&
        (r.consequences.some((c) => c.trim().length > 0) ||
          r.conditions.some((c) => c.infoColumn.trim().length > 0 && c.value.trim().length > 0))
    );
    if (hasActiveRule) {
      checks.push(
        evaluateConsequenceInfoRules(
          row,
          filter.consequenceInfoRules,
          filter.consequenceRuleMode ?? 'include_matching'
        )
      );
    }
  }

  if (checks.length === 0) return true;
  return filter.logicMode === 'OR' ? checks.some(Boolean) : checks.every(Boolean);
}

export function evaluateCarrierSegregation(
  row: VariantRow,
  seg: SegregationConfig,
  pedigree: PedSample[]
): boolean {
  let homAffected = 0;
  let homUnaffected = 0;
  let hetAffected = 0;
  let hetUnaffected = 0;

  for (const [iid, gtEntry] of Object.entries(row.genotypesBySample)) {
    const ped = pedigree.find((p) => p.iid === iid);
    const pheno = ped?.phenotype ?? (Object.keys(row.genotypesBySample).length === 1 ? 2 : 0);
    if (pheno === 0) continue; // ignore missing phenotype
    const z = classifyZygosity(gtEntry.gt, row.chrom, ped?.sex);
    if (z === 'hom_alt' || z === 'hemizygous') {
      if (pheno === 2) homAffected++;
      else if (pheno === 1) homUnaffected++;
    } else if (z === 'het') {
      if (pheno === 2) hetAffected++;
      else if (pheno === 1) hetUnaffected++;
    }
  }

  const comphetAffected = row.is_compound_het ? Math.max(1, hetAffected) : 0;
  const dnmAffected = row.is_denovo ? Math.max(1, hetAffected) : 0;

  const check = (rule: CarrierCountRule, actual: number) =>
    !rule.enabled || compareOp(actual, rule.op, rule.value);

  return (
    check(seg.homAffected, homAffected) &&
    check(seg.homUnaffected, homUnaffected) &&
    check(seg.hetAffected, hetAffected) &&
    check(seg.hetUnaffected, hetUnaffected) &&
    check(seg.comphetAffected, comphetAffected) &&
    check(seg.dnmAffected, dnmAffected)
  );
}

export function evaluateSampleGenotypeMatrix(
  row: VariantRow,
  seg: SegregationConfig,
  pedigree: PedSample[]
): boolean {
  const entries = Object.entries(seg.sampleGenotypes);
  if (entries.length === 0) return true;
  for (const [iid, rule] of entries) {
    if (rule.expected === 'any') continue;
    const ped = pedigree.find((p) => p.iid === iid);
    const gt = row.genotypesBySample[iid]?.gt;
    const z = classifyZygosity(gt, row.chrom, ped?.sex);
    const code = genotypeToDosageCode(z);
    if (code === 'NA') {
      if (!rule.allowNA) return false;
      continue;
    }
    if (code !== rule.expected) return false;
  }
  return true;
}

export function evaluateSegregationAndMatrix(
  row: VariantRow,
  filter: FilterState,
  pedigreeByFamily: Map<string, PedSample[]>
): boolean {
  if (!evaluateInheritance(row, filter)) return false;
  const seg = filter.segregation;
  if (seg.applyMode === 'off') return true;
  const famPed = pedigreeByFamily.get(row.family_id) ?? [];

  if (seg.applyMode === 'segregation_only') {
    return evaluateCarrierSegregation(row, seg, famPed);
  }
  if (seg.applyMode === 'genotype_only') {
    return evaluateSampleGenotypeMatrix(row, seg, famPed);
  }
  if (seg.applyMode === 'seg_or_geno') {
    return (
      evaluateCarrierSegregation(row, seg, famPed) ||
      evaluateSampleGenotypeMatrix(row, seg, famPed)
    );
  }
  return (
    evaluateCarrierSegregation(row, seg, famPed) &&
    evaluateSampleGenotypeMatrix(row, seg, famPed)
  );
}

export function evaluateGeneAndGado(
  row: VariantRow,
  filter: FilterState,
  customGenes: Set<string>,
  gadoData: GadoTableData | null
): boolean {
  if (filter.geneListMode === 'custom') {
    const sym = (row.gene_symbol ?? '').toUpperCase();
    const rawSym = (row.raw_gene_symbol ?? '').toUpperCase();
    if ((!sym || !customGenes.has(sym)) && (!rawSym || !customGenes.has(rawSym))) {
      return false;
    }
  }

  if (filter.geneSearch.trim()) {
    const tokens = filter.geneSearch
      .split(/[\s,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.length > 0) {
      const sym = (row.gene_symbol ?? '').toUpperCase();
      const rawSym = (row.raw_gene_symbol ?? '').toUpperCase();
      const ensg = (row.ensembl_gene_id ?? '').toUpperCase();
      const matched = tokens.some(
        (tok) => sym.includes(tok) || rawSym.includes(tok) || ensg.includes(tok)
      );
      if (!matched) return false;
    }
  }

  const minZ = parseNumericThreshold(filter.minGadoZscore);
  const maxRank = parseNumericThreshold(filter.maxGadoRank);
  const minPerc = parseNumericThreshold(filter.minGadoPercentile);

  if (minZ !== null || maxRank !== null || minPerc !== null) {
    const gado = matchGadoForRow(row, gadoData);
    if (!gado) return filter.includeUnmatchedGado;
    if (minZ !== null && (gado.zscore === null || gado.zscore < minZ)) return false;
    if (maxRank !== null && (gado.rank === null || gado.rank > maxRank)) return false;
    if (minPerc !== null && (gado.percentile === null || gado.percentile < minPerc)) return false;
  }

  return true;
}

export interface FilterEvaluationContext {
  pedigreeByFamily: Map<string, PedSample[]>;
  customGenes: Set<string>;
  gadoData: GadoTableData | null;
  rohIntervalsByFamily: Map<string, BedInterval[]>;
  customBedIntervals: BedInterval[];
}

function isTruthyRohVal(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'true' || lower === '1';
  }
  return false;
}

export function hasRowInfoRohFlag(row: VariantRow, minRohKb: number): boolean {
  return (
    minRohKb === 0 &&
    (isTruthyRohVal(row.infoColumns['info_roh']) ||
      isTruthyRohVal(row.infoColumns['info_ROH']) ||
      isTruthyRohVal(row.infoMap['roh']) ||
      isTruthyRohVal(row.infoMap['ROH']))
  );
}

export function filterVariants(
  rows: VariantRow[],
  filter: FilterState,
  ctx: FilterEvaluationContext
): VariantRow[] {
  const customBedIndex =
    filter.customBedOnly && ctx.customBedIntervals.length > 0
      ? buildIntervalIndex(ctx.customBedIntervals)
      : null;

  const minBp = filter.minRohKb * 1000;
  const rohIndexByFamily = new Map<string, IntervalIndex>();
  const getRohIndex = (familyId: string): IntervalIndex => {
    let cached = rohIndexByFamily.get(familyId);
    if (!cached) {
      const famRoh = resolveRohForFamily(ctx.rohIntervalsByFamily, familyId);
      const eligible = famRoh.filter((iv) => iv.end - iv.start + 1 >= minBp);
      cached = buildIntervalIndex(eligible);
      rohIndexByFamily.set(familyId, cached);
    }
    return cached;
  };

  return rows.filter((row) => {
    if (filter.familyId !== 'ALL' && row.family_id !== filter.familyId) return false;
    if (customBedIndex && !variantOverlapsIndexedIntervals(row, customBedIndex)) {
      return false;
    }
    if (filter.rohOnly) {
      if (
        !hasRowInfoRohFlag(row, filter.minRohKb) &&
        !variantOverlapsIndexedIntervals(row, getRohIndex(row.family_id))
      ) {
        return false;
      }
    }
    if (!evaluateGqFilter(row, filter, ctx.pedigreeByFamily)) return false;
    if (!evaluateVariantAttributes(row, filter)) return false;
    if (!evaluateSegregationAndMatrix(row, filter, ctx.pedigreeByFamily)) return false;
    if (!evaluateGeneAndGado(row, filter, ctx.customGenes, ctx.gadoData)) return false;
    return true;
  });
}

export function buildRohIntervalMap(
  computedRegions: RohRegion[],
  uploadedRohBed: BedInterval[],
  affectedSharedBed: BedInterval[],
  rohSample: string
): Map<string, BedInterval[]> {
  const map = new Map<string, BedInterval[]>();

  if (uploadedRohBed.length > 0) {
    let selected: BedInterval[];
    if (rohSample === 'AFFECTED_SHARED') {
      selected = affectedSharedBed;
    } else if (rohSample && rohSample !== 'AUTO') {
      const filtered = uploadedRohBed.filter((iv) => !iv.sample || iv.sample === rohSample);
      selected = filtered.length > 0 ? filtered : uploadedRohBed;
    } else {
      selected = uploadedRohBed;
    }
    // Apply across families if BED lacks family key
    map.set('*', selected);
    return map;
  }

  for (const r of computedRegions) {
    if (rohSample && rohSample !== 'AUTO' && rohSample !== 'AFFECTED_SHARED' && r.sampleId !== rohSample) {
      continue;
    }
    const list = map.get(r.familyId) ?? [];
    list.push({ chrom: r.chrom, start: r.start, end: r.end, sample: r.sampleId });
    map.set(r.familyId, list);
  }
  return map;
}

export function resolveRohForFamily(
  rohMap: Map<string, BedInterval[]>,
  familyId: string
): BedInterval[] {
  return rohMap.get(familyId) ?? rohMap.get('*') ?? [];
}

function classifyFunnelCategory(row: VariantRow): 'coding' | 'regulatory' | 'structural' {
  if (row.source_type === 'sv') return 'structural';
  const ls = row.link_source;
  const isGenic =
    ls === 'coding' ||
    ls.startsWith('coding+') ||
    ls === 'exonic' ||
    ls.startsWith('exonic+') ||
    ls === 'genic' ||
    ls.startsWith('genic+');
  if (ls.includes('regulatory') && !isGenic) {
    return 'regulatory';
  }
  return 'coding';
}

function makeFunnelStage(stage: string, subset: VariantRow[]): FunnelStage {
  let coding = 0;
  let regulatory = 0;
  let structural = 0;
  const distinct = new Set<string>();
  for (const row of subset) {
    distinct.add(`${row.family_id}::${row.variant_id}`);
    const cat = classifyFunnelCategory(row);
    if (cat === 'structural') structural++;
    else if (cat === 'regulatory') regulatory++;
    else coding++;
  }
  return {
    stage,
    total: subset.length,
    coding,
    regulatory,
    structural,
    passedDistinctVariants: distinct.size,
  };
}

export function computeFilterFunnel(
  rows: VariantRow[],
  filter: FilterState,
  ctx: FilterEvaluationContext
): FunnelStage[] {
  const scoped =
    filter.familyId === 'ALL' ? rows : rows.filter((r) => r.family_id === filter.familyId);
  const stages: FunnelStage[] = [makeFunnelStage('Unfiltered', scoped)];

  const customBedIndex =
    filter.customBedOnly && ctx.customBedIntervals.length > 0
      ? buildIntervalIndex(ctx.customBedIntervals)
      : null;
  const afterBed = customBedIndex
    ? scoped.filter((r) => variantOverlapsIndexedIntervals(r, customBedIndex))
    : scoped;
  stages.push(makeFunnelStage('Custom BED', afterBed));

  const minBp = filter.minRohKb * 1000;
  const rohIndexByFamily = new Map<string, IntervalIndex>();
  const getRohIndex = (familyId: string): IntervalIndex => {
    let cached = rohIndexByFamily.get(familyId);
    if (!cached) {
      const famRoh = resolveRohForFamily(ctx.rohIntervalsByFamily, familyId).filter(
        (iv) => iv.end - iv.start + 1 >= minBp
      );
      cached = buildIntervalIndex(famRoh);
      rohIndexByFamily.set(familyId, cached);
    }
    return cached;
  };
  const afterRoh = filter.rohOnly
    ? afterBed.filter(
        (r) =>
          hasRowInfoRohFlag(r, filter.minRohKb) ||
          variantOverlapsIndexedIntervals(r, getRohIndex(r.family_id))
      )
    : afterBed;
  stages.push(makeFunnelStage('ROH', afterRoh));

  const afterGq = afterRoh.filter((r) => evaluateGqFilter(r, filter, ctx.pedigreeByFamily));
  stages.push(makeFunnelStage('Proband GQ/DP', afterGq));

  const afterVar = afterGq.filter((r) => evaluateVariantAttributes(r, filter));
  stages.push(makeFunnelStage('Variant & INFO', afterVar));

  const afterSeg = afterVar.filter((r) =>
    evaluateSegregationAndMatrix(rowOrSelf(r), filter, ctx.pedigreeByFamily)
  );
  stages.push(makeFunnelStage('Inheritance & Seg', afterSeg));

  const afterGene = afterSeg.filter((r) =>
    evaluateGeneAndGado(r, filter, ctx.customGenes, ctx.gadoData)
  );
  stages.push(makeFunnelStage('Gene & GADO', afterGene));

  return stages;
}

function rowOrSelf(r: VariantRow): VariantRow {
  return r;
}

export function saveLastFiltersToStorage(filter: FilterState): void {
  try {
    localStorage.setItem(LAST_FILTERS_STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // Ignore quota or non-browser env
  }
}

export function loadLastFiltersFromStorage(): FilterState | null {
  try {
    const raw = localStorage.getItem(LAST_FILTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FilterState>;
    return {
      ...createDefaultFilterState(),
      ...parsed,
      segregation: {
        ...createDefaultSegregationConfig(),
        ...(parsed.segregation ?? {}),
      },
      infoFilters: parsed.infoFilters ?? {},
      consequenceInfoRules: Array.isArray(parsed.consequenceInfoRules)
        ? parsed.consequenceInfoRules
        : [],
      consequenceRuleMode:
        parsed.consequenceRuleMode === 'gate_by_consequence'
          ? 'gate_by_consequence'
          : 'include_matching',
    };
  } catch {
    return null;
  }
}
