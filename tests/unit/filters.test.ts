import { describe, expect, it } from 'vitest';
import {
  applySegregationPreset,
  computeFilterFunnel,
  createDefaultFilterState,
  createDefaultSegregationConfig,
  filterVariants,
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
});
