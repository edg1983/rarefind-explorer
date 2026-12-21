import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { VariantRow } from '../../src/types/variant';
import {
  applyConsequenceGroupingToRows,
  cloneDefaultConsequenceGrouping,
  countReclassifiedRows,
  isDefaultConsequenceGrouping,
  moveConsequenceToGroup,
} from '../../src/lib/consequenceGrouping';
import { createDefaultFilterState, evaluateProvenance } from '../../src/lib/filters';
import { rowMatchesProvenanceMode } from '../../src/lib/combinations';
import {
  DEFAULT_AF_CONFIG,
  parseSessionConfigJson,
  serializeSessionConfigJson,
} from '../../src/lib/appConfig';
import { ConsequenceGroupingEditor } from '../../src/components/ConsequenceGroupingEditor';

function makeRow(overrides: Partial<VariantRow>): VariantRow {
  return {
    rowKey: `cand::FAM1::${overrides.variant_id ?? 'v1'}::${overrides.gene_symbol ?? 'G1'}`,
    family_id: 'FAM1',
    variant_id: 'chr1:100:A:G',
    source_type: 'small',
    chrom: 'chr1',
    pos: 100,
    end: 100,
    ref_allele: 'A',
    alt_allele: 'G',
    sv_type: null,
    sv_len: null,
    qual: 99,
    filter_status: 'PASS',
    passed_configured_filters: true,
    gene_symbol: 'G1',
    raw_gene_symbol: 'G1',
    ensembl_gene_id: 'ENSG00000100001',
    link_source: 'coding',
    is_closest_gene: false,
    is_controlled_gene: false,
    regulatory_region_ids: null,
    regionIdsList: [],
    consequence: 'missense_variant',
    impact: 'MODERATE',
    transcript_id: 'ENST1',
    clinvar_sig: null,
    inheritance_models: 'dominant',
    modelsList: ['dominant'],
    is_dominant: true,
    is_recessive: false,
    is_denovo: false,
    is_compound_het: false,
    comp_het_partner_ids: null,
    compHetPartnersList: [],
    genotypes_json: '{}',
    genotypesBySample: {},
    proband_gq: 50,
    proband_dp: 30,
    proband_ab: 0.5,
    info_json: '{}',
    infoMap: {},
    infoColumns: {},
    ...overrides,
  };
}

