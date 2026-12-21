import defaultAcmgTsv from '../../acmg_data/ACMG_SF_v3.3.tsv?raw';
import {
  AcmgGeneEntry,
  AcmgGeneRuleGroup,
  AcmgSecondaryFinding,
  PedSample,
  VariantRow,
  Zygosity,
} from '../types/variant';
import { classifyZygosity, formatGenotypesSummary } from './genotypes';

export interface ParsedAcmgTable {
  sourceName: string;
  entries: AcmgGeneEntry[];
  byGene: Map<string, AcmgGeneRuleGroup>;
  warnings: string[];
}

/**
 * RFC-4180 quote-aware TSV parser supporting embedded newlines inside quoted fields
 * (as present in ACMG_SF_v3.3.tsv, e.g. `"Cardiovascular\n Metabolic"`).
 */
export function parseQuotedTsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(field.replace(/\s*\r?\n\s*/g, ' ').trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.replace(/\s*\r?\n\s*/g, ' ').trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.replace(/\s*\r?\n\s*/g, ' ').trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\s*\r?\n\s*/g, ' ').trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const cand of candidates) {
    const idx = lower.indexOf(cand.toLowerCase());
    if (idx >= 0) return idx;
  }
  for (const cand of candidates) {
    const idx = lower.findIndex((h) => h.includes(cand.toLowerCase()));
    if (idx >= 0) return idx;
  }
  return -1;
}

export function parseAcmgTableTsv(text: string, sourceName = 'ACMG_SF_v3.3.tsv'): ParsedAcmgTable {
  const rows = parseQuotedTsv(text);
  const warnings: string[] = [];
  if (rows.length < 2) {
    return {
      sourceName,
      entries: [],
      byGene: new Map(),
      warnings: ['ACMG TSV is empty or missing data rows.'],
    };
  }

  const header = rows[0];
  const idxGene = findHeaderIndex(header, ['gene']);
  const idxGeneMim = findHeaderIndex(header, ['gene mim']);
  const idxDisease = findHeaderIndex(header, ['disease/phenotype', 'disease/phentyope', 'disease']);
  const idxDisorderMim = findHeaderIndex(header, ['disorder mim']);
  const idxCategory = findHeaderIndex(header, ['phenotype category', 'category']);
  const idxInheritance = findHeaderIndex(header, ['inheritance']);
  const idxVersion = findHeaderIndex(header, ['sf list version', 'version']);
  const idxReport = findHeaderIndex(header, ['variants to report', 'report']);

  if (idxGene < 0 || idxReport < 0) {
    return {
      sourceName,
      entries: [],
      byGene: new Map(),
      warnings: [
        'ACMG TSV must contain at least "Gene" and "Variants to report" columns.',
      ],
    };
  }

  const entries: AcmgGeneEntry[] = [];
  const byGene = new Map<string, AcmgGeneRuleGroup>();

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const gene = (cols[idxGene] ?? '').trim().toUpperCase();
    if (!gene) continue;
    const entry: AcmgGeneEntry = {
      gene,
      geneMim: idxGeneMim >= 0 ? (cols[idxGeneMim] ?? '') : '',
      disease: idxDisease >= 0 ? (cols[idxDisease] ?? '') : '',
      disorderMim: idxDisorderMim >= 0 ? (cols[idxDisorderMim] ?? '') : '',
      phenotypeCategory: idxCategory >= 0 ? (cols[idxCategory] ?? '') : '',
      inheritance: idxInheritance >= 0 ? (cols[idxInheritance] ?? '') : '',
      sfListVersion: idxVersion >= 0 ? (cols[idxVersion] ?? '') : '',
      variantsToReport: (cols[idxReport] ?? '').trim() || 'All P and LP',
    };
    entries.push(entry);

    let group = byGene.get(gene);
    if (!group) {
      group = {
        gene,
        entries: [],
        diseases: [],
        disorderMims: [],
        categories: [],
        inheritances: [],
        variantsToReportRules: [],
      };
      byGene.set(gene, group);
    }
    group.entries.push(entry);
    if (entry.disease && !group.diseases.includes(entry.disease)) {
      group.diseases.push(entry.disease);
    }
    if (
      entry.disorderMim &&
      entry.disorderMim.toLowerCase() !== 'n/a' &&
      !group.disorderMims.includes(entry.disorderMim)
    ) {
      group.disorderMims.push(entry.disorderMim);
    }
    if (entry.phenotypeCategory && !group.categories.includes(entry.phenotypeCategory)) {
      group.categories.push(entry.phenotypeCategory);
    }
    if (entry.inheritance && !group.inheritances.includes(entry.inheritance)) {
      group.inheritances.push(entry.inheritance);
    }
    if (
      entry.variantsToReport &&
      !group.variantsToReportRules.includes(entry.variantsToReport)
    ) {
      group.variantsToReportRules.push(entry.variantsToReport);
    }
  }

  return { sourceName, entries, byGene, warnings };
}

