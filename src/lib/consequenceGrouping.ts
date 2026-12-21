import {
  ConsequenceGroup,
  ConsequenceGroupingConfig,
  LinkSource,
  VariantRow,
} from '../types/variant';

export const CONSEQUENCE_GROUPS: ConsequenceGroup[] = [
  'coding',
  'exonic',
  'genic',
  'flanking',
];

export const CONSEQUENCE_GROUP_META: Record<
  ConsequenceGroup,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  coding: {
    label: 'Coding (CDS & Splice)',
    shortLabel: 'Coding',
    description:
      'Protein-coding sequence & splice sites (missense, LoF, coding indels, splice sites, synonymous).',
    badgeClass: 'badge-coding',
  },
  exonic: {
    label: 'Exonic (Non-CDS: UTR & ncRNA Exon)',
    shortLabel: 'Exonic',
    description:
      'Non-CDS exonic consequences (5\'/3\' UTR, non-coding transcript exons). Exonic filter includes Coding + Exonic.',
    badgeClass: 'badge-exonic',
  },
  genic: {
    label: 'Genic (Intronic & Transcript)',
    shortLabel: 'Genic',
    description:
      'Non-exonic consequences inside gene boundaries (introns, NMD/ncRNA transcripts). Genic filter includes Coding + Exonic + Genic.',
    badgeClass: 'badge-genic',
  },
  flanking: {
    label: 'Flanking / Outside Gene Body',
    shortLabel: 'Flanking',
    description:
      'Upstream/downstream flanking annotations outside gene boundaries (excluded from Coding, Exonic, and Genic filters).',
    badgeClass: 'badge-flanking',
  },
};

export const GREENDB_REGULATORY_CONSEQUENCES: string[] = [
  'greendb_enhancer',
  'greendb_promoter',
  'greendb_bivalent',
  'greendb_insulator',
  'greendb_silencer',
];

export const DEFAULT_CONSEQUENCE_GROUPING: ConsequenceGroupingConfig = {
  coding: [
    'transcript_ablation',
    'splice_acceptor_variant',
    'splice_donor_variant',
    'stop_gained',
    'frameshift_variant',
    'stop_lost',
    'start_lost',
    'transcript_amplification',
    'inframe_insertion',
    'inframe_deletion',
    'disruptive_inframe_insertion',
    'disruptive_inframe_deletion',
    'conservative_inframe_insertion',
    'conservative_inframe_deletion',
    'missense_variant',
    'protein_altering_variant',
    'splice_donor_5th_base_variant',
    'splice_region_variant',
    'splice_donor_region_variant',
    'splice_polypyrimidine_tract_variant',
    'incomplete_terminal_codon_variant',
    'start_retained_variant',
    'stop_retained_variant',
    'synonymous_variant',
    'coding_sequence_variant',
    '5_prime_UTR_premature_start_codon_gain_variant',
    'initiator_codon_variant',
    'exon_loss_variant',
    'bidirectional_gene_fusion',
    'gene_fusion',
    'feature_elongation',
    'feature_truncation',
    'rare_amino_acid_variant',
  ],
  exonic: [
    '5_prime_UTR_variant',
    '3_prime_UTR_variant',
    '5_prime_UTR_truncation',
    '3_prime_UTR_truncation',
    'non_coding_transcript_exon_variant',
    'non_coding_exon_variant',
    'mature_miRNA_variant',
    'exon_variant',
  ],
  genic: [
    'intron_variant',
    'conserved_intron_variant',
    'intragenic_variant',
    'non_coding_transcript_variant',
    'NMD_transcript_variant',
    'transcript_variant',
    'coding_transcript_variant',
  ],
  flanking: ['upstream_gene_variant', 'downstream_gene_variant'],
};

// Short bcftools csq aliases recognized during classification alongside canonical SO terms
const BCSQ_SHORT_ALIASES: Record<string, string> = {
  missense: 'missense_variant',
  stop_gained_variant: 'stop_gained',
  frameshift: 'frameshift_variant',
  inframe_indel: 'inframe_deletion',
  synonymous: 'synonymous_variant',
  splice_acceptor: 'splice_acceptor_variant',
  splice_donor: 'splice_donor_variant',
  splice_region: 'splice_region_variant',
  '5_prime_utr': '5_prime_UTR_variant',
  '3_prime_utr': '3_prime_UTR_variant',
  non_coding_transcript_exon: 'non_coding_transcript_exon_variant',
  intron: 'intron_variant',
  non_coding_transcript: 'non_coding_transcript_variant',
  upstream: 'upstream_gene_variant',
  downstream: 'downstream_gene_variant',
};