describe('Biological consequence grouping & inclusive provenance hierarchy', () => {
  const rCoding = makeRow({
    variant_id: 'v_coding',
    link_source: 'coding',
    consequence: 'missense_variant',
  });
  const rExonic = makeRow({
    variant_id: 'v_exonic',
    link_source: 'exonic+regulatory_closest',
    is_closest_gene: true,
    consequence: '5_prime_UTR_variant&greendb_promoter',
  });
  const rGenic = makeRow({
    variant_id: 'v_genic',
    link_source: 'genic',
    consequence: 'intron_variant',
  });
  const rFlanking = makeRow({
    variant_id: 'v_flanking',
    link_source: 'flanking',
    consequence: 'upstream_gene_variant',
  });
  const rRegOnly = makeRow({
    variant_id: 'v_reg',
    link_source: 'regulatory_controlled',
    is_controlled_gene: true,
    consequence: 'greendb_enhancer',
  });

  const all = [rCoding, rExonic, rGenic, rFlanking, rRegOnly];

  it('implements inclusive Coding ⊂ Exonic ⊂ Genic provenance filtering', () => {
    const fCoding = { ...createDefaultFilterState(), provenanceMode: 'coding' as const };
    const fExonic = { ...createDefaultFilterState(), provenanceMode: 'exonic' as const };
    const fGenic = { ...createDefaultFilterState(), provenanceMode: 'genic' as const };
    const fReg = { ...createDefaultFilterState(), provenanceMode: 'regulatory_any' as const };

    expect(all.filter((r) => evaluateProvenance(r, fCoding)).map((r) => r.variant_id)).toEqual([
      'v_coding',
    ]);
    expect(all.filter((r) => evaluateProvenance(r, fExonic)).map((r) => r.variant_id)).toEqual([
      'v_coding',
      'v_exonic',
    ]);
    expect(all.filter((r) => evaluateProvenance(r, fGenic)).map((r) => r.variant_id)).toEqual([
      'v_coding',
      'v_exonic',
      'v_genic',
    ]);
    expect(all.filter((r) => evaluateProvenance(r, fReg)).map((r) => r.variant_id)).toEqual([
      'v_exonic',
      'v_reg',
    ]);

    expect(rowMatchesProvenanceMode(rExonic, 'coding')).toBe(false);
    expect(rowMatchesProvenanceMode(rExonic, 'exonic')).toBe(true);
    expect(rowMatchesProvenanceMode(rGenic, 'exonic')).toBe(false);
    expect(rowMatchesProvenanceMode(rGenic, 'genic')).toBe(true);
    expect(rowMatchesProvenanceMode(rFlanking, 'genic')).toBe(false);
  });

  it('reclassifies rows dynamically when moving consequences between groups', () => {
    const base = cloneDefaultConsequenceGrouping();
    expect(isDefaultConsequenceGrouping(base)).toBe(true);
    expect(applyConsequenceGroupingToRows(all, base)).toBe(all); // zero-copy fast path

    // Promote 5_prime_UTR_variant into coding, and demote intron_variant to flanking
    let custom = moveConsequenceToGroup(base, '5_prime_UTR_variant', 'coding');
    custom = moveConsequenceToGroup(custom, 'intron_variant', 'flanking');
    expect(isDefaultConsequenceGrouping(custom)).toBe(false);
    expect(countReclassifiedRows(all, custom)).toBe(2);

    const reclassified = applyConsequenceGroupingToRows(all, custom);
    expect(reclassified.find((r) => r.variant_id === 'v_exonic')?.link_source).toBe(
      'coding+regulatory_closest'
    );
    expect(reclassified.find((r) => r.variant_id === 'v_genic')?.link_source).toBe('flanking');
    // Pure regulatory row without non-greendb terms stays unchanged
    expect(reclassified.find((r) => r.variant_id === 'v_reg')?.link_source).toBe(
      'regulatory_controlled'
    );
  });

  it('persists custom consequenceGrouping in Session Config JSON round-trip', () => {
    const custom = moveConsequenceToGroup(
      cloneDefaultConsequenceGrouping(),
      '5_prime_UTR_variant',
      'coding'
    );
    const json = serializeSessionConfigJson({
      af: DEFAULT_AF_CONFIG,
      presets: [],
      consequenceGrouping: custom,
    });
    const parsed = parseSessionConfigJson(json);
    expect(parsed.consequenceGrouping).toBeDefined();
    expect(parsed.consequenceGrouping!.coding).toContain('5_prime_UTR_variant');
    expect(parsed.consequenceGrouping!.exonic).not.toContain('5_prime_UTR_variant');
  });

  it('supports drag-and-drop and dropdown reassignment in ConsequenceGroupingEditor UI', () => {
    let current = cloneDefaultConsequenceGrouping();
    const onChange = vi.fn((next) => {
      current = next;
    });

    const { rerender } = render(
      <ConsequenceGroupingEditor
        grouping={current}
        onChange={onChange}
        availableConsequences={[
          'missense_variant',
          '5_prime_UTR_variant',
          'custom_novel_so_term',
          'greendb_enhancer',
        ]}
        reclassifiedCount={0}
        defaultOpen
      />
    );

    // Unassigned observed non-regulatory term appears in unassigned pool
    expect(screen.getByTestId('csq-chip-custom_novel_so_term')).toBeInTheDocument();

    // Simulate HTML5 drag-and-drop of 5_prime_UTR_variant from Exonic into Coding dropzone
    const utrChip = screen.getByTestId('csq-chip-5_prime_UTR_variant');
    const codingZone = screen.getByTestId('csq-dropzone-coding');
    const store: Record<string, string> = {};
    const dataTransfer = {
      setData: (type: string, val: string) => {
        store[type] = val;
      },
      getData: (type: string) => store[type] ?? '',
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    fireEvent.dragStart(utrChip, { dataTransfer });
    fireEvent.dragOver(codingZone, { dataTransfer });
    fireEvent.drop(codingZone, { dataTransfer });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(current.coding).toContain('5_prime_UTR_variant');
    expect(current.exonic).not.toContain('5_prime_UTR_variant');

    // Rerender with updated state & reclassified count, then test Reset to Defaults
    rerender(
      <ConsequenceGroupingEditor
        grouping={current}
        onChange={onChange}
        availableConsequences={['5_prime_UTR_variant', 'greendb_enhancer']}
        reclassifiedCount={3}
        defaultOpen
      />
    );
    expect(screen.getByTestId('reclassified-count-badge')).toHaveTextContent('3 row(s) reclassified');

    fireEvent.click(screen.getByTestId('reset-consequence-grouping-btn'));
    expect(isDefaultConsequenceGrouping(current)).toBe(true);
  });
});
