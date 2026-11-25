import { describe, expect, it } from 'vitest';
import {
  computeAffectedSharedRohIntervals,
  DEFAULT_ROH_PARAMS,
  detectClientRohRegions,
  parseBedText,
} from '../../src/lib/roh';
import { makeTestRow, TRIO_PEDIGREE } from './rowFactory';

describe('ROH detector & BED intersection', () => {
  it('detects homozygous runs and breaks on heterozygous or large gaps', () => {
    const hom1 = makeTestRow({
      variant_id: 'v1',
      chrom: 'chr2',
      pos: 100_000,
      end: 100_000,
      gene_symbol: 'G1',
      genotypesBySample: { PROBAND: { gt: '1/1' } },
    });
    const hom2 = makeTestRow({
      variant_id: 'v2',
      chrom: 'chr2',
      pos: 220_000,
      end: 220_000,
      gene_symbol: 'G1',
      genotypesBySample: { PROBAND: { gt: '1/1' } },
    });
    const hom3 = makeTestRow({
      variant_id: 'v3',
      chrom: 'chr2',
      pos: 360_000,
      end: 360_000,
      gene_symbol: 'G2',
      genotypesBySample: { PROBAND: { gt: '1/1' } },
    });
    const hetBreak = makeTestRow({
      variant_id: 'v4',
      chrom: 'chr2',
      pos: 400_000,
      end: 400_000,
      gene_symbol: 'G3',
      genotypesBySample: { PROBAND: { gt: '0/1' } },
    });

    const regions = detectClientRohRegions(
      [hom1, hom2, hom3, hetBreak],
      TRIO_PEDIGREE,
      ['PROBAND', 'DAD', 'MOM'],
      { ...DEFAULT_ROH_PARAMS, minHomRatio: 1.0 }
    );
    expect(regions.length).toBe(1);
    expect(regions[0].chrom).toBe('chr2');
    expect(regions[0].start).toBe(100_000);
    expect(regions[0].end).toBe(360_000);
    expect(regions[0].variantCount).toBe(3);
    expect(regions[0].genes).toEqual(['G1', 'G2']);
  });

  it('parses ROH BED and computes AFFECTED_SHARED intersection across affected siblings', () => {
    const bedText = [
      '# header',
      'chr1\t1000\t5000\tSIB1',
      'chr1\t3000\t8000\tSIB2',
      'chr2\t100\t200\tUNAFF',
    ].join('\n');
    const { intervals, warnings } = parseBedText(bedText);
    expect(warnings).toEqual([]);
    expect(intervals.length).toBe(3);

    const ped = [
      { fid: 'F1', iid: 'SIB1', pid: '0', mid: '0', sex: 1, phenotype: 2 },
      { fid: 'F1', iid: 'SIB2', pid: '0', mid: '0', sex: 2, phenotype: 2 },
      { fid: 'F1', iid: 'UNAFF', pid: '0', mid: '0', sex: 1, phenotype: 1 },
    ];
    const shared = computeAffectedSharedRohIntervals(intervals, ped);
    expect(shared.length).toBe(1);
    expect(shared[0].start).toBe(3001);
    expect(shared[0].end).toBe(5000);
  });

  it('T-G9: emits family-scoped unique ROH IDs and isolates multi-family pedigrees', () => {
    const mkHom = (fid: string, iid: string, pos: number) =>
      makeTestRow({
        family_id: fid,
        variant_id: `chr1:${pos}:A:G`,
        chrom: 'chr1',
        pos,
        end: pos,
        genotypesBySample: { [iid]: { gt: '1/1' } },
      });

    const pedBoth = [
      { fid: 'FAM1', iid: 'P1', pid: '0', mid: '0', sex: 1, phenotype: 2 },
      { fid: 'FAM2', iid: 'P2', pid: '0', mid: '0', sex: 1, phenotype: 2 },
    ];
    const fam1Rows = [mkHom('FAM1', 'P1', 100_000), mkHom('FAM1', 'P1', 200_000), mkHom('FAM1', 'P1', 350_000)];
    const fam2Rows = [mkHom('FAM2', 'P2', 100_000), mkHom('FAM2', 'P2', 200_000), mkHom('FAM2', 'P2', 350_000)];

    const r1 = detectClientRohRegions(fam1Rows, pedBoth, ['P1', 'P2'], {
      ...DEFAULT_ROH_PARAMS,
      minHomRatio: 1.0,
    });
    const r2 = detectClientRohRegions(fam2Rows, pedBoth, ['P1', 'P2'], {
      ...DEFAULT_ROH_PARAMS,
      minHomRatio: 1.0,
    });
    expect(r1).toHaveLength(1);
    expect(r2).toHaveLength(1);
    expect(r1[0].id).toBe('FAM1_ROH_1');
    expect(r2[0].id).toBe('FAM2_ROH_1');
    expect(r1[0].sampleId).toBe('P1');
    expect(r2[0].sampleId).toBe('P2');

    // FAM1 rows with FAM2-only pedigree must not pick FAM2 sample
    const rWrongPed = detectClientRohRegions(
      fam1Rows,
      [{ fid: 'FAM2', iid: 'P2', pid: '0', mid: '0', sex: 1, phenotype: 2 }],
      ['P1'],
      { ...DEFAULT_ROH_PARAMS, minHomRatio: 1.0 }
    );
    expect(rWrongPed).toHaveLength(1);
    expect(rWrongPed[0].sampleId).toBe('P1');
  });
});
