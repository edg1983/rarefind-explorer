import { CompHetPair, FilterState, SavedVariantEntry, VariantRow } from '../types/variant';
import { formatGenotypesSummary } from './genotypes';

const PLAIN_NUMERIC_LITERAL = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

function sanitizeSpreadsheetFormula(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'number') {
    return Number.isFinite(value) ? str : '';
  }
  if (PLAIN_NUMERIC_LITERAL.test(str)) {
    return str;
  }
  if (/^[\t\r=+\-@]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function escapeCsvCell(value: unknown): string {
  const str = sanitizeSpreadsheetFormula(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function escapeTsvCell(value: unknown): string {
  const str = sanitizeSpreadsheetFormula(value);
  return str.replace(/[\t\r\n]+/g, ' ');
}

export function serializeDelimitedTable(
  headers: string[],
  rows: Array<Array<unknown>>,
  format: 'csv' | 'tsv'
): string {
  const sep = format === 'csv' ? ',' : '\t';
  const esc = format === 'csv' ? escapeCsvCell : escapeTsvCell;
  const lines = [headers.map(esc).join(sep)];
  for (const row of rows) {
    lines.push(row.map(esc).join(sep));
  }
  return lines.join('\n') + '\n';
}

export function serializeVariantsTable(
  rows: VariantRow[],
  format: 'csv' | 'tsv',
  extraInfoColumns: string[] = []
): string {
  const headers = [
    'family_id',
    'variant_id',
    'source_type',
    'chrom',
    'pos',
    'end',
    'ref_allele',
    'alt_allele',
    'sv_type',
    'sv_len',
    'qual',
    'filter_status',
    'passed_configured_filters',
    'gene_symbol',
    'raw_gene_symbol',
    'ensembl_gene_id',
    'link_source',
    'is_closest_gene',
    'is_controlled_gene',
    'regulatory_region_ids',
    'consequence',
    'impact',
    'transcript_id',
    'clinvar_sig',
    'inheritance_models',
    'comp_het_partner_ids',
    'proband_gq',
    'proband_dp',
    'proband_ab',
    'genotypes',
    ...extraInfoColumns,
  ];

  const dataRows = rows.map((r) => [
    r.family_id,
    r.variant_id,
    r.source_type,
    r.chrom,
    r.pos,
    r.end,
    r.ref_allele,
    r.alt_allele,
    r.sv_type ?? '',
    r.sv_len ?? '',
    r.qual ?? '',
    r.filter_status,
    r.passed_configured_filters,
    r.gene_symbol ?? '',
    r.raw_gene_symbol ?? '',
    r.ensembl_gene_id ?? '',
    r.link_source,
    r.is_closest_gene,
    r.is_controlled_gene,
    r.regulatory_region_ids ?? '',
    r.consequence ?? '',
    r.impact ?? '',
    r.transcript_id ?? '',
    r.clinvar_sig ?? '',
    r.inheritance_models,
    r.comp_het_partner_ids ?? '',
    r.proband_gq ?? '',
    r.proband_dp ?? '',
    r.proband_ab ?? '',
    formatGenotypesSummary(r),
    ...extraInfoColumns.map((col) => r.infoColumns[col] ?? ''),
  ]);

  return serializeDelimitedTable(headers, dataRows, format);
}

export function serializeCompHetPairs(pairs: CompHetPair[], format: 'csv' | 'tsv'): string {
  const headers = [
    'family_id',
    'gene_symbol',
    'pair_type',
    'involves_closest_gene',
    'involves_controlled_gene',
    'passes_comphet_rule',
    'variant1_id',
    'variant1_source',
    'variant1_link_source',
    'variant1_impact',
    'variant1_consequence',
    'variant1_genotypes',
    'variant2_id',
    'variant2_source',
    'variant2_link_source',
    'variant2_impact',
    'variant2_consequence',
    'variant2_genotypes',
  ];

  const dataRows = pairs.map((p) => [
    p.familyId,
    p.geneSymbol,
    p.pairType,
    p.involvesClosest,
    p.involvesControlled,
    p.passesComphetRule,
    p.variant1.variant_id,
    p.variant1.source_type,
    p.variant1.link_source,
    p.variant1.impact ?? '',
    p.variant1.consequence ?? '',
    formatGenotypesSummary(p.variant1),
    p.variant2.variant_id,
    p.variant2.source_type,
    p.variant2.link_source,
    p.variant2.impact ?? '',
    p.variant2.consequence ?? '',
    formatGenotypesSummary(p.variant2),
  ]);

  return serializeDelimitedTable(headers, dataRows, format);
}

export function serializeSavedVariants(
  entries: SavedVariantEntry[],
  format: 'csv' | 'tsv'
): string {
  const headers = [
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
  const rows = entries.map((e) => [
    e.entryType ?? 'variant',
    e.classification ?? 'candidate',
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
  return serializeDelimitedTable(headers, rows, format);
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeXmlComment(value: string): string {
  let safe = value;
  while (safe.includes('--')) {
    safe = safe.replace(/--/g, '- -');
  }
  return safe.endsWith('-') ? `${safe} ` : safe;
}

export function buildIgvSessionXml(row: VariantRow, genome = 'hg38'): string {
  const pad = row.source_type === 'sv' ? 5000 : 150;
  const start = Math.max(1, row.pos - pad);
  const end = Math.max(row.pos, row.end) + pad;
  const locus = `${row.chrom}:${start}-${end}`;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    `<Session genome="${escapeXmlAttr(genome)}" locus="${escapeXmlAttr(locus)}" version="8">`,
    '  <Resources>',
    '  </Resources>',
    `  <!-- Variant: ${escapeXmlComment(row.variant_id)} | Family: ${escapeXmlComment(row.family_id)} | Gene: ${escapeXmlComment(row.gene_symbol ?? 'N/A')} -->`,
    '</Session>',
    '',
  ].join('\n');
}

export function triggerTextDownload(
  content: string,
  fileName: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFilterSettingsJson(filter: FilterState): string {
  return JSON.stringify(filter, null, 2);
}

export function downloadSvgElement(svgElement: SVGSVGElement | null, fileName: string): void {
  if (!svgElement) return;
  const serializer = new XMLSerializer();
  let source = serializer.serializeToString(svgElement);
  if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
    source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  triggerTextDownload(source, fileName, 'image/svg+xml;charset=utf-8');
}