const STORAGE_KEY = 'rarefind_explorer_consequence_grouping_v1';

export function cloneDefaultConsequenceGrouping(): ConsequenceGroupingConfig {
  return {
    coding: [...DEFAULT_CONSEQUENCE_GROUPING.coding],
    exonic: [...DEFAULT_CONSEQUENCE_GROUPING.exonic],
    genic: [...DEFAULT_CONSEQUENCE_GROUPING.genic],
    flanking: [...DEFAULT_CONSEQUENCE_GROUPING.flanking],
  };
}

export function isGreenDbConsequenceTerm(term: string): boolean {
  return term.trim().toLowerCase().startsWith('greendb_');
}

export function sanitizeConsequenceGrouping(raw: unknown): ConsequenceGroupingConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return cloneDefaultConsequenceGrouping();
  }
  const obj = raw as Partial<Record<ConsequenceGroup, unknown>>;
  const hasAnyGroupKey = CONSEQUENCE_GROUPS.some((g) => Array.isArray(obj[g]));
  if (!hasAnyGroupKey) {
    return cloneDefaultConsequenceGrouping();
  }

  const seenLower = new Set<string>();
  const out: ConsequenceGroupingConfig = {
    coding: [],
    exonic: [],
    genic: [],
    flanking: [],
  };

  for (const g of CONSEQUENCE_GROUPS) {
    const src = Array.isArray(obj[g]) ? obj[g] : DEFAULT_CONSEQUENCE_GROUPING[g];
    for (const item of src as unknown[]) {
      const term = String(item ?? '').trim();
      if (!term || isGreenDbConsequenceTerm(term)) continue;
      const key = term.toLowerCase();
      if (seenLower.has(key)) continue;
      seenLower.add(key);
      out[g].push(term);
    }
  }
  return out;
}

export function isDefaultConsequenceGrouping(grouping: ConsequenceGroupingConfig): boolean {
  for (const g of CONSEQUENCE_GROUPS) {
    const a = grouping[g];
    const b = DEFAULT_CONSEQUENCE_GROUPING[g];
    if (a.length !== b.length) return false;
    const setA = new Set(a.map((x) => x.toLowerCase()));
    for (const item of b) {
      if (!setA.has(item.toLowerCase())) return false;
    }
  }
  return true;
}

/**
 * Move a consequence term into `targetGroup` (or remove it from all groups if `targetGroup === 'unassigned'`).
 * Guarantees each term belongs to at most one group.
 */
export function moveConsequenceToGroup(
  grouping: ConsequenceGroupingConfig,
  term: string,
  targetGroup: ConsequenceGroup | 'unassigned'
): ConsequenceGroupingConfig {
  const trimmed = term.trim();
  if (!trimmed || isGreenDbConsequenceTerm(trimmed)) return grouping;
  const lower = trimmed.toLowerCase();

  const next: ConsequenceGroupingConfig = {
    coding: grouping.coding.filter((t) => t.toLowerCase() !== lower),
    exonic: grouping.exonic.filter((t) => t.toLowerCase() !== lower),
    genic: grouping.genic.filter((t) => t.toLowerCase() !== lower),
    flanking: grouping.flanking.filter((t) => t.toLowerCase() !== lower),
  };

  if (targetGroup !== 'unassigned') {
    next[targetGroup].push(trimmed);
  }
  return next;
}

const GROUP_RANK: Record<ConsequenceGroup | 'none', number> = {
  coding: 4,
  exonic: 3,
  genic: 2,
  flanking: 1,
  none: 0,
};

export function buildConsequenceLookup(
  grouping: ConsequenceGroupingConfig
): Map<string, ConsequenceGroup> {
  const map = new Map<string, ConsequenceGroup>();
  for (const g of CONSEQUENCE_GROUPS) {
    for (const term of grouping[g]) {
      const lower = term.trim().toLowerCase();
      if (!lower) continue;
      const existing = map.get(lower);
      if (!existing || GROUP_RANK[g] > GROUP_RANK[existing]) {
        map.set(lower, g);
      }
    }
  }
  // Map short bcftools csq aliases to whichever group their canonical SO term currently belongs to
  for (const [alias, canonical] of Object.entries(BCSQ_SHORT_ALIASES)) {
    if (!map.has(alias)) {
      const target = map.get(canonical.toLowerCase());
      if (target) map.set(alias, target);
    }
  }
  return map;
}

