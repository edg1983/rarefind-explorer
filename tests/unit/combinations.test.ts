import { describe, expect, it } from 'vitest';
import { extractCompHetPairs, findGeneCombinations } from '../../src/lib/combinations';
import { makeTestRow } from './rowFactory';

describe('Combinations and Compound-Het engine', () => {
  it('extracts cross-type Small+SV and Coding+Regulatory comp-het pairs and enforces comphet rule', () => {
    const vSmallReg = makeTestRow({
      rowKey: 'k1',
      variant_id: 'chr1:1200:C:T',
      source_type: 'small',
      gene_symbol: 'GENE_B',
      link_source: 'regulatory_controlled',
      is_controlled_gene: true,
      impact: 'MODIFIER',
      modelsList: ['compound_het'],
      is_compound_het: true,
      comp_het_partner_ids: 'chr1:50000:52500:DEL',
      compHetPartnersList: ['chr1:50000:52500:DEL'],
    });

    const vSvCoding = makeTestRow({
      rowKey: 'k2',
      variant_id: 'chr1:50000:52500:DEL',
      source_type: 'sv',
      sv_type: 'DEL',
      sv_len: -2500,
      gene_symbol: 'GENE_B',
      link_source: 'coding',
      impact: 'HIGH',
      modelsList: ['compound_het'],
      is_compound_het: true,
      comp_het_partner_ids: 'chr1:1200:C:T',
      compHetPartnersList: ['chr1:1200:C:T'],
    });

    const passingGeneral = new Set(['k1', 'k2']);
    const highImpactComphet = new Set(['k2']); // only partner 2 is HIGH

    const { pairs, unpairedRows } = extractCompHetPairs(
      [vSmallReg, vSvCoding],
      passingGeneral,
      highImpactComphet
    );
    expect(unpairedRows).toEqual([]);
    expect(pairs.length).toBe(1);
    expect(pairs[0].pairType).toBe('Small + SV (Coding + Regulatory)');
    expect(pairs[0].involvesControlled).toBe(true);
    expect(pairs[0].passesComphetRule).toBe(true);
  });

  it('finds multi-condition gene combinations', () => {
    const r1 = makeTestRow({
      variant_id: 'v1',
      gene_symbol: 'GCOMBO',
      source_type: 'small',
      link_source: 'coding',
      modelsList: ['dominant'],
      impact: 'HIGH',
    });
    const r2 = makeTestRow({
      variant_id: 'v2',
      gene_symbol: 'GCOMBO',
      source_type: 'sv',
      link_source: 'regulatory_closest',
      is_closest_gene: true,
      modelsList: ['dominant'],
      impact: 'MODIFIER',
    });

    const matches = findGeneCombinations(
      [r1, r2],
      [
        {
          id: 'c1',
          label: 'Coding',
          sourceType: 'small',
          provenance: 'coding',
          inheritanceModel: 'any',
          impact: 'HIGH',
        },
        {
          id: 'c2',
          label: 'Regulatory SV',
          sourceType: 'sv',
          provenance: 'regulatory_closest',
          inheritanceModel: 'any',
          impact: 'any',
        },
      ],
      2
    );

    expect(matches.length).toBe(1);
    expect(matches[0].geneSymbol).toBe('GCOMBO');
    expect(matches[0].hasCoding).toBe(true);
    expect(matches[0].hasClosestReg).toBe(true);
  });
});