let cachedDefaultAcmg: ParsedAcmgTable | null = null;

export function getDefaultAcmgTable(): ParsedAcmgTable {
  if (!cachedDefaultAcmg) {
    cachedDefaultAcmg = parseAcmgTableTsv(defaultAcmgTsv, 'ACMG SF v3.3 (embedded)');
  }
  return cachedDefaultAcmg;
}

export function isClinVarPathogenicOrLikelyPathogenic(sig: string | null): boolean {
  if (!sig || !sig.trim()) return true; // ClinVar table rows are pre-filtered by cohort_analysis
  const lower = sig.toLowerCase();
  if (lower.includes('benign') && !lower.includes('pathogenic')) return false;
  if (lower.includes('uncertain_significance') && !lower.includes('pathogenic')) return false;
  return lower.includes('pathogenic');
}

const FLANKING_OR_REGULATORY_CSQ = new Set([
  'upstream_gene_variant',
  'downstream_gene_variant',
  'intergenic_region',
  'intergenic_variant',
  'regulatory_region_variant',
  'tf_binding_site_variant',
  'sequence_feature',
]);

const CLINVAR_GENE_INFO_KEYS = [
  'info_GENEINFO',
  'info_geneinfo',
  'GENEINFO',
  'geneinfo',
  'info_CLNGENE',
  'info_clngene',
  'CLNGENE',
  'clngene',
  'info_clinvar_gene',
  'clinvar_gene',
];

/**
 * Extract official gene symbols reported directly by ClinVar (e.g. NCBI `GENEINFO=VWA1:64856|...`).
 */
export function extractClinVarDatabaseGenes(row: VariantRow): string[] {
  let rawVal: unknown = null;
  for (const key of CLINVAR_GENE_INFO_KEYS) {
    if (key in row.infoColumns && row.infoColumns[key] !== null && row.infoColumns[key] !== '') {
      rawVal = row.infoColumns[key];
      break;
    }
    const bare = key.replace(/^info_/i, '');
    if (bare in row.infoMap && row.infoMap[bare] !== null && row.infoMap[bare] !== '') {
      rawVal = row.infoMap[bare];
      break;
    }
  }
  if (rawVal === null || rawVal === undefined) {
    // Case-insensitive scan across infoColumns/infoMap for GENEINFO / CLNGENE
    for (const [k, v] of Object.entries(row.infoColumns)) {
      if (v === null || v === '') continue;
      const kl = k.toLowerCase();
      if (kl === 'info_geneinfo' || kl === 'info_clngene' || kl === 'info_clinvar_gene') {
        rawVal = v;
        break;
      }
    }
  }
  if (rawVal === null || rawVal === undefined) return [];
  const text = String(rawVal).trim();
  if (!text || text === '.') return [];

  const genes = new Set<string>();
  for (const part of text.split(/[|,;&\s]+/)) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '.') continue;
    // NCBI GENEINFO format is SYMBOL:ENTREZ_ID
    const sym = trimmed.split(':')[0].trim().toUpperCase();
    if (sym && sym !== '.') {
      genes.add(sym);
    }
  }
  return [...genes];
}

function isDirectCodingOrGenicLink(row: VariantRow): boolean {
  const ls = (row.link_source ?? '').toLowerCase();
  return (
    ls === '' ||
    ls === 'none' ||
    ls === 'coding' ||
    ls.startsWith('coding+') ||
    ls === 'exonic' ||
    ls.startsWith('exonic+') ||
    ls === 'genic' ||
    ls.startsWith('genic+')
  );
}