export function linkSourceFromParts(
  geneBody: ConsequenceGroup | 'none',
  isClosest: boolean,
  isControlled: boolean
): LinkSource {
  switch (geneBody) {
    case 'coding':
      if (isClosest && isControlled) return 'coding+regulatory_both';
      if (isClosest) return 'coding+regulatory_closest';
      if (isControlled) return 'coding+regulatory_controlled';
      return 'coding';
    case 'exonic':
      if (isClosest && isControlled) return 'exonic+regulatory_both';
      if (isClosest) return 'exonic+regulatory_closest';
      if (isControlled) return 'exonic+regulatory_controlled';
      return 'exonic';
    case 'genic':
      if (isClosest && isControlled) return 'genic+regulatory_both';
      if (isClosest) return 'genic+regulatory_closest';
      if (isControlled) return 'genic+regulatory_controlled';
      return 'genic';
    case 'flanking':
      // Flanking annotations collapse to pure regulatory when regulatory flags exist
      if (isClosest && isControlled) return 'regulatory_both';
      if (isClosest) return 'regulatory_closest';
      if (isControlled) return 'regulatory_controlled';
      return 'flanking';
    case 'none':
      if (isClosest && isControlled) return 'regulatory_both';
      if (isClosest) return 'regulatory_closest';
      if (isControlled) return 'regulatory_controlled';
      return 'none';
  }
}

export function classifyRowLinkSource(
  row: VariantRow,
  lookup: Map<string, ConsequenceGroup>
): LinkSource {
  const rawCsq = (row.consequence ?? '').trim();
  const nonRegTerms = rawCsq
    ? rawCsq
        .split(/[&,;\s]+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !isGreenDbConsequenceTerm(t))
    : [];

  // Preserve original link_source when row has no non-regulatory consequence terms
  // (e.g., SVs without CSQ or purely regulatory GREEN-DB rows).
  if (nonRegTerms.length === 0) {
    return (row.link_source as LinkSource) || 'none';
  }

  let best: ConsequenceGroup | 'none' = 'none';
  for (const term of nonRegTerms) {
    const grp = lookup.get(term.toLowerCase());
    if (grp && GROUP_RANK[grp] > GROUP_RANK[best]) {
      best = grp;
    }
  }
  return linkSourceFromParts(best, row.is_closest_gene, row.is_controlled_gene);
}

/**
 * Re-classify `row.link_source` across all loaded rows using the active consequence grouping.
 * Fast-paths without copying when the grouping equals `DEFAULT_CONSEQUENCE_GROUPING`.
 */
export function applyConsequenceGroupingToRows(
  rows: VariantRow[],
  grouping: ConsequenceGroupingConfig
): VariantRow[] {
  if (rows.length === 0 || isDefaultConsequenceGrouping(grouping)) {
    return rows;
  }
  const lookup = buildConsequenceLookup(grouping);
  let anyChanged = false;
  const updated = rows.map((row) => {
    const nextLink = classifyRowLinkSource(row, lookup);
    if (nextLink === row.link_source) return row;
    anyChanged = true;
    return { ...row, link_source: nextLink };
  });
  return anyChanged ? updated : rows;
}

export function countReclassifiedRows(
  rawRows: VariantRow[],
  grouping: ConsequenceGroupingConfig
): number {
  if (rawRows.length === 0 || isDefaultConsequenceGrouping(grouping)) return 0;
  const lookup = buildConsequenceLookup(grouping);
  let count = 0;
  for (const row of rawRows) {
    if (classifyRowLinkSource(row, lookup) !== row.link_source) {
      count++;
    }
  }
  return count;
}

/**
 * Return the biological gene-body tier of a `link_source` string.
 */
export function getGeneBodyTier(linkSource: string): ConsequenceGroup | 'none' {
  if (linkSource === 'coding' || linkSource.startsWith('coding+')) return 'coding';
  if (linkSource === 'exonic' || linkSource.startsWith('exonic+')) return 'exonic';
  if (linkSource === 'genic' || linkSource.startsWith('genic+')) return 'genic';
  if (linkSource === 'flanking') return 'flanking';
  return 'none';
}

export function saveConsequenceGroupingToStorage(grouping: ConsequenceGroupingConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(grouping));
  } catch {
    // Ignore quota or non-browser env
  }
}

export function loadConsequenceGroupingFromStorage(): ConsequenceGroupingConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefaultConsequenceGrouping();
    return sanitizeConsequenceGrouping(JSON.parse(raw));
  } catch {
    return cloneDefaultConsequenceGrouping();
  }
}
