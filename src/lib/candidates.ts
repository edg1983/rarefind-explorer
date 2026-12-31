import {
  CandidateClassification,
  CandidateEntryType,
  CompHetPair,
  SavedVariantEntry,
  SourceType,
  VariantRow,
} from '../types/variant';
import { formatGenotypesSummary } from './genotypes';
import { serializeDelimitedTable } from './export';

export function buildVariantCandidateKey(
  familyId: string,
  variantId: string,
  geneSymbol: string | null
): string {
  return `${familyId}::${variantId}::${geneSymbol ?? ''}`;
}

export function buildCompHetCandidateKey(
  familyId: string,
  geneSymbol: string,
  variant1Id: string,
  variant2Id: string
): string {
  const [first, second] =
    variant1Id <= variant2Id ? [variant1Id, variant2Id] : [variant2Id, variant1Id];
  return `${familyId}::comphet::${geneSymbol}::${first}::${second}`;
}

export function createVariantCandidateEntry(
  row: VariantRow,
  classification: CandidateClassification = 'candidate',
  note = ''
): SavedVariantEntry {
  return {
    key: buildVariantCandidateKey(row.family_id, row.variant_id, row.gene_symbol),
    entryType: 'variant',
    classification,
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
}

export function createCompHetCandidateEntry(
  pair: CompHetPair,
  classification: CandidateClassification = 'candidate',
  note = ''
): SavedVariantEntry {
  return {
    key: buildCompHetCandidateKey(
      pair.familyId,
      pair.geneSymbol,
      pair.variant1.variant_id,
      pair.variant2.variant_id
    ),
    entryType: 'comphet',
    classification,
    familyId: pair.familyId,
    variantId: pair.variant1.variant_id,
    geneSymbol: pair.geneSymbol,
    chrom: pair.variant1.chrom,
    pos: pair.variant1.pos,
    end: pair.variant1.end,
    ref: pair.variant1.ref_allele,
    alt: pair.variant1.alt_allele,
    sourceType: pair.variant1.source_type,
    linkSource: pair.variant1.link_source,
    inheritanceModels: 'compound_het',
    clinvarSig: pair.variant1.clinvar_sig ?? pair.variant2.clinvar_sig ?? null,
    genotypesSummary: formatGenotypesSummary(pair.variant1),
    partnerVariantId: pair.variant2.variant_id,
    partnerSourceType: pair.variant2.source_type,
    partnerLinkSource: pair.variant2.link_source,
    partnerGenotypesSummary: formatGenotypesSummary(pair.variant2),
    pairType: pair.pairType,
    note,
    savedAt: new Date().toISOString(),
  };
}

export function normalizeCandidateEntry(raw: Partial<SavedVariantEntry>): SavedVariantEntry | null {
  const familyId = String(raw.familyId ?? '').trim();
  const variantId = String(raw.variantId ?? '').trim();
  if (!familyId || !variantId) return null;

  const entryType: CandidateEntryType =
    raw.entryType === 'comphet' || Boolean(raw.partnerVariantId && String(raw.partnerVariantId).trim())
      ? 'comphet'
      : 'variant';
  const classification: CandidateClassification =
    raw.classification === 'causative' ? 'causative' : 'candidate';
  const geneSymbol = String(raw.geneSymbol ?? '').trim();
  const partnerVariantId = raw.partnerVariantId ? String(raw.partnerVariantId).trim() : undefined;
  const sourceType: SourceType = raw.sourceType === 'sv' ? 'sv' : 'small';
  const partnerSourceType: SourceType | undefined =
    entryType === 'comphet'
      ? raw.partnerSourceType === 'sv'
        ? 'sv'
        : 'small'
      : undefined;

  const key =
    raw.key && String(raw.key).trim()
      ? String(raw.key).trim()
      : entryType === 'comphet' && partnerVariantId
      ? buildCompHetCandidateKey(familyId, geneSymbol, variantId, partnerVariantId)
      : buildVariantCandidateKey(familyId, variantId, geneSymbol || null);

  return {
    key,
    entryType,
    classification,
    familyId,
    variantId,
    geneSymbol,
    chrom: String(raw.chrom ?? '').trim(),
    pos: Number.isFinite(Number(raw.pos)) ? Number(raw.pos) : 0,
    end: Number.isFinite(Number(raw.end)) ? Number(raw.end) : 0,
    ref: String(raw.ref ?? '').trim(),
    alt: String(raw.alt ?? '').trim(),
    sourceType,
    linkSource: String(raw.linkSource ?? 'none').trim() || 'none',
    inheritanceModels:
      String(raw.inheritanceModels ?? (entryType === 'comphet' ? 'compound_het' : '')).trim(),
    clinvarSig: raw.clinvarSig ? String(raw.clinvarSig).trim() : null,
    genotypesSummary: String(raw.genotypesSummary ?? '').trim(),
    ...(entryType === 'comphet'
      ? {
          partnerVariantId,
          partnerSourceType,
          partnerLinkSource: String(raw.partnerLinkSource ?? '').trim(),
          partnerGenotypesSummary: String(raw.partnerGenotypesSummary ?? '').trim(),
          pairType: String(raw.pairType ?? '').trim(),
        }
      : {}),
    note: String(raw.note ?? '').trim(),
    savedAt: String(raw.savedAt ?? '').trim() || new Date().toISOString(),
  };
}

export const CANDIDATE_EXPORT_HEADERS = [
  'entry_type',
  'classification',
  'family_id',
  'gene_symbol',
  'variant_id',
  'partner_variant_id',
  'pair_type',
  'chrom',
  'pos',
  'end',
  'ref',
  'alt',
  'source_type',
  'partner_source_type',
  'link_source',
  'partner_link_source',
  'inheritance_models',
  'clinvar_sig',
  'genotypes_summary',
  'partner_genotypes_summary',
  'note',
  'saved_at',
];

export function serializeCandidateEntries(
  entries: SavedVariantEntry[],
  format: 'csv' | 'tsv'
): string {
  const rows = entries.map((e) => [
    e.entryType,
    e.classification,
    e.familyId,
    e.geneSymbol,
    e.variantId,
    e.partnerVariantId ?? '',
    e.pairType ?? '',
    e.chrom,
    e.pos,
    e.end,
    e.ref,
    e.alt,
    e.sourceType,
    e.partnerSourceType ?? '',
    e.linkSource,
    e.partnerLinkSource ?? '',
    e.inheritanceModels,
    e.clinvarSig ?? '',
    e.genotypesSummary,
    e.partnerGenotypesSummary ?? '',
    e.note,
    e.savedAt,
  ]);
  return serializeDelimitedTable(CANDIDATE_EXPORT_HEADERS, rows, format);
}

export function serializeCandidateEntriesJson(entries: SavedVariantEntry[]): string {
  return JSON.stringify(entries, null, 2);
}

export function parseCandidateEntriesJson(text: string): SavedVariantEntry[] {
  const parsed = JSON.parse(text) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { candidates?: unknown }).candidates)
    ? (parsed as { candidates: unknown[] }).candidates
    : null;
  if (!list) {
    throw new Error('Expected a JSON array of candidate entries.');
  }
  const out: SavedVariantEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const norm = normalizeCandidateEntry(item as Partial<SavedVariantEntry>);
    if (norm) out.push(norm);
  }
  return out;
}