function hasDirectIntragenicConsequence(row: VariantRow): boolean {
  if (!row.consequence || !row.consequence.trim()) return true;
  const tokens = row.consequence
    .split('&')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.some((tok) => {
    const lower = tok.toLowerCase();
    if (lower.startsWith('greendb_')) return false;
    return !FLANKING_OR_REGULATORY_CSQ.has(lower);
  });
}

/**
 * Filter ClinVar P/LP rows so each variant is represented ONLY for its relevant database
 * gene(s), rather than duplicated across all distant GREEN-DB regulatory-linked genes or
 * flanking `upstream_gene_variant` / `downstream_gene_variant` genes.
 *
 * Precedence per `(family_id, variant_id, alt_allele)`:
 * 1. Explicit ClinVar database gene annotation (`GENEINFO` / `CLNGENE` / `clinvar_gene`) if present and matching.
 * 2. Direct coding/genic transcript annotations (excluding purely regulatory GREEN-DB links).
 * 3. Direct intragenic consequences (excluding flanking `upstream_gene_variant` / `downstream_gene_variant` / `intergenic_region` when any intragenic transcript hit exists).
 * 4. Functional impacts (`HIGH`/`MODERATE`/`LOW`) over overlapping `MODIFIER` genes when multiple intragenic genes overlap.
 */
export function filterRelevantClinvarRows(clinvarRows: VariantRow[]): VariantRow[] {
  if (clinvarRows.length === 0) return [];

  const groups = new Map<string, VariantRow[]>();
  const order: string[] = [];

  for (const row of clinvarRows) {
    const key = `${row.family_id}::${row.variant_id}::${row.alt_allele}`;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = [];
      groups.set(key, bucket);
      order.push(key);
    }
    bucket.push(row);
  }

  const out: VariantRow[] = [];
  for (const key of order) {
    const group = groups.get(key)!;

    // 1. Prefer explicit ClinVar database gene annotations (GENEINFO / CLNGENE)
    const dbGenes = new Set<string>();
    for (const r of group) {
      for (const g of extractClinVarDatabaseGenes(r)) {
        dbGenes.add(g);
      }
    }
    let selected: VariantRow[] | null = null;
    if (dbGenes.size > 0) {
      const dbMatches = group.filter((r) => {
        const g1 = (r.gene_symbol ?? '').trim().toUpperCase();
        const g2 = (r.raw_gene_symbol ?? '').trim().toUpperCase();
        return (g1 && dbGenes.has(g1)) || (g2 && dbGenes.has(g2));
      });
      if (dbMatches.length > 0) {
        selected = dbMatches;
      }
    }

    // 2. Fallback: direct coding/genic transcript links -> intragenic -> functional impact
    if (!selected) {
      const direct = group.filter(isDirectCodingOrGenicLink);
      const basePool = direct.length > 0 ? direct : group;
      const intragenic = basePool.filter(hasDirectIntragenicConsequence);
      const genePool = intragenic.length > 0 ? intragenic : basePool;

      if (genePool.length > 1) {
        const functional = genePool.filter((r) => {
          const imp = (r.impact ?? '').toUpperCase();
          return imp === 'HIGH' || imp === 'MODERATE' || imp === 'LOW';
        });
        selected = functional.length > 0 ? functional : genePool;
      } else {
        selected = genePool;
      }
    }

    // Deduplicate identical (variant, gene) rows if any
    const seenGenes = new Set<string>();
    for (const r of selected) {
      const gKey = (r.gene_symbol ?? r.raw_gene_symbol ?? '').trim().toUpperCase();
      if (seenGenes.has(gKey)) continue;
      seenGenes.add(gKey);
      out.push(r);
    }
  }

  return out;
}

const TRUNCATING_CONSEQUENCE_RE =
  /(stop_gained|frameshift|splice_donor|splice_acceptor|start_lost|transcript_ablation|exon_loss|stop_lost)/i;

