import { BedInterval, PedSample, RohParams, RohRegion, VariantRow } from '../types/variant';
import {
  classifyZygosity,
  compareChrom,
  findPrimaryProband,
  normalizeChromName,
} from './genotypes';

export const DEFAULT_ROH_PARAMS: RohParams = {
  minVariants: 3,
  minSpanBp: 100_000,
  maxGapBp: 5_000_000,
  minHomRatio: 0.85,
  includeHemizygousX: false,
};

const APPROX_GENOME_BP = 3_088_269_832;

export function parseBedText(text: string): { intervals: BedInterval[]; warnings: string[] } {
  const intervals: BedInterval[] = [];
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('track ') || line.startsWith('browser ')) {
      return;
    }
    const cols = line.split(/\s+/);
    if (cols.length < 3) {
      warnings.push(`Line ${index + 1}: expected at least 3 columns (chrom, start, end).`);
      return;
    }
    const chrom = cols[0];
    const start0 = Number(cols[1]);
    const end = Number(cols[2]);
    if (!Number.isFinite(start0) || !Number.isFinite(end) || start0 < 0 || end <= start0) {
      warnings.push(`Line ${index + 1}: invalid BED coordinates "${cols[1]}..${cols[2]}".`);
      return;
    }
    const sample = cols[3] && cols[3] !== '.' ? cols[3] : undefined;
    intervals.push({
      chrom,
      start: start0 + 1, // convert 0-based half-open to 1-based inclusive
      end,
      sample,
    });
  });

  return { intervals, warnings };
}

export type IntervalIndex = Map<string, BedInterval[]>;

export function buildIntervalIndex(intervals: BedInterval[]): IntervalIndex {
  const byChrom = new Map<string, BedInterval[]>();
  for (let i = 0; i < intervals.length; i++) {
    const iv = intervals[i];
    const key = normalizeChromName(iv.chrom);
    let list = byChrom.get(key);
    if (!list) {
      list = [];
      byChrom.set(key, list);
    }
    list.push(iv);
  }

  for (const [chrom, list] of byChrom.entries()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged: BedInterval[] = [{ ...list[0] }];
    for (let i = 1; i < list.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = list[i];
      if (curr.start <= prev.end) {
        if (curr.end > prev.end) prev.end = curr.end;
      } else {
        merged.push({ ...curr });
      }
    }
    byChrom.set(chrom, merged);
  }
  return byChrom;
}

export function variantOverlapsIndexedIntervals(
  row: VariantRow,
  index: IntervalIndex
): boolean {
  if (index.size === 0) return false;
  const list = index.get(normalizeChromName(row.chrom));
  if (!list || list.length === 0) return false;
  const vStart = row.pos;
  const vEnd = Math.max(row.pos, row.end);

  let lo = 0;
  let hi = list.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].start <= vEnd) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx >= 0 && list[idx].end >= vStart;
}

export function variantOverlapsIntervals(row: VariantRow, intervals: BedInterval[]): boolean {
  if (intervals.length === 0) return false;
  const vChrom = normalizeChromName(row.chrom);
  const vStart = row.pos;
  const vEnd = Math.max(row.pos, row.end);
  return intervals.some(
    (iv) => normalizeChromName(iv.chrom) === vChrom && vStart <= iv.end && vEnd >= iv.start
  );
}

export function intersectIntervalLists(lists: BedInterval[][]): BedInterval[] {
  if (lists.length === 0) return [];
  if (lists.length === 1) return lists[0];

  let current = mergeIntervals(lists[0]);
  for (let i = 1; i < lists.length; i++) {
    const nextMerged = mergeIntervals(lists[i]);
    const intersected: BedInterval[] = [];
    for (const a of current) {
      const aChrom = normalizeChromName(a.chrom);
      for (const b of nextMerged) {
        if (normalizeChromName(b.chrom) !== aChrom) continue;
        const start = Math.max(a.start, b.start);
        const end = Math.min(a.end, b.end);
        if (start <= end) {
          intersected.push({ chrom: a.chrom, start, end, sample: 'AFFECTED_SHARED' });
        }
      }
    }
    current = mergeIntervals(intersected);
    if (current.length === 0) break;
  }
  return current;
}

