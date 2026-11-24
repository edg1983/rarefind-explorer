import { GadoColumnMapping, GadoGeneEntry, GadoTableData, VariantRow } from '../types/variant';
import { sanitizeFamilyIdFilename } from './genotypes';

export type HgncSymbolMap = Map<string, { official: string; ensg?: string }>;

export function parseHgncSymbolMapTsv(text: string): HgncSymbolMap {
  const map: HgncSymbolMap = new Map();
  const lines = text.split(/\r?\n/);
  if (lines.length === 0) return map;

  const header = lines[0].split('\t').map((h) => h.trim());
  const idxInput = header.indexOf('input_symbol');
  const idxOfficial = header.indexOf('official_symbol');
  const idxEnsg = header.indexOf('ensembl_gene_id');
  const idxAmbiguous = header.indexOf('ambiguous');
  if (idxInput < 0 || idxOfficial < 0) return map;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split('\t');
    const input = (cols[idxInput] ?? '').trim();
    const official = (cols[idxOfficial] ?? '').trim();
    const ensg = idxEnsg >= 0 ? (cols[idxEnsg] ?? '').trim() : '';
    const ambiguous = idxAmbiguous >= 0 ? (cols[idxAmbiguous] ?? '').trim().toLowerCase() === 'true' : false;
    if (!input || !official || ambiguous) continue;
    const key = input.toUpperCase();
    if (!map.has(key)) {
      map.set(key, { official, ensg: ensg || undefined });
    }
  }
  return map;
}

export function stripGadoFilenameStem(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  return base.replace(/(\.gado)?\.(txt|tsv)$/i, '');
}

export function isIgnoredGadoSidecar(fileName: string): boolean {
  const base = (fileName.split(/[\\/]/).pop() ?? fileName).toLowerCase();
  return base === 'samples.txt' || base === 'readme.txt' || base === '.ds_store';
}

export function parseGadoNumber(raw: string | undefined, delimiter: string): number | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned || /^(na|nan|null|inf|-inf|\.|-)$/i.test(cleaned)) return null;
  if (delimiter === '\t' && /^-?\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatGadoZscore(z: number | null): string {
  if (z === null || !Number.isFinite(z)) return '—';
  const normalized = z === 0 ? 0 : z;
  const fixed4 = normalized.toFixed(4);
  const trimmed = fixed4.replace(/(\.\d{2}\d*?)0+$/, '$1');
  return trimmed === '-0.00' ? '0.00' : trimmed;
}

export function detectTableDelimiter(text: string): '\t' | ',' {
  const firstNonEmpty = text
    .split(/\r?\n/)
    .find((l) => l.trim().length > 0 && !l.trim().startsWith('#'));
  if (!firstNonEmpty) return '\t';
  const tabs = (firstNonEmpty.match(/\t/g) ?? []).length;
  const commas = (firstNonEmpty.match(/,/g) ?? []).length;
  return tabs >= commas ? '\t' : ',';
}

export function splitGadoRow(line: string, delimiter: '\t' | ','): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim());
  }
  // Simple RFC-4180 aware CSV line splitter
  const cells: string[] = [];
  let curr = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        curr += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(curr.trim());
      curr = '';
    } else {
      curr += ch;
    }
  }
  cells.push(curr.trim());
  return cells;
}