export function isTruncatingVariant(row: VariantRow): boolean {
  if ((row.impact ?? '').toUpperCase() === 'HIGH') return true;
  if (row.consequence && TRUNCATING_CONSEQUENCE_RE.test(row.consequence)) return true;
  if (row.source_type === 'sv') {
    const svt = (row.sv_type ?? '').toUpperCase();
    if (svt === 'DEL' || svt === 'INV' || svt === 'BND' || svt === 'DUP') return true;
  }
  return false;
}

export function isHfeC282YVariant(row: VariantRow): boolean {
  const hay = [
    row.variant_id,
    row.consequence ?? '',
    row.info_json ?? '',
    Object.values(row.infoColumns).join(' '),
  ].join(' ');
  if (/p\.?cys282tyr|p\.?c282y|c\.845g>a|rs1800562/i.test(hay)) {
    return true;
  }
  // Genomic coordinate check for HFE p.C282Y (GRCh38 chr6:26092913 G>A; GRCh37 chr6:26093141 G>A)
  const chromNorm = row.chrom.replace(/^chr/i, '');
  if (
    chromNorm === '6' &&
    (row.pos === 26092913 || row.pos === 26093141) &&
    row.ref_allele.toUpperCase() === 'G' &&
    row.alt_allele.toUpperCase() === 'A'
  ) {
    return true;
  }
  return false;
}

function getSampleZygositiesForVariant(
  row: VariantRow,
  pedigree: PedSample[]
): Array<{ sample: string; zygosity: Zygosity; affected: boolean }> {
  const entries = Object.entries(row.genotypesBySample);
  if (entries.length === 0) {
    return [{ sample: 'PROBAND', zygosity: 'het', affected: true }];
  }
  const affectedSet = new Set(pedigree.filter((p) => p.phenotype === 2).map((p) => p.iid));
  const pedByIid = new Map(pedigree.map((p) => [p.iid, p]));
  const hasAffected = affectedSet.size > 0;

  const result: Array<{ sample: string; zygosity: Zygosity; affected: boolean }> = [];
  for (const [iid, gtObj] of entries) {
    const ped = pedByIid.get(iid);
    const z = classifyZygosity(gtObj.gt, row.chrom, ped?.sex);
    if (z === 'het' || z === 'hom_alt' || z === 'hemizygous') {
      result.push({
        sample: iid,
        zygosity: z,
        affected: hasAffected ? affectedSet.has(iid) : true,
      });
    }
  }
  return result;
}

interface RuleEvaluationResult {
  reportable: boolean;
  reason: string;
  matchedRule: string;
  matchedVariants: VariantRow[];
  carrierSummary: string;
}