export function mergeIntervals(intervals: BedInterval[]): BedInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => {
    const c = compareChrom(a.chrom, b.chrom);
    return c !== 0 ? c : a.start - b.start || a.end - b.end;
  });
  const merged: BedInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (normalizeChromName(prev.chrom) === normalizeChromName(curr.chrom) && curr.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

export function computeAffectedSharedRohIntervals(
  bedIntervals: BedInterval[],
  pedigree: PedSample[]
): BedInterval[] {
  const affectedSamples = pedigree.filter((p) => p.phenotype === 2).map((p) => p.iid);
  const bySample = new Map<string, BedInterval[]>();
  for (const iv of bedIntervals) {
    if (!iv.sample) continue;
    const list = bySample.get(iv.sample) ?? [];
    list.push(iv);
    bySample.set(iv.sample, list);
  }
  const targetLists = affectedSamples
    .map((iid) => bySample.get(iid))
    .filter((list): list is BedInterval[] => Boolean(list && list.length > 0));

  if (targetLists.length === 0) return [];
  return intersectIntervalLists(targetLists);
}

export function detectClientRohRegions(
  rows: VariantRow[],
  pedigree: PedSample[],
  samples: string[],
  params: RohParams
): RohRegion[] {
  if (rows.length === 0) return [];

  // Deduplicate by distinct (family_id, variant_id, coordinates/alleles) so multi-gene rows don't inflate variantCount
  const distinctByFamily = new Map<string, Map<string, VariantRow>>();
  const rowDistinctKey = (row: VariantRow) =>
    `${row.variant_id}::${row.chrom}:${row.pos}:${row.end}:${row.ref_allele}:${row.alt_allele}`;
  for (const row of rows) {
    let fMap = distinctByFamily.get(row.family_id);
    if (!fMap) {
      fMap = new Map<string, VariantRow>();
      distinctByFamily.set(row.family_id, fMap);
    }
    const dKey = rowDistinctKey(row);
    if (!fMap.has(dKey)) {
      fMap.set(dKey, row);
    }
  }

  // Collect genes per distinct variant
  const genesByVar = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.gene_symbol) continue;
    const key = `${row.family_id}::${rowDistinctKey(row)}`;
    const set = genesByVar.get(key) ?? new Set<string>();
    set.add(row.gene_symbol);
    genesByVar.set(key, set);
  }

  const regions: RohRegion[] = [];

  for (const [familyId, varMap] of distinctByFamily.entries()) {
    let famSeqId = 1;
    const byFid = pedigree.filter((p) => p.fid === familyId);
    const famPed = byFid.length > 0 ? byFid : pedigree.length > 0 ? [] : pedigree;
    let targetSample = params.probandSampleId;
    if (!targetSample || targetSample === 'AUTO') {
      const proband = findPrimaryProband(famPed, samples);
      targetSample = proband?.iid ?? famPed[0]?.iid ?? samples[0];
    }
    if (!targetSample) continue;
    const sampleMeta = famPed.find((p) => p.iid === targetSample);

    // Group distinct variants by chromosome
    const byChrom = new Map<string, VariantRow[]>();
    for (const v of varMap.values()) {
      const list = byChrom.get(v.chrom) ?? [];
      list.push(v);
      byChrom.set(v.chrom, list);
    }

    const sortedChroms = [...byChrom.keys()].sort(compareChrom);

    for (const chrom of sortedChroms) {
      const chromVars = byChrom.get(chrom)!.sort((a, b) => a.pos - b.pos);
      const classified = chromVars
        .map((v) => {
          const gt = v.genotypesBySample[targetSample!]?.gt;
          const z = classifyZygosity(gt, v.chrom, sampleMeta?.sex);
          const isHom = z === 'hom_alt' || (params.includeHemizygousX && z === 'hemizygous');
          return { v, z, isHom };
        })
        .filter((item) => item.z !== 'missing');

      let i = 0;
      while (i < classified.length) {
        if (!classified[i].isHom) {
          i++;
          continue;
        }

        // Start candidate homozygous run at index i
        let runEndIdx = i;
        let lastHomIdx = i;
        let homCount = 1;
        let totalCount = 1;

        for (let j = i + 1; j < classified.length; j++) {
          const gap = classified[j].v.pos - classified[j - 1].v.pos;
          if (gap > params.maxGapBp) break;

          if (classified[j].isHom) {
            const newHom = homCount + 1;
            const newTotal = totalCount + 1;
            if (newHom / newTotal >= params.minHomRatio) {
              homCount = newHom;
              totalCount = newTotal;
              runEndIdx = j;
              lastHomIdx = j;
            } else {
              break;
            }
          } else {
            // Heterozygous site: only allow if minHomRatio < 1 and we don't immediately dip permanently
            if (params.minHomRatio >= 1) break;
            // Look ahead to see if another hom variant within maxGapBp recovers ratio
            const nextTotal = totalCount + 1;
            if (homCount / nextTotal >= params.minHomRatio) {
              totalCount = nextTotal;
            } else {
              break;
            }
          }
        }

        // Trim back to lastHomIdx
        const slice = classified.slice(i, lastHomIdx + 1);
        const actualHomCount = slice.filter((x) => x.isHom).length;
        const actualTotal = slice.length;
        const actualRatio = actualTotal > 0 ? actualHomCount / actualTotal : 0;
        const startPos = slice[0].v.pos;
        const endPos = Math.max(slice[slice.length - 1].v.pos, slice[slice.length - 1].v.end);
        const spanBp = endPos - startPos;

        if (
          actualHomCount >= params.minVariants &&
          spanBp >= params.minSpanBp &&
          actualRatio >= params.minHomRatio
        ) {
          const geneSet = new Set<string>();
          for (const item of slice) {
            const gs = genesByVar.get(`${familyId}::${rowDistinctKey(item.v)}`);
            if (gs) gs.forEach((g) => geneSet.add(g));
          }
          regions.push({
            id: `${familyId}_ROH_${famSeqId++}`,
            familyId,
            sampleId: targetSample,
            chrom,
            start: startPos,
            end: endPos,
            lengthBp: spanBp,
            variantCount: actualHomCount,
            homCount: actualHomCount,
            homRatio: actualRatio,
            genes: [...geneSet].sort(),
            source: 'computed',
          });
          i = runEndIdx + 1;
        } else {
          i++;
        }
      }
    }
  }

  return regions;
}

export function summarizeRohRegions(regions: RohRegion[]): {
  sizeBins: { small: number; medium: number; large: number };
  fractionBySample: Array<{ sampleId: string; totalBp: number; fraction: number }>;
} {
  let small = 0;
  let medium = 0;
  let large = 0;
  const bpBySample = new Map<string, number>();

  for (const r of regions) {
    if (r.lengthBp < 500_000) small++;
    else if (r.lengthBp < 2_000_000) medium++;
    else large++;
    bpBySample.set(r.sampleId, (bpBySample.get(r.sampleId) ?? 0) + r.lengthBp);
  }

  const fractionBySample = [...bpBySample.entries()].map(([sampleId, totalBp]) => ({
    sampleId,
    totalBp,
    fraction: totalBp / APPROX_GENOME_BP,
  }));

  return { sizeBins: { small, medium, large }, fractionBySample };
}
