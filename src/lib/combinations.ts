import {
  CombinationCondition,
  CompHetPair,
  ProvenanceMode,
  VariantRow,
} from '../types/variant';

export interface CompHetSummaryResult {
  pairs: CompHetPair[];
  unpairedRows: VariantRow[];
}

const COLLATOR = new Intl.Collator();

function classifyPairType(v1: VariantRow, v2: VariantRow): string {
  const sourceLabel =
    v1.source_type === v2.source_type
      ? v1.source_type === 'sv'
        ? 'SV + SV'
        : 'Small + Small'
      : 'Small + SV';

  const isReg1 = v1.is_closest_gene || v1.is_controlled_gene || v1.link_source.includes('regulatory');
  const isReg2 = v2.is_closest_gene || v2.is_controlled_gene || v2.link_source.includes('regulatory');
  const tierOf = (ls: string): 'Coding' | 'Exonic' | 'Genic' | null => {
    if (ls === 'coding' || ls.startsWith('coding+')) return 'Coding';
    if (ls === 'exonic' || ls.startsWith('exonic+')) return 'Exonic';
    if (ls === 'genic' || ls.startsWith('genic+')) return 'Genic';
    return null;
  };
  const t1 = tierOf(v1.link_source);
  const t2 = tierOf(v2.link_source);

  let linkLabel = 'Coding + Coding';
  if ((t1 && isReg2) || (isReg1 && t2)) {
    const genicLabel = t1 ?? t2 ?? 'Coding';
    linkLabel = `${genicLabel} + Regulatory`;
  } else if (isReg1 && isReg2) {
    linkLabel = 'Regulatory + Regulatory';
  } else if (t1 && t2) {
    linkLabel = t1 === t2 ? `${t1} + ${t2}` : `${t1} + ${t2}`;
  }

  return `${sourceLabel} (${linkLabel})`;
}