function evaluateRuleAgainstGeneVariants(
  ruleText: string,
  variants: VariantRow[],
  pedigree: PedSample[]
): RuleEvaluationResult {
  const lower = ruleText.toLowerCase();

  // Deduplicate by variant_id
  const uniqueMap = new Map<string, VariantRow>();
  for (const v of variants) {
    const k = `${v.variant_id}::${v.alt_allele}`;
    if (!uniqueMap.has(k)) uniqueMap.set(k, v);
  }
  const uniqueVars = [...uniqueMap.values()];

  // Track per-sample carrier counts across unique P/LP variants in this gene
  const sampleStats = new Map<
    string,
    {
      affected: boolean;
      hetVars: VariantRow[];
      homVars: VariantRow[];
      hemiVars: VariantRow[];
    }
  >();

  for (const v of uniqueVars) {
    const carriers = getSampleZygositiesForVariant(v, pedigree);
    for (const c of carriers) {
      let st = sampleStats.get(c.sample);
      if (!st) {
        st = { affected: c.affected, hetVars: [], homVars: [], hemiVars: [] };
        sampleStats.set(c.sample, st);
      }
      if (c.zygosity === 'hom_alt') st.homVars.push(v);
      else if (c.zygosity === 'hemizygous') st.hemiVars.push(v);
      else if (c.zygosity === 'het') st.hetVars.push(v);
    }
  }

  // Prefer affected/proband samples when present, otherwise evaluate all carrying samples
  const allSamples = [...sampleStats.entries()];
  const affectedSamples = allSamples.filter(([, s]) => s.affected);
  const evaluatedSamples = affectedSamples.length > 0 ? affectedSamples : allSamples;

  const summarizeSamples = (
    list: Array<[string, { hetVars: VariantRow[]; homVars: VariantRow[]; hemiVars: VariantRow[] }]>
  ): string =>
    list
      .map(([sid, s]) => {
        const parts: string[] = [];
        if (s.homVars.length) parts.push(`${s.homVars.length} hom`);
        if (s.hemiVars.length) parts.push(`${s.hemiVars.length} hemi`);
        if (s.hetVars.length) parts.push(`${s.hetVars.length} het`);
        return `${sid}: ${parts.join(', ')}`;
      })
      .join(' | ');

  // 1. HFE p.C282Y homozygotes only
  if (lower.includes('c282y')) {
    const matchingVars: VariantRow[] = [];
    for (const [, s] of evaluatedSamples) {
      for (const v of s.homVars) {
        if (isHfeC282YVariant(v)) matchingVars.push(v);
      }
    }
    if (matchingVars.length > 0) {
      return {
        reportable: true,
        reason: 'Homozygous HFE p.C282Y P/LP variant detected',
        matchedRule: ruleText,
        matchedVariants: [...new Set(matchingVars)],
        carrierSummary: summarizeSamples(evaluatedSamples),
      };
    }
    return {
      reportable: false,
      reason: 'Does not meet HFE p.C282Y homozygote requirement',
      matchedRule: ruleText,
      matchedVariants: uniqueVars,
      carrierSummary:
        summarizeSamples(evaluatedSamples) ||
        uniqueVars.map((v) => formatGenotypesSummary(v)).join('; '),
    };
  }

  // 2. TTN truncating variants only
  if (lower.includes('truncating')) {
    const truncVars = uniqueVars.filter(isTruncatingVariant);
    const carryingTrunc = evaluatedSamples.filter(([, s]) =>
      [...s.homVars, ...s.hemiVars, ...s.hetVars].some(isTruncatingVariant)
    );
    if (truncVars.length > 0 && carryingTrunc.length > 0) {
      return {
        reportable: true,
        reason: `${truncVars.length} truncating P/LP variant(s) detected`,
        matchedRule: ruleText,
        matchedVariants: truncVars,
        carrierSummary: summarizeSamples(carryingTrunc),
      };
    }
    return {
      reportable: false,
      reason: 'No truncating P/LP variant present (only non-truncating variants found)',
      matchedRule: ruleText,
      matchedVariants: uniqueVars,
      carrierSummary: summarizeSamples(evaluatedSamples),
    };
  }

  // 3. XL hemizygous / homozygous OR >=2 het (e.g. ABCD1)
  if (lower.includes('hemi') && lower.includes('2 het')) {
    const matched: VariantRow[] = [];
    for (const [, s] of evaluatedSamples) {
      if (s.hemiVars.length > 0 || s.homVars.length > 0 || s.hetVars.length >= 2) {
        matched.push(...s.hemiVars, ...s.homVars, ...s.hetVars);
      }
    }
    if (matched.length > 0) {
      return {
        reportable: true,
        reason: 'Hemizygous, homozygous, or >=2 heterozygous P/LP variants detected',
        matchedRule: ruleText,
        matchedVariants: [...new Set(matched)],
        carrierSummary: summarizeSamples(evaluatedSamples),
      };
    }
    return {
      reportable: false,
      reason: 'Single heterozygous carrier only (requires hemizygous, homozygous, or 2 het P/LP)',
      matchedRule: ruleText,
      matchedVariants: uniqueVars,
      carrierSummary: summarizeSamples(evaluatedSamples),
    };
  }

  // 4. Recessive biallelic (2 variants): homozygous ALT OR >= 2 distinct het P/LP variants
  if (lower.includes('2 variants') || lower.includes('biallelic')) {
    const matched: VariantRow[] = [];
    for (const [, s] of evaluatedSamples) {
      if (s.homVars.length > 0 || s.hetVars.length >= 2) {
        matched.push(...s.homVars, ...s.hetVars);
      }
    }
    if (matched.length > 0) {
      return {
        reportable: true,
        reason: 'Biallelic P/LP requirement met (homozygous or >=2 distinct heterozygous P/LP)',
        matchedRule: ruleText,
        matchedVariants: [...new Set(matched)],
        carrierSummary: summarizeSamples(evaluatedSamples),
      };
    }
    return {
      reportable: false,
      reason: 'Single heterozygous carrier in AR gene (requires homozygous or 2 P/LP variants)',
      matchedRule: ruleText,
      matchedVariants: uniqueVars,
      carrierSummary: summarizeSamples(evaluatedSamples),
    };
  }

  // 5. Default ("All P and LP", "All hemi, het, homozygous P and LP")
  const matched: VariantRow[] = [];
  for (const [, s] of evaluatedSamples) {
    matched.push(...s.homVars, ...s.hemiVars, ...s.hetVars);
  }
  if (matched.length > 0) {
    return {
      reportable: true,
      reason: `${new Set(matched).size} P/LP variant(s) meeting "${ruleText}"`,
      matchedRule: ruleText,
      matchedVariants: [...new Set(matched)],
      carrierSummary: summarizeSamples(evaluatedSamples),
    };
  }
  return {
    reportable: false,
    reason: 'No affected/target carrier genotype found for P/LP variant',
    matchedRule: ruleText,
    matchedVariants: uniqueVars,
    carrierSummary: summarizeSamples(allSamples) || 'No carrier',
  };
}

