import { parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  CohortMetadata,
  InfoColumnMeta,
  InfoFieldKind,
  LoadedParquetFile,
  PedSample,
  SourceType,
  VariantRow,
  InheritanceModel,
} from '../types/variant';
import { decryptCvarenc1, isCvarenc1Bytes } from './crypto';
import { parseGenotypesJson } from './genotypes';

export function normalizeScalar(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') {
    const num = Number(value);
    return Number.isSafeInteger(num) ? num : value.toString();
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value;
  return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
}

function toNumberOrNull(value: unknown): number | null {
  const norm = normalizeScalar(value);
  if (norm === null || typeof norm === 'boolean') return null;
  if (typeof norm === 'number') return norm;
  const parsed = Number(norm);
  return Number.isFinite(parsed) ? parsed : null;
}

function toStringOrNull(value: unknown): string | null {
  const norm = normalizeScalar(value);
  if (norm === null) return null;
  const str = String(norm);
  return str.length === 0 ? null : str;
}

function toStringRequired(value: unknown, fallback = ''): string {
  const norm = normalizeScalar(value);
  if (norm === null) return fallback;
  return String(norm);
}

function toBoolean(value: unknown): boolean {
  return Boolean(value);
}

function parseJsonObjectSafe(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function parseCommaList(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const VALID_MODELS = new Set<InheritanceModel>(['dominant', 'recessive', 'denovo', 'compound_het']);

function parseModelsList(raw: string): InheritanceModel[] {
  return parseCommaList(raw).filter((m): m is InheritanceModel =>
    VALID_MODELS.has(m as InheritanceModel)
  );
}

function parseCohortMetadata(
  kvList: Array<{ key: string; value?: string }> | undefined,
  fileName: string,
  firstRowFamilyId?: string
): CohortMetadata {
  const entry = kvList?.find((kv) => kv.key === 'cohort_metadata');
  if (entry?.value) {
    try {
      const parsed = JSON.parse(entry.value) as Partial<CohortMetadata>;
      const pedigree: PedSample[] = Array.isArray(parsed.pedigree)
        ? parsed.pedigree.map((p) => ({
            fid: String(p.fid ?? parsed.family_id ?? ''),
            iid: String(p.iid ?? ''),
            pid: String(p.pid ?? '0'),
            mid: String(p.mid ?? '0'),
            sex: Number(p.sex ?? 0),
            phenotype: Number(p.phenotype ?? 0),
          }))
        : [];
      const samples = Array.isArray(parsed.samples)
        ? parsed.samples.map((s) => String(s))
        : pedigree.map((p) => p.iid);
      const infoColumns = Array.isArray(parsed.info_columns)
        ? parsed.info_columns.map((c) => String(c))
        : [];
      return {
        format_version: String(parsed.format_version ?? '1.0'),
        dataset_name: String(parsed.dataset_name ?? 'cohort'),
        family_id: String(parsed.family_id ?? firstRowFamilyId ?? inferFamilyFromFilename(fileName)),
        table_type: parsed.table_type === 'clinvar' ? 'clinvar' : 'candidates',
        pedigree,
        samples,
        info_columns: infoColumns,
        filters_applied:
          parsed.filters_applied && typeof parsed.filters_applied === 'object'
            ? parsed.filters_applied
            : {},
      };
    } catch {
      // Fallback below
    }
  }

  const inferredTableType = /\.clinvar\.parquet/i.test(fileName) ? 'clinvar' : 'candidates';
  return {
    format_version: '1.0',
    dataset_name: 'unknown',
    family_id: firstRowFamilyId ?? inferFamilyFromFilename(fileName),
    table_type: inferredTableType,
    pedigree: [],
    samples: [],
    info_columns: [],
    filters_applied: {},
  };
}

export function inferFamilyFromFilename(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  return base
    .replace(/\.(candidates|clinvar)\.parquet(\.enc)?$/i, '')
    .replace(/\.parquet(\.enc)?$/i, '');
}

export async function parseParquetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  encrypted = false
): Promise<LoadedParquetFile> {
  // Normalize into a same-realm ArrayBuffer (prevents cross-realm instanceof failures in jsdom/WebCrypto)
  const localView = new Uint8Array(buffer.byteLength);
  localView.set(new Uint8Array(buffer));
  const localBuffer = localView.buffer;

  const asyncBuffer = {
    byteLength: localBuffer.byteLength,
    slice: (start: number, end?: number) => localBuffer.slice(start, end),
  };

  const metadata = await parquetMetadataAsync(asyncBuffer);
  const rawRows =
    Number(metadata.num_rows) === 0
      ? []
      : ((await parquetReadObjects({
          file: asyncBuffer,
          metadata,
          compressors,
        })) as Array<Record<string, unknown>>);

  const firstFamily = rawRows.length > 0 ? toStringOrNull(rawRows[0].family_id) ?? undefined : undefined;
  const cohortMetadata = parseCohortMetadata(metadata.key_value_metadata, fileName, firstFamily);

  // Discover all info_* columns from cohort_metadata + schema + row keys
  const schemaCols = (metadata.schema ?? [])
    .map((s) => s.name)
    .filter((name) => name.startsWith('info_') && name !== 'info_json');
  const rowInfoCols =
    rawRows.length > 0
      ? Object.keys(rawRows[0]).filter((name) => name.startsWith('info_') && name !== 'info_json')
      : [];

  const allInfoColNames = Array.from(
    new Set([...cohortMetadata.info_columns, ...schemaCols, ...rowInfoCols])
  );

  // Determine schema column types for info_* columns
  const schemaTypeMap = new Map<string, InfoFieldKind>();
  for (const elem of metadata.schema ?? []) {
    if (!elem.name.startsWith('info_') || elem.name === 'info_json') continue;
    if (elem.type === 'BOOLEAN') schemaTypeMap.set(elem.name, 'boolean');
    else if (
      elem.type === 'INT32' ||
      elem.type === 'INT64' ||
      elem.type === 'FLOAT' ||
      elem.type === 'DOUBLE'
    ) {
      schemaTypeMap.set(elem.name, 'number');
    } else {
      schemaTypeMap.set(elem.name, 'string');
    }
  }

  const rows: VariantRow[] = rawRows.map((raw, idx) => {
    const familyId = toStringRequired(raw.family_id, cohortMetadata.family_id);
    const variantId = toStringRequired(raw.variant_id, `row_${idx}`);
    const sourceRaw = toStringRequired(raw.source_type, 'small');
    const sourceType: SourceType = sourceRaw === 'sv' ? 'sv' : 'small';
    const inheritanceModels = toStringRequired(raw.inheritance_models, '');
    const regulatoryRegionIds = toStringOrNull(raw.regulatory_region_ids);
    const compHetPartnerIds = toStringOrNull(raw.comp_het_partner_ids);
    const genotypesJson = toStringRequired(raw.genotypes_json, '{}');
    const infoJson = toStringRequired(raw.info_json, '{}');
    const geneSymbol = toStringOrNull(raw.gene_symbol);

    const infoColumns: Record<string, string | number | boolean | null> = {};
    for (const colName of allInfoColNames) {
      infoColumns[colName] = normalizeScalar(raw[colName]);
    }
    const infoMap = parseJsonObjectSafe(infoJson);
    const linkSource = toStringRequired(raw.link_source, 'none');
    const isClosest = toBoolean(raw.is_closest_gene);
    const isControlled = toBoolean(raw.is_controlled_gene);

    // Ensure GREEN-DB regulatory links include greendb_<std_type> in consequence
    // (direct from cohort_analysis, with INFO fallback if consequence omitted it).
    let consequence = toStringOrNull(raw.consequence);
    if (isClosest || isControlled || linkSource.includes('regulatory')) {
      const terms = new Set(
        (consequence ?? '')
          .split('&')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      if (![...terms].some((t) => t.toLowerCase().startsWith('greendb_'))) {
        const rawStdType =
          infoColumns['info_greendb_stdtype'] ??
          infoColumns['info_GREENDB_STDTYPE'] ??
          infoMap['greendb_stdtype'] ??
          infoMap['std_type'];
        if (typeof rawStdType === 'string' && rawStdType.trim()) {
          for (const tok of rawStdType.split(/[,;&|]+/)) {
            const clean = tok.trim().toLowerCase();
            if (clean && clean !== '.' && clean !== 'na') {
              terms.add(clean.startsWith('greendb_') ? clean : `greendb_${clean}`);
            }
          }
          if (terms.size > 0) {
            consequence = [...terms].join('&');
          }
        }
      }
    }

    return {
      rowKey: `${cohortMetadata.table_type}::${familyId}::${variantId}::${geneSymbol ?? ''}::${idx}`,
      family_id: familyId,
      variant_id: variantId,
      source_type: sourceType,
      chrom: toStringRequired(raw.chrom, ''),
      pos: toNumberOrNull(raw.pos) ?? 0,
      end: toNumberOrNull(raw.end) ?? 0,
      ref_allele: toStringRequired(raw.ref_allele, ''),
      alt_allele: toStringRequired(raw.alt_allele, ''),
      sv_type: toStringOrNull(raw.sv_type),
      sv_len: toNumberOrNull(raw.sv_len),
      qual: toNumberOrNull(raw.qual),
      filter_status: toStringRequired(raw.filter_status, '.'),
      passed_configured_filters: toBoolean(raw.passed_configured_filters),
      gene_symbol: geneSymbol,
      raw_gene_symbol: toStringOrNull(raw.raw_gene_symbol),
      ensembl_gene_id: toStringOrNull(raw.ensembl_gene_id),
      link_source: linkSource,
      is_closest_gene: isClosest,
      is_controlled_gene: isControlled,
      regulatory_region_ids: regulatoryRegionIds,
      regionIdsList: parseCommaList(regulatoryRegionIds),
      consequence,
      impact: toStringOrNull(raw.impact),
      transcript_id: toStringOrNull(raw.transcript_id),
      clinvar_sig: toStringOrNull(raw.clinvar_sig),
      inheritance_models: inheritanceModels,
      modelsList: parseModelsList(inheritanceModels),
      is_dominant: toBoolean(raw.is_dominant),
      is_recessive: toBoolean(raw.is_recessive),
      is_denovo: toBoolean(raw.is_denovo),
      is_compound_het: toBoolean(raw.is_compound_het),
      comp_het_partner_ids: compHetPartnerIds,
      compHetPartnersList: parseCommaList(compHetPartnerIds),
      genotypes_json: genotypesJson,
      genotypesBySample: parseGenotypesJson(genotypesJson),
      proband_gq: toNumberOrNull(raw.proband_gq),
      proband_dp: toNumberOrNull(raw.proband_dp),
      proband_ab: toNumberOrNull(raw.proband_ab),
      info_json: infoJson,
      infoMap,
      infoColumns,
    };
  });

  // Backfill sample list if metadata samples empty
  if (cohortMetadata.samples.length === 0 && rows.length > 0) {
    const sampleSet = new Set<string>();
    for (const r of rows) {
      for (const s of Object.keys(r.genotypesBySample)) sampleSet.add(s);
    }
    cohortMetadata.samples = [...sampleSet];
  }

  const infoColumnsMeta: InfoColumnMeta[] = allInfoColNames.map((colName) => {
    let kind: InfoFieldKind = schemaTypeMap.get(colName) ?? 'string';
    let min: number | undefined;
    let max: number | undefined;
    for (const row of rows) {
      const val = row.infoColumns[colName];
      if (typeof val === 'number' && Number.isFinite(val)) {
        kind = 'number';
        min = min === undefined ? val : Math.min(min, val);
        max = max === undefined ? val : Math.max(max, val);
      } else if (typeof val === 'boolean' && !schemaTypeMap.has(colName)) {
        kind = 'boolean';
      }
    }
    return {
      name: colName,
      label: colName.replace(/^info_/, ''),
      kind,
      min,
      max,
    };
  });

  return {
    id: `${cohortMetadata.table_type}::${cohortMetadata.family_id}::${fileName}`,
    fileName,
    encrypted,
    metadata: cohortMetadata,
    rowCount: rows.length,
    rows,
    infoColumns: infoColumnsMeta,
  };
}

export async function loadCohortFileBytes(
  bytes: Uint8Array,
  fileName: string,
  password?: string
): Promise<LoadedParquetFile> {
  const isEnc = isCvarenc1Bytes(bytes) || /\.enc$/i.test(fileName);
  if (isEnc) {
    if (!isCvarenc1Bytes(bytes)) {
      throw new Error(`File "${fileName}" has .enc extension but lacks CVARENC1 magic bytes.`);
    }
    const decryptedBuffer = await decryptCvarenc1(bytes, password ?? '');
    return parseParquetBuffer(decryptedBuffer, fileName, true);
  }
  const ab = bytes.slice().buffer;
  return parseParquetBuffer(ab, fileName, false);
}
