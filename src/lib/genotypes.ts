import { PedSample, SampleGenotype, VariantRow, Zygosity } from '../types/variant';

export function parseGenotypesJson(raw: unknown): Record<string, SampleGenotype> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, SampleGenotype> = {};
    for (const [iid, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const gt = typeof rec.gt === 'string' ? rec.gt : './.';
      const entry: SampleGenotype = { gt };
      if (typeof rec.gq === 'number' && Number.isFinite(rec.gq)) entry.gq = rec.gq;
      if (typeof rec.dp === 'number' && Number.isFinite(rec.dp)) entry.dp = rec.dp;
      if (typeof rec.ab === 'number' && Number.isFinite(rec.ab)) entry.ab = rec.ab;
      if (Array.isArray(rec.ad)) entry.ad = rec.ad.map((n) => Number(n));
      if (Array.isArray(rec.pr)) entry.pr = rec.pr.map((n) => Number(n));
      if (Array.isArray(rec.sr)) entry.sr = rec.sr.map((n) => Number(n));
      out[iid] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

export function normalizeChromName(chrom: string): string {
  const c = chrom.trim().replace(/^chr/i, '').toUpperCase();
  return c === 'MT' ? 'M' : c;
}

export function isSexChromX(chrom: string): boolean {
  return normalizeChromName(chrom) === 'X';
}

export function isSexChromY(chrom: string): boolean {
  return normalizeChromName(chrom) === 'Y';
}

export function classifyZygosity(gt: string | undefined, chrom?: string, sex?: number): Zygosity {
  if (!gt) return 'missing';
  const trimmed = gt.trim();
  if (!trimmed || trimmed === '.' || trimmed === './.' || trimmed === '.|.') {
    return 'missing';
  }
  const alleles = trimmed.split(/[\/|]/).map((a) => a.trim());
  if (alleles.some((a) => a === '.' || a === '')) {
    // Partial missing like ./1 or 1/.
    const nonMissing = alleles.filter((a) => a !== '.' && a !== '');
    if (nonMissing.length === 0) return 'missing';
    if (nonMissing.some((a) => Number(a) > 0)) return 'het';
    return 'hom_ref';
  }

  const nums = alleles.map((a) => Number(a));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return 'missing';

  if (nums.length === 1) {
    if (nums[0] === 0) return 'hom_ref';
    return 'hemizygous';
  }

  const allZero = nums.every((n) => n === 0);
  if (allZero) return 'hom_ref';

  const allPositiveSame = nums.every((n) => n > 0 && n === nums[0]);
  if (allPositiveSame) {
    if (chrom && sex === 1 && (isSexChromX(chrom) || isSexChromY(chrom))) {
      return 'hemizygous';
    }
    return 'hom_alt';
  }

  return 'het';
}

export function genotypeToDosageCode(z: Zygosity): '0' | '1' | '2' | 'NA' {
  switch (z) {
    case 'hom_ref':
      return '0';
    case 'het':
      return '1';
    case 'hom_alt':
    case 'hemizygous':
      return '2';
    case 'missing':
      return 'NA';
  }
}

export function chromSortRank(chrom: string): number {
  const c = normalizeChromName(chrom);
  if (/^\d+$/.test(c)) return Number(c);
  if (c === 'X') return 23;
  if (c === 'Y') return 24;
  if (c === 'M') return 25;
  return 100;
}

export function compareChrom(a: string, b: string): number {
  const ra = chromSortRank(a);
  const rb = chromSortRank(b);
  if (ra !== rb) return ra - rb;
  return a.localeCompare(b, undefined, { numeric: true });
}

export function compareVariantsGenomic(a: VariantRow, b: VariantRow): number {
  const c = compareChrom(a.chrom, b.chrom);
  if (c !== 0) return c;
  if (a.pos !== b.pos) return a.pos - b.pos;
  return a.variant_id.localeCompare(b.variant_id);
}

export function findPrimaryProband(pedigree: PedSample[], samples: string[]): PedSample | null {
  if (pedigree.length === 0) return null;
  const affected = pedigree.filter((p) => p.phenotype === 2);
  if (affected.length > 0) {
    const child = affected.find((p) => (p.pid && p.pid !== '0') || (p.mid && p.mid !== '0'));
    return child ?? affected[0];
  }
  const bySampleOrder = samples.map((s) => pedigree.find((p) => p.iid === s)).find(Boolean);
  return bySampleOrder ?? pedigree[0];
}

export function formatGenotypesSummary(row: VariantRow, sampleOrder?: string[]): string {
  const keys = sampleOrder && sampleOrder.length > 0 ? sampleOrder : Object.keys(row.genotypesBySample);
  return keys
    .map((iid) => {
      const g = row.genotypesBySample[iid];
      if (!g) return `${iid}:./.`;
      const extras: string[] = [];
      if (g.gq !== undefined) extras.push(`GQ=${g.gq}`);
      if (g.dp !== undefined) extras.push(`DP=${g.dp}`);
      if (g.ab !== undefined) extras.push(`AB=${g.ab.toFixed(2)}`);
      return extras.length > 0 ? `${iid}:${g.gt}(${extras.join(',')})` : `${iid}:${g.gt}`;
    })
    .join('; ');
}

export function sanitizeFamilyIdFilename(fid: string): string {
  const cleaned = fid
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'family';
}