export function evaluateAcmgSecondaryFindings(
  clinvarRows: VariantRow[],
  acmgTable: ParsedAcmgTable,
  pedigreeByFamily: Map<string, PedSample[]>,
  activeFamilyId = 'ALL'
): {
  actionable: AcmgSecondaryFinding[];
  nonReportableCarriers: AcmgSecondaryFinding[];
} {
  const relevantRows = filterRelevantClinvarRows(clinvarRows);
  const byFamilyGene = new Map<string, { familyId: string; gene: string; rows: VariantRow[] }>();

  for (const r of relevantRows) {
    if (activeFamilyId !== 'ALL' && r.family_id !== activeFamilyId) continue;
    if (!isClinVarPathogenicOrLikelyPathogenic(r.clinvar_sig)) continue;
    const gene = (r.gene_symbol ?? r.raw_gene_symbol ?? '').trim().toUpperCase();
    if (!gene || !acmgTable.byGene.has(gene)) continue;
    const key = `${r.family_id}::${gene}`;
    let bucket = byFamilyGene.get(key);
    if (!bucket) {
      bucket = { familyId: r.family_id, gene, rows: [] };
      byFamilyGene.set(key, bucket);
    }
    bucket.rows.push(r);
  }

  const actionable: AcmgSecondaryFinding[] = [];
  const nonReportableCarriers: AcmgSecondaryFinding[] = [];

  for (const [key, bucket] of byFamilyGene.entries()) {
    const group = acmgTable.byGene.get(bucket.gene)!;
    const ped = pedigreeByFamily.get(bucket.familyId) ?? [];

    let bestResult: RuleEvaluationResult | null = null;
    for (const ruleText of group.variantsToReportRules) {
      const res = evaluateRuleAgainstGeneVariants(ruleText, bucket.rows, ped);
      if (res.reportable) {
        bestResult = res;
        break;
      }
      if (!bestResult) bestResult = res;
    }

    if (!bestResult) continue;
    const finding: AcmgSecondaryFinding = {
      id: key,
      familyId: bucket.familyId,
      gene: bucket.gene,
      reportable: bestResult.reportable,
      reason: bestResult.reason,
      matchedRule: bestResult.matchedRule,
      diseases: group.diseases,
      disorderMims: group.disorderMims,
      categories: group.categories,
      inheritances: group.inheritances,
      carrierSummary: bestResult.carrierSummary,
      variants: bestResult.matchedVariants,
    };

    if (finding.reportable) {
      actionable.push(finding);
    } else {
      nonReportableCarriers.push(finding);
    }
  }

  actionable.sort((a, b) => a.familyId.localeCompare(b.familyId) || a.gene.localeCompare(b.gene));
  nonReportableCarriers.sort(
    (a, b) => a.familyId.localeCompare(b.familyId) || a.gene.localeCompare(b.gene)
  );

  return { actionable, nonReportableCarriers };
}