export function parseCandidateEntriesTsv(text: string): SavedVariantEntry[] {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('TSV file must include a header row and at least one candidate row.');
  }
  const headers = lines[0].split('\t').map((h) => h.trim().toLowerCase());
  const idx = (name: string): number => headers.indexOf(name);

  const iFamily = idx('family_id');
  const iVar = idx('variant_id');
  if (iFamily < 0 || iVar < 0) {
    throw new Error('TSV header must contain at least "family_id" and "variant_id" columns.');
  }

  const getCell = (cols: string[], name: string): string => {
    const pos = idx(name);
    if (pos < 0 || pos >= cols.length) return '';
    // Strip leading single-quote formula neutralization prefix if present from spreadsheet export
    const val = cols[pos].trim();
    return val.startsWith("'") && val.length > 1 && /^[=+\-@]/.test(val[1]) ? val.slice(1) : val;
  };

  const out: SavedVariantEntry[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t');
    const familyId = getCell(cols, 'family_id');
    const variantId = getCell(cols, 'variant_id');
    if (!familyId || !variantId) continue;

    const partnerVariantId = getCell(cols, 'partner_variant_id') || undefined;
    const rawType = getCell(cols, 'entry_type').toLowerCase();
    const rawClass = getCell(cols, 'classification').toLowerCase();

    const norm = normalizeCandidateEntry({
      entryType: rawType === 'comphet' || partnerVariantId ? 'comphet' : 'variant',
      classification: rawClass === 'causative' ? 'causative' : 'candidate',
      familyId,
      variantId,
      geneSymbol: getCell(cols, 'gene_symbol'),
      chrom: getCell(cols, 'chrom'),
      pos: Number(getCell(cols, 'pos')) || 0,
      end: Number(getCell(cols, 'end')) || 0,
      ref: getCell(cols, 'ref'),
      alt: getCell(cols, 'alt'),
      sourceType: getCell(cols, 'source_type').toLowerCase() === 'sv' ? 'sv' : 'small',
      linkSource: getCell(cols, 'link_source') || 'none',
      inheritanceModels: getCell(cols, 'inheritance_models'),
      clinvarSig: getCell(cols, 'clinvar_sig') || null,
      genotypesSummary: getCell(cols, 'genotypes_summary'),
      partnerVariantId,
      partnerSourceType:
        getCell(cols, 'partner_source_type').toLowerCase() === 'sv' ? 'sv' : 'small',
      partnerLinkSource: getCell(cols, 'partner_link_source'),
      partnerGenotypesSummary: getCell(cols, 'partner_genotypes_summary'),
      pairType: getCell(cols, 'pair_type'),
      note: getCell(cols, 'note'),
      savedAt: getCell(cols, 'saved_at') || new Date().toISOString(),
    });
    if (norm) out.push(norm);
  }
  return out;
}