export function extractCompHetPairs(
  allCandidateRows: VariantRow[],
  passingRowKeys?: Set<string>,
  comphetCriteriaRowKeys?: Set<string>
): CompHetSummaryResult {
  const compRows = allCandidateRows.filter((r) => r.is_compound_het && r.gene_symbol);

  // Index by (family_id, gene_symbol, variant_id) -> VariantRow[] so co-located colliding IDs are preserved
  const index = new Map<string, VariantRow[]>();
  for (const r of compRows) {
    const key = `${r.family_id}::${r.gene_symbol}::${r.variant_id}`;
    const list = index.get(key) ?? [];
    list.push(r);
    index.set(key, list);
  }

  const seenPairs = new Set<string>();
  const pairs: CompHetPair[] = [];
  const pairedRowKeys = new Set<string>();

  for (const v1 of compRows) {
    if (!v1.gene_symbol) continue;
    for (const partnerId of v1.compHetPartnersList) {
      const candidates = index.get(`${v1.family_id}::${v1.gene_symbol}::${partnerId}`) ?? [];
      for (const v2 of candidates) {
        if (v1.rowKey === v2.rowKey) continue;

        const v1First =
          v1.variant_id < v2.variant_id ||
          (v1.variant_id === v2.variant_id && v1.rowKey < v2.rowKey);
        const first = v1First ? v1 : v2;
        const second = v1First ? v2 : v1;

        const pairKey = `${first.family_id}::${first.gene_symbol}::${first.rowKey}::${second.rowKey}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const bothPassGeneral =
          !passingRowKeys ||
          (passingRowKeys.has(first.rowKey) && passingRowKeys.has(second.rowKey));
        const onePassesComphetCriteria =
          !comphetCriteriaRowKeys ||
          comphetCriteriaRowKeys.has(first.rowKey) ||
          comphetCriteriaRowKeys.has(second.rowKey);

        const passesComphetRule = bothPassGeneral && onePassesComphetCriteria;

        pairedRowKeys.add(first.rowKey);
        pairedRowKeys.add(second.rowKey);

        pairs.push({
          id: pairKey,
          familyId: first.family_id,
          geneSymbol: first.gene_symbol!,
          variant1: first,
          variant2: second,
          pairType: classifyPairType(first, second),
          involvesClosest: first.is_closest_gene || second.is_closest_gene,
          involvesControlled: first.is_controlled_gene || second.is_controlled_gene,
          passesComphetRule,
        });
      }
    }
  }

  const unpairedRows = compRows.filter((r) => !pairedRowKeys.has(r.rowKey));
  pairs.sort(
    (a, b) =>
      COLLATOR.compare(a.familyId, b.familyId) || COLLATOR.compare(a.geneSymbol, b.geneSymbol)
  );

  return { pairs, unpairedRows };
}

export function rowMatchesProvenanceMode(row: VariantRow, mode: ProvenanceMode): boolean {
  const ls = row.link_source;
  const isCoding = ls === 'coding' || ls.startsWith('coding+');
  const isExonic = isCoding || ls === 'exonic' || ls.startsWith('exonic+');
  const isGenic = isExonic || ls === 'genic' || ls.startsWith('genic+');
  switch (mode) {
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

export function rowMatchesCondition(row: VariantRow, cond: CombinationCondition): boolean {
  if (cond.sourceType !== 'any' && row.source_type !== cond.sourceType) return false;
  if (!rowMatchesProvenanceMode(row, cond.provenance)) return false;
  if (cond.inheritanceModel !== 'any' && !row.modelsList.includes(cond.inheritanceModel)) {
    return false;
  }
  if (cond.impact !== 'any' && row.impact !== cond.impact) return false;
  return true;
}

export interface GeneCombinationMatch {
  familyId: string;
  geneSymbol: string;
  rows: VariantRow[];
  distinctVariants: number;
  models: string[];
  sourceTypes: string[];
  hasCoding: boolean;
  hasExonic: boolean;
  hasGenic: boolean;
  hasClosestReg: boolean;
  hasControlledReg: boolean;
}

export function findGeneCombinations(
  rows: VariantRow[],
  conditions: CombinationCondition[],
  minDistinctVariants = 1
): GeneCombinationMatch[] {
  const byFamGene = new Map<string, VariantRow[]>();
  for (const r of rows) {
    if (!r.gene_symbol) continue;
    const key = `${r.family_id}::${r.gene_symbol}`;
    const list = byFamGene.get(key) ?? [];
    list.push(r);
    byFamGene.set(key, list);
  }

  const matches: GeneCombinationMatch[] = [];
  for (const [key, groupRows] of byFamGene.entries()) {
    const distinctIds = new Set<string>();
    for (const r of groupRows) distinctIds.add(`${r.variant_id}::${r.alt_allele}`);
    if (distinctIds.size < minDistinctVariants) continue;

    const allConditionsMet = conditions.every((cond) =>
      groupRows.some((r) => rowMatchesCondition(r, cond))
    );
    if (!allConditionsMet) continue;

    const [familyId, geneSymbol] = key.split('::');
    const modelSet = new Set<string>();
    const sourceSet = new Set<string>();
    let hasCoding = false;
    let hasExonic = false;
    let hasGenic = false;
    let hasClosestReg = false;
    let hasControlledReg = false;

    for (const r of groupRows) {
      r.modelsList.forEach((m) => modelSet.add(m));
      sourceSet.add(r.source_type);
      if (r.link_source === 'coding' || r.link_source.startsWith('coding+')) hasCoding = true;
      if (r.link_source === 'exonic' || r.link_source.startsWith('exonic+')) hasExonic = true;
      if (r.link_source === 'genic' || r.link_source.startsWith('genic+')) hasGenic = true;
      if (r.is_closest_gene) hasClosestReg = true;
      if (r.is_controlled_gene) hasControlledReg = true;
    }

    matches.push({
      familyId,
      geneSymbol,
      rows: groupRows,
      distinctVariants: distinctIds.size,
      models: [...modelSet].sort(),
      sourceTypes: [...sourceSet].sort(),
      hasCoding,
      hasExonic,
      hasGenic,
      hasClosestReg,
      hasControlledReg,
    });
  }

  return matches.sort(
    (a, b) =>
      b.distinctVariants - a.distinctVariants ||
      COLLATOR.compare(a.familyId, b.familyId) ||
      COLLATOR.compare(a.geneSymbol, b.geneSymbol)
  );
}
