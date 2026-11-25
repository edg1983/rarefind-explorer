import { describe, expect, it } from 'vitest';
import {
  applySegregationPreset,
  computeFilterFunnel,
  createDefaultFilterState,
  createDefaultSegregationConfig,
  evaluateDynamicInfoFilter,
  evaluateGqFilter,
  filterVariants,
  hasRowInfoRohFlag,
} from '../../src/lib/filters';
import { makeTestRow, TRIO_PEDIGREE } from './rowFactory';

describe('Variant filtering engine', () => {
  const pedMap = new Map([['FAM1', TRIO_PEDIGREE]]);
  const baseCtx = {
    pedigreeByFamily: pedMap,
    customGenes: new Set(['GENE_CUSTOM']),
    gadoData: null,
    rohIntervalsByFamily: new Map(),
    customBedIntervals: [],
  };

  it('filters by inheritance models (ANY, ALL, EXACT)', () => {
    const rDom = makeTestRow({ variant_id: 'v1', modelsList: ['dominant'], inheritance_models: 'dominant' });
    const rDnmDom = makeTestRow({
      variant_id: 'v2',
      modelsList: ['dominant', 'denovo'],
      inheritance_models: 'dominant,denovo',
    });

    const fAny = createDefaultFilterState();
    fAny.inheritanceModels = ['denovo'];
    fAny.inheritanceMode = 'ANY';
    expect(filterVariants([rDom, rDnmDom], fAny, baseCtx).map((r) => r.variant_id)).toEqual(['v2']);

    const fAll = createDefaultFilterState();
    fAll.inheritanceModels = ['dominant', 'denovo'];
    fAll.inheritanceMode = 'ALL';
    expect(filterVariants([rDom, rDnmDom], fAll, baseCtx).map((r) => r.variant_id)).toEqual(['v2']);

    const fExact = createDefaultFilterState();
    fExact.inheritanceModels = ['dominant'];
    fExact.inheritanceMode = 'EXACT';
    expect(filterVariants([rDom, rDnmDom], fExact, baseCtx).map((r) => r.variant_id)).toEqual(['v1']);
  });

  it('separates closest-gene vs controlled-gene regulatory provenance', () => {
    const rCoding = makeTestRow({ variant_id: 'v1', link_source: 'coding', is_closest_gene: false, is_controlled_gene: false });
    const rClosest = makeTestRow({
      variant_id: 'v2',
      link_source: 'regulatory_closest',
      is_closest_gene: true,
      is_controlled_gene: false,
    });
    const rCtrl = makeTestRow({
      variant_id: 'v3',
      link_source: 'regulatory_controlled',
      is_closest_gene: false,
      is_controlled_gene: true,
    });

    const fClosest = createDefaultFilterState();
    fClosest.provenanceMode = 'regulatory_closest';
    expect(filterVariants([rCoding, rClosest, rCtrl], fClosest, baseCtx).map((r) => r.variant_id)).toEqual(['v2']);

    const fCtrl = createDefaultFilterState();
    fCtrl.provenanceMode = 'regulatory_controlled';
    expect(filterVariants([rCoding, rClosest, rCtrl], fCtrl, baseCtx).map((r) => r.variant_id)).toEqual(['v3']);
  });

  it('evaluates dynamic info_* numeric min/max and includeMissing toggle', () => {
    const rLowAf = makeTestRow({ variant_id: 'v1', infoColumns: { info_gnomad_af: 0.0005 } });
    const rHighAf = makeTestRow({ variant_id: 'v2', infoColumns: { info_gnomad_af: 0.05 } });
    const rMissingAf = makeTestRow({ variant_id: 'v3', infoColumns: { info_gnomad_af: null } });

    const fKeepMissing = createDefaultFilterState();
    fKeepMissing.infoFilters = {
      info_gnomad_af: { min: '', max: '0.01', text: '', boolValue: 'any', includeMissing: true },
    };
    expect(
      filterVariants([rLowAf, rHighAf, rMissingAf], fKeepMissing, baseCtx).map((r) => r.variant_id)
    ).toEqual(['v1', 'v3']);

    const fDropMissing = createDefaultFilterState();
    fDropMissing.infoFilters = {
      info_gnomad_af: { min: '', max: '0.01', text: '', boolValue: 'any', includeMissing: false },
    };
    expect(
      filterVariants([rLowAf, rHighAf, rMissingAf], fDropMissing, baseCtx).map((r) => r.variant_id)
    ).toEqual(['v1']);
  });

  it('exempts SVs from GQ threshold when excludeSvFromGq=true and filters by segregation/genotype matrix', () => {
    const rSvNoGq = makeTestRow({
      variant_id: 'sv1',
      source_type: 'sv',
      proband_gq: null,
      genotypesBySample: { PROBAND: { gt: '0/1', dp: 30 }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
    });
    const rSmallLowGq = makeTestRow({
      variant_id: 'sm1',
      source_type: 'small',
      proband_gq: 12,
      genotypesBySample: { PROBAND: { gt: '0/1', gq: 12 }, DAD: { gt: '0/0', gq: 30 }, MOM: { gt: '0/0', gq: 30 } },
    });

    const fGq = createDefaultFilterState();
    fGq.minProbandGq = '20';
    fGq.excludeSvFromGq = true;
    expect(filterVariants([rSvNoGq, rSmallLowGq], fGq, baseCtx).map((r) => r.variant_id)).toEqual(['sv1']);

    // Segregation preset perfect_recessive
    const rRec = makeTestRow({
      variant_id: 'rec1',
      modelsList: ['recessive'],
      genotypesBySample: {
        PROBAND: { gt: '1/1', gq: 50 },
        DAD: { gt: '0/1', gq: 40 },
        MOM: { gt: '0/1', gq: 40 },
      },
    });
    const fRec = createDefaultFilterState();
    fRec.segregation = applySegregationPreset(createDefaultSegregationConfig(), 'perfect_recessive');
    expect(filterVariants([rSvNoGq, rRec], fRec, baseCtx).map((r) => r.variant_id)).toEqual(['rec1']);

    // Per-sample genotype matrix filter
    const fGeno = createDefaultFilterState();
    fGeno.segregation = {
      ...createDefaultSegregationConfig(),
      applyMode: 'genotype_only',
      sampleGenotypes: {
        PROBAND: { expected: '2', allowNA: false },
        MOM: { expected: '1', allowNA: false },
      },
    };
    expect(filterVariants([rSvNoGq, rRec], fGeno, baseCtx).map((r) => r.variant_id)).toEqual(['rec1']);
  });

  it('computes sequential filter funnel stages cleanly', () => {
    const rows = [
      makeTestRow({ variant_id: 'v1', source_type: 'small', impact: 'HIGH' }),
      makeTestRow({ variant_id: 'v2', source_type: 'sv', impact: 'HIGH', link_source: 'coding' }),
      makeTestRow({ variant_id: 'v3', source_type: 'small', impact: 'LOW', link_source: 'regulatory_closest', is_closest_gene: true }),
    ];
    const f = createDefaultFilterState();
    f.impacts = ['HIGH'];
    const funnel = computeFilterFunnel(rows, f, baseCtx);
    expect(funnel[0].total).toBe(3);
    expect(funnel[funnel.length - 1].total).toBe(2);
    expect(funnel[funnel.length - 1].structural).toBe(1);
  });

  it('honors VCF boolean info_roh flag when rohOnly=true and minRohKb=0, and applies * BED fallback consistently', () => {
    const rInfoRohCol = makeTestRow({
      variant_id: 'v_info_roh_col',
      chrom: 'chr11',
      pos: 76850000,
      end: 76850000,
      infoColumns: { info_roh: true },
      infoMap: { roh: true },
    });
    const rInfoUpperMap = makeTestRow({
      variant_id: 'v_info_roh_upper',
      chrom: 'chr12',
      pos: 50000,
      end: 50000,
      infoColumns: {},
      infoMap: { ROH: true },
    });
    const rNotRoh = makeTestRow({
      variant_id: 'v_not_roh',
      chrom: 'chr2',
      pos: 166000000,
      end: 166000000,
      infoColumns: { info_roh: false },
      infoMap: { roh: false },
    });
    const rBedFallback = makeTestRow({
      variant_id: 'v_bed_star',
      chrom: 'chr5',
      pos: 10000,
      end: 10000,
      infoColumns: {},
      infoMap: {},
    });

    const rows = [rInfoRohCol, rInfoUpperMap, rNotRoh, rBedFallback];

    // With minRohKb = 0 and empty ROH intervals, info_roh / infoMap.ROH pass in both filterVariants & computeFilterFunnel
    const fRohZero = createDefaultFilterState();
    fRohZero.rohOnly = true;
    fRohZero.minRohKb = 0;
    expect(filterVariants(rows, fRohZero, baseCtx).map((r) => r.variant_id)).toEqual([
      'v_info_roh_col',
      'v_info_roh_upper',
    ]);
    const funnelZero = computeFilterFunnel(rows, fRohZero, baseCtx);
    const rohStageZero = funnelZero.find((s) => s.stage === 'ROH');
    expect(rohStageZero?.total).toBe(2);

    // With minRohKb > 0 and no interval overlap, boolean flag alone does NOT bypass minRohKb
    const fRohMinKb = createDefaultFilterState();
    fRohMinKb.rohOnly = true;
    fRohMinKb.minRohKb = 100;
    expect(filterVariants(rows, fRohMinKb, baseCtx)).toEqual([]);
    const funnelMinKb = computeFilterFunnel(rows, fRohMinKb, baseCtx);
    const rohStageMinKb = funnelMinKb.find((s) => s.stage === 'ROH');
    expect(rohStageMinKb?.total).toBe(0);

    // Wildcard '*' BED fallback matches in both filterVariants and computeFilterFunnel
    const ctxStarBed = {
      ...baseCtx,
      rohIntervalsByFamily: new Map([
        ['*', [{ chrom: 'chr5', start: 1, end: 200000 }]],
      ]),
    };
    expect(filterVariants(rows, fRohMinKb, ctxStarBed).map((r) => r.variant_id)).toEqual([
      'v_bed_star',
    ]);
    const funnelStar = computeFilterFunnel(rows, fRohMinKb, ctxStarBed);
    expect(funnelStar.find((s) => s.stage === 'ROH')?.total).toBe(1);
  });

  it('T-G8: prevents GQ leak, blank/false numeric coercion, supports int/string info_roh, and fixes logicMode=OR', () => {
    // 1. Multi-affected GQ leak check
    const multiPed = new Map([
      [
        'FAM_M',
        [
          { fid: 'FAM_M', iid: 'A1', pid: '0', mid: '0', sex: 1, phenotype: 2 },
          { fid: 'FAM_M', iid: 'A2', pid: '0', mid: '0', sex: 2, phenotype: 2 },
        ],
      ],
    ]);
    const rowMissingA2 = makeTestRow({
      family_id: 'FAM_M',
      proband_gq: 50,
      genotypesBySample: {
        A1: { gt: '0/1', gq: 50 },
        A2: { gt: './.' },
      },
    });
    const fGq = createDefaultFilterState();
    fGq.gqTarget = 'AFFECTED';
    fGq.minProbandGq = '30';
    expect(evaluateGqFilter(rowMissingA2, fGq, multiPed)).toBe(false);

    // 2. Whitespace string and boolean false are not coerced to 0
    const rowEdgeInfo = makeTestRow({
      infoColumns: { info_a: '   ', info_b: false },
    });
    const numRule = { min: '0', max: '0.01', text: '', boolValue: 'any' as const, includeMissing: false };
    expect(evaluateDynamicInfoFilter(rowEdgeInfo, 'info_a', numRule)).toBe(false);
    expect(evaluateDynamicInfoFilter(rowEdgeInfo, 'info_b', numRule)).toBe(false);

    // 3. Integer / string info_roh flags
    expect(hasRowInfoRohFlag(makeTestRow({ infoColumns: { info_roh: 1 }, infoMap: {} }), 0)).toBe(true);
    expect(hasRowInfoRohFlag(makeTestRow({ infoColumns: { info_roh: 'true' }, infoMap: {} }), 0)).toBe(true);
    expect(hasRowInfoRohFlag(makeTestRow({ infoColumns: { info_roh: '1' }, infoMap: {} }), 0)).toBe(true);
    expect(hasRowInfoRohFlag(makeTestRow({ infoColumns: { info_roh: 0 }, infoMap: {} }), 0)).toBe(false);

    // 4. logicMode='OR' with impacts=['HIGH'] does not pass LOW-impact row via default provenance
    const lowRow = makeTestRow({ variant_id: 'low1', impact: 'LOW' });
    const fOr = createDefaultFilterState();
    fOr.logicMode = 'OR';
    fOr.impacts = ['HIGH'];
    expect(filterVariants([lowRow], fOr, baseCtx)).toEqual([]);
  });
});