export function parseGadoHeaders(text: string): {
  delimiter: '\t' | ',';
  headers: string[];
  suggestedMapping: GadoColumnMapping;
  previewRows: string[][];
} {
  const delimiter = detectTableDelimiter(text);
  const nonEmptyLines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (nonEmptyLines.length === 0) {
    return {
      delimiter,
      headers: [],
      suggestedMapping: { familyIdCol: '', hgncCol: '', ensgCol: '', zscoreCol: '', rankCol: '' },
      previewRows: [],
    };
  }

  const headers = splitGadoRow(nonEmptyLines[0].replace(/^#/, ''), delimiter);
  const findCol = (aliases: string[]): string => {
    const lowerHeaders = headers.map((h) => h.trim().toLowerCase());
    for (const alias of aliases) {
      const idx = lowerHeaders.indexOf(alias);
      if (idx >= 0) return headers[idx];
    }
    return '';
  };

  const suggestedMapping: GadoColumnMapping = {
    familyIdCol: findCol(['family_id', 'fid', 'case_id', 'caseid', 'pedigree', 'family', 'sample']),
    hgncCol: findCol(['hgnc', 'gene_symbol', 'gene', 'symbol', 'hgnc_symbol']),
    ensgCol: findCol(['ensg', 'ensembl_gene_id', 'ensembl', 'ensembl_id', 'gene_id']),
    zscoreCol: findCol(['zscore', 'z_score', 'z-score', 'gado_zscore', 'score']),
    rankCol: findCol(['rank', 'gado_rank']),
  };

  const previewRows = nonEmptyLines.slice(1, 6).map((line) => splitGadoRow(line, delimiter));
  return { delimiter, headers, suggestedMapping, previewRows };
}

function normalizeEnsg(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\.\d+$/, '').toUpperCase();
  return cleaned || null;
}

function finalizeGadoTableData(
  mode: 'folder' | 'single_table',
  rawEntriesByFamily: Map<string, GadoGeneEntry[]>,
  warnings: string[],
  loadedFiles: string[],
  hgncMap?: HgncSymbolMap
): GadoTableData {
  const entriesByFamily = new Map<string, GadoGeneEntry[]>();
  const lookupByFamily = new Map<
    string,
    { bySymbol: Map<string, GadoGeneEntry>; byEnsg: Map<string, GadoGeneEntry> }
  >();
  const gado90ByFamily = new Map<string, number | null>();

  for (const [familyId, rawList] of rawEntriesByFamily.entries()) {
    // Harmonize HGNC symbols if map supplied
    const harmonized = rawList.map((e) => {
      let harmonizedHgnc = e.hgnc;
      if (e.hgnc && hgncMap) {
        const hit = hgncMap.get(e.hgnc.toUpperCase());
        if (hit) harmonizedHgnc = hit.official;
      }
      return { ...e, harmonizedHgnc };
    });

    // Deduplicate deterministically by normalized (hgnc || ensg): prefer higher zscore, then lower rank
    const dedupMap = new Map<string, GadoGeneEntry>();
    let duplicateCount = 0;
    for (const entry of harmonized) {
      const symKey = entry.harmonizedHgnc ? `SYM:${entry.harmonizedHgnc.toUpperCase()}` : '';
      const ensgKey = entry.ensg ? `ENSG:${normalizeEnsg(entry.ensg)}` : '';
      const key = symKey || ensgKey;
      if (!key) continue;

      const existing = dedupMap.get(key);
      if (!existing) {
        dedupMap.set(key, entry);
      } else {
        duplicateCount++;
        const existingZ = existing.zscore ?? -Infinity;
        const nextZ = entry.zscore ?? -Infinity;
        const replace =
          nextZ > existingZ ||
          (nextZ === existingZ && (entry.rank ?? Infinity) < (existing.rank ?? Infinity));
        if (replace) {
          dedupMap.set(key, {
            ...entry,
            ensg: entry.ensg ?? existing.ensg,
            hgnc: entry.hgnc ?? existing.hgnc,
            harmonizedHgnc: entry.harmonizedHgnc ?? existing.harmonizedHgnc,
          });
        }
      }
    }

    if (duplicateCount > 0) {
      warnings.push(`Family "${familyId}": deduplicated ${duplicateCount} duplicate gene row(s).`);
    }

    const deduped = [...dedupMap.values()];

    // Sort by zscore desc (or rank asc) to compute percentile dynamically if needed
    const validZ = deduped
      .filter((e) => e.zscore !== null)
      .sort((a, b) => (b.zscore ?? -Infinity) - (a.zscore ?? -Infinity));
    const nValid = validZ.length;

    validZ.forEach((entry, idx) => {
      const effectiveRank = entry.rank ?? idx + 1;
      entry.rank = effectiveRank;
      entry.percentile = nValid > 0 ? Math.max(0, Math.min(1, 1 - effectiveRank / nValid)) : null;
    });

    // For entries missing Z-score but having Rank, still compute percentile if max rank known
    const maxRank = deduped.reduce((m, e) => (e.rank !== null && e.rank > m ? e.rank : m), 0);
    for (const entry of deduped) {
      if (entry.percentile === null && entry.rank !== null && maxRank > 0) {
        entry.percentile = Math.max(0, Math.min(1, 1 - entry.rank / maxRank));
      }
    }

    // 90th percentile Z-score marker (gado90)
    let gado90: number | null = null;
    if (nValid > 0) {
      const asc = validZ.map((e) => e.zscore!).sort((a, b) => a - b);
      const pos90 = Math.min(asc.length - 1, Math.floor(0.9 * (asc.length - 1)));
      gado90 = asc[pos90];
    }
    gado90ByFamily.set(familyId, gado90);

    const bySymbol = new Map<string, GadoGeneEntry>();
    const byEnsg = new Map<string, GadoGeneEntry>();
    for (const entry of deduped) {
      if (entry.harmonizedHgnc) bySymbol.set(entry.harmonizedHgnc.toUpperCase(), entry);
      if (entry.hgnc && !bySymbol.has(entry.hgnc.toUpperCase())) {
        bySymbol.set(entry.hgnc.toUpperCase(), entry);
      }
      const normE = normalizeEnsg(entry.ensg);
      if (normE) byEnsg.set(normE, entry);
    }

    entriesByFamily.set(familyId, deduped);
    lookupByFamily.set(familyId, { bySymbol, byEnsg });
  }

  return {
    mode,
    entriesByFamily,
    lookupByFamily,
    gado90ByFamily,
    warnings,
    loadedFiles,
  };
}

export function parseGadoFolderFiles(
  files: Array<{ name: string; content: string }>,
  knownFamilyIds: string[],
  hgncMap?: HgncSymbolMap
): GadoTableData {
  const warnings: string[] = [];
  const loadedFiles: string[] = [];
  const rawByFamily = new Map<string, GadoGeneEntry[]>();

  // Map sanitized stems -> exact family_id
  const stemToFamily = new Map<string, string>();
  for (const fid of knownFamilyIds) {
    stemToFamily.set(fid, fid);
    stemToFamily.set(fid.toLowerCase(), fid);
    stemToFamily.set(sanitizeFamilyIdFilename(fid), fid);
    stemToFamily.set(sanitizeFamilyIdFilename(fid).toLowerCase(), fid);
  }

  for (const file of files) {
    if (isIgnoredGadoSidecar(file.name)) continue;

    const { delimiter, headers, suggestedMapping } = parseGadoHeaders(file.content);
    if (headers.length < 2 || (!suggestedMapping.hgncCol && !suggestedMapping.ensgCol)) {
      warnings.push(`Skipped "${file.name}": missing GADO gene columns (Hgnc/Ensg).`);
      continue;
    }

    const stem = stripGadoFilenameStem(file.name);
    const resolvedFid = stemToFamily.get(stem) ?? stemToFamily.get(stem.toLowerCase()) ?? stem;
    if (knownFamilyIds.length > 0 && !knownFamilyIds.includes(resolvedFid)) {
      warnings.push(`File "${file.name}" mapped to family "${resolvedFid}" (not found in currently loaded Parquet families).`);
    }

    const idxHgnc = suggestedMapping.hgncCol ? headers.indexOf(suggestedMapping.hgncCol) : -1;
    const idxEnsg = suggestedMapping.ensgCol ? headers.indexOf(suggestedMapping.ensgCol) : -1;
    const idxZ = suggestedMapping.zscoreCol ? headers.indexOf(suggestedMapping.zscoreCol) : -1;
    const idxRank = suggestedMapping.rankCol ? headers.indexOf(suggestedMapping.rankCol) : -1;

    const lines = file.content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const list = rawByFamily.get(resolvedFid) ?? [];

    for (let i = 1; i < lines.length; i++) {
      const cols = splitGadoRow(lines[i], delimiter);
      const hgncRaw = idxHgnc >= 0 ? cols[idxHgnc]?.trim() : '';
      const ensgRaw = idxEnsg >= 0 ? cols[idxEnsg]?.trim() : '';
      const hgnc = hgncRaw && !/^(na|nan|\.)$/i.test(hgncRaw) ? hgncRaw : null;
      const ensg = ensgRaw && !/^(na|nan|\.)$/i.test(ensgRaw) ? ensgRaw : null;
      if (!hgnc && !ensg) continue;

      const zscore = idxZ >= 0 ? parseGadoNumber(cols[idxZ], delimiter) : null;
      const rank = idxRank >= 0 ? parseGadoNumber(cols[idxRank], delimiter) : null;

      list.push({
        familyId: resolvedFid,
        ensg,
        hgnc,
        harmonizedHgnc: hgnc,
        zscore,
        rank,
        percentile: null,
      });
    }

    rawByFamily.set(resolvedFid, list);
    loadedFiles.push(file.name);
  }

  return finalizeGadoTableData('folder', rawByFamily, warnings, loadedFiles, hgncMap);
}

export function parseGadoSingleTable(
  text: string,
  fileName: string,
  mapping: GadoColumnMapping,
  knownFamilyIds: string[],
  hgncMap?: HgncSymbolMap
): GadoTableData {
  const warnings: string[] = [];
  const { delimiter, headers } = parseGadoHeaders(text);
  const rawByFamily = new Map<string, GadoGeneEntry[]>();

  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (headers.length < 2 || lines.length < 2) {
    warnings.push(
      'Invalid or malformed GADO table: expected at least 2 columns and 1 data row.'
    );
    return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
  }

  const idxFid = mapping.familyIdCol ? headers.indexOf(mapping.familyIdCol) : -1;
  const idxHgnc = mapping.hgncCol ? headers.indexOf(mapping.hgncCol) : -1;
  const idxEnsg = mapping.ensgCol ? headers.indexOf(mapping.ensgCol) : -1;
  const idxZ = mapping.zscoreCol ? headers.indexOf(mapping.zscoreCol) : -1;
  const idxRank = mapping.rankCol ? headers.indexOf(mapping.rankCol) : -1;

  if (idxFid < 0) {
    warnings.push(`Selected Family ID column "${mapping.familyIdCol}" was not found in table header.`);
    return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
  }
  if (idxHgnc < 0 && idxEnsg < 0) {
    warnings.push('At least one of Hgnc or Ensg column must be mapped.');
    return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
  }
  if (idxFid === idxHgnc || idxFid === idxEnsg) {
    warnings.push(
      `Invalid column mapping: Family ID column "${mapping.familyIdCol}" cannot be the same as a gene column.`
    );
    return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
  }
  if (idxZ < 0 && idxRank < 0) {
    warnings.push('Invalid GADO table: missing required Z-score or Rank column.');
    return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
  }

  const unknownFids = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = splitGadoRow(lines[i], delimiter);
    const fid = (cols[idxFid] ?? '').trim();
    if (!fid) continue;
    if (knownFamilyIds.length > 0 && !knownFamilyIds.includes(fid)) {
      unknownFids.add(fid);
    }

    const hgncRaw = idxHgnc >= 0 ? cols[idxHgnc]?.trim() : '';
    const ensgRaw = idxEnsg >= 0 ? cols[idxEnsg]?.trim() : '';
    const hgnc = hgncRaw && !/^(na|nan|\.)$/i.test(hgncRaw) ? hgncRaw : null;
    const ensg = ensgRaw && !/^(na|nan|\.)$/i.test(ensgRaw) ? ensgRaw : null;
    if (!hgnc && !ensg) continue;

    const zscore = idxZ >= 0 ? parseGadoNumber(cols[idxZ], delimiter) : null;
    const rank = idxRank >= 0 ? parseGadoNumber(cols[idxRank], delimiter) : null;

    const list = rawByFamily.get(fid) ?? [];
    list.push({
      familyId: fid,
      ensg,
      hgnc,
      harmonizedHgnc: hgnc,
      zscore,
      rank,
      percentile: null,
    });
    rawByFamily.set(fid, list);
  }

  if (unknownFids.size > 0) {
    const matchedCount = [...rawByFamily.keys()].filter((fid) => knownFamilyIds.includes(fid)).length;
    const matchNote = matchedCount === 0 ? ' (no matching families found)' : '';
    warnings.push(
      `GADO table includes family IDs not found in loaded Parquet files${matchNote}: ${[...unknownFids].slice(0, 5).join(', ')}`
    );
  }

  return finalizeGadoTableData('single_table', rawByFamily, warnings, [fileName], hgncMap);
}

export function matchGadoForRow(
  row: VariantRow,
  gadoData: GadoTableData | null
): GadoGeneEntry | null {
  if (!gadoData) return null;
  const famLookup =
    gadoData.lookupByFamily.get(row.family_id) ??
    gadoData.lookupByFamily.get(sanitizeFamilyIdFilename(row.family_id));
  if (!famLookup) return null;

  if (row.gene_symbol) {
    const hit = famLookup.bySymbol.get(row.gene_symbol.toUpperCase());
    if (hit) return hit;
  }
  if (row.raw_gene_symbol) {
    const hit = famLookup.bySymbol.get(row.raw_gene_symbol.toUpperCase());
    if (hit) return hit;
  }
  if (row.ensembl_gene_id) {
    const normE = normalizeEnsg(row.ensembl_gene_id);
    if (normE) {
      const hit = famLookup.byEnsg.get(normE);
      if (hit) return hit;
    }
  }
  return null;
}
