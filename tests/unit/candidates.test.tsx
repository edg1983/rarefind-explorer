import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CompHetPair, SavedVariantEntry, VariantRow } from '../../src/types/variant';
import {
  createCompHetCandidateEntry,
  createVariantCandidateEntry,
  parseCandidateEntriesJson,
  parseCandidateEntriesTsv,
  serializeCandidateEntries,
  serializeCandidateEntriesJson,
} from '../../src/lib/candidates';
import { VariantTable } from '../../src/components/VariantTable';
import { CombinationExplorer } from '../../src/components/CombinationExplorer';
import { SavedVariantsView } from '../../src/components/SavedVariantsView';

function makeRow(overrides: Partial<VariantRow>): VariantRow {
  return {
    rowKey: `cand::${overrides.family_id ?? 'FAM1'}::${overrides.variant_id ?? 'chr1:100:A:G'}::${overrides.gene_symbol ?? 'GENE1'}`,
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
    gene_symbol: 'GENE1',
    raw_gene_symbol: 'GENE1',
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
    inheritance_models: 'denovo',
    modelsList: ['denovo'],
    is_dominant: false,
    is_recessive: false,
    is_denovo: true,
    is_compound_het: false,
    comp_het_partner_ids: null,
    compHetPartnersList: [],
    genotypes_json: '{"PROBAND":{"gt":"0/1","gq":50,"dp":35}}',
    genotypesBySample: { PROBAND: { gt: '0/1', gq: 50, dp: 35 } },
    proband_gq: 50,
    proband_dp: 35,
    proband_ab: 0.5,
    info_json: '{}',
    infoMap: {},
    infoColumns: {},
    ...overrides,
  };
}

describe('Candidate & Causative Variants curation (single + compound-het + JSON/TSV)', () => {
  const row1 = makeRow({
    family_id: 'FAM_A',
    variant_id: 'chr1:500:A:G',
    gene_symbol: 'SCN1A',
  });
  const ch1 = makeRow({
    family_id: 'FAM_B',
    variant_id: 'chr2:1000:C:T',
    gene_symbol: 'ABCA4',
    inheritance_models: 'compound_het',
    modelsList: ['compound_het'],
    is_denovo: false,
    is_compound_het: true,
    comp_het_partner_ids: 'chr2:2000:2500:DEL',
    compHetPartnersList: ['chr2:2000:2500:DEL'],
  });
  const ch2 = makeRow({
    family_id: 'FAM_B',
    variant_id: 'chr2:2000:2500:DEL',
    source_type: 'sv',
    sv_type: 'DEL',
    sv_len: -500,
    gene_symbol: 'ABCA4',
    link_source: 'coding+regulatory_closest',
    is_closest_gene: true,
    inheritance_models: 'compound_het',
    modelsList: ['compound_het'],
    is_denovo: false,
    is_compound_het: true,
    comp_het_partner_ids: 'chr2:1000:C:T',
    compHetPartnersList: ['chr2:1000:C:T'],
  });
  const pair: CompHetPair = {
    id: 'FAM_B::ABCA4::p1::p2',
    familyId: 'FAM_B',
    geneSymbol: 'ABCA4',
    variant1: ch1,
    variant2: ch2,
    pairType: 'Small + SV (Coding + Regulatory)',
    involvesClosest: true,
    involvesControlled: false,
    passesComphetRule: true,
  };

  it('round-trips single variants and compound-het combinations via JSON and TSV', () => {
    const eVar = createVariantCandidateEntry(row1, 'causative', 'De novo epileptic encephalopathy');
    const eComp = createCompHetCandidateEntry(pair, 'candidate', 'In trans maternal SV + paternal SNV');

    const json = serializeCandidateEntriesJson([eVar, eComp]);
    const fromJson = parseCandidateEntriesJson(json);
    expect(fromJson).toHaveLength(2);
    expect(fromJson[0].classification).toBe('causative');
    expect(fromJson[0].entryType).toBe('variant');
    expect(fromJson[1].classification).toBe('candidate');
    expect(fromJson[1].entryType).toBe('comphet');
    expect(fromJson[1].partnerVariantId).toBe('chr2:2000:2500:DEL');

    const tsv = serializeCandidateEntries([eVar, eComp], 'tsv');
    const fromTsv = parseCandidateEntriesTsv(tsv);
    expect(fromTsv).toHaveLength(2);
    expect(fromTsv[0].familyId).toBe('FAM_A');
    expect(fromTsv[0].classification).toBe('causative');
    expect(fromTsv[0].note).toBe('De novo epileptic encephalopathy');
    expect(fromTsv[1].familyId).toBe('FAM_B');
    expect(fromTsv[1].entryType).toBe('comphet');
    expect(fromTsv[1].partnerVariantId).toBe('chr2:2000:2500:DEL');
    expect(fromTsv[1].pairType).toBe('Small + SV (Coding + Regulatory)');
  });

  it('marks a single variant as Causative from VariantTable modal', () => {
    const onSave = vi.fn();
    render(
      <VariantTable
        rows={[row1]}
        infoColumns={[]}
        gadoData={null}
        savedVariants={[]}
        onSaveVariant={onSave}
      />
    );
    fireEvent.click(screen.getByTestId('mark-variant-btn-chr1:500:A:G'));
    fireEvent.click(screen.getByTestId('mark-radio-causative'));
    fireEvent.change(screen.getByTestId('mark-note-input'), {
      target: { value: 'Confirmed by Sanger' },
    });
    fireEvent.click(screen.getByTestId('confirm-mark-btn'));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(row1, 'Confirmed by Sanger', 'causative');
  });

  it('marks a compound-het pair as Candidate or Causative from CombinationExplorer', () => {
    const onSavePair = vi.fn();
    render(
      <CombinationExplorer
        allCandidateRows={[ch1, ch2]}
        filteredCandidateRows={[ch1, ch2]}
        activeFamilyId="ALL"
        savedVariants={[]}
        onSaveCompHetPair={onSavePair}
      />
    );
    fireEvent.click(screen.getByTestId('mark-comphet-btn-ABCA4'));
    fireEvent.click(screen.getByTestId('comphet-radio-causative'));
    fireEvent.change(screen.getByTestId('comphet-note-input'), {
      target: { value: 'Biallelic pathogenic' },
    });
    fireEvent.click(screen.getByTestId('confirm-comphet-mark-btn'));

    expect(onSavePair).toHaveBeenCalledTimes(1);
    expect(onSavePair.mock.calls[0][1]).toBe('causative');
    expect(onSavePair.mock.calls[0][2]).toBe('Biallelic pathogenic');
  });

  it('displays candidates across pedigrees, filters by pedigree/status/type, and tracks unsaved export state', () => {
    const entries: SavedVariantEntry[] = [
      createVariantCandidateEntry(row1, 'causative', 'Fam A causative'),
      createCompHetCandidateEntry(pair, 'candidate', 'Fam B comp-het'),
    ];
    const onUpdateCls = vi.fn();
    const onMarkExported = vi.fn();
    const onImport = vi.fn();

    render(
      <SavedVariantsView
        savedVariants={entries}
        activeFamilyId="ALL"
        hasUnsavedChanges
        onUpdateNote={() => {}}
        onUpdateClassification={onUpdateCls}
        onRemoveEntry={() => {}}
        onClearAll={() => {}}
        onImportEntries={onImport}
        onMarkExported={onMarkExported}
      />
    );

    expect(screen.getByTestId('unsaved-candidates-banner')).toBeInTheDocument();
    expect(screen.getAllByTestId('saved-candidate-row')).toHaveLength(2);

    // Filter by pedigree FAM_B
    fireEvent.change(screen.getByTestId('candidates-family-filter'), {
      target: { value: 'FAM_B' },
    });
    expect(screen.getAllByTestId('saved-candidate-row')).toHaveLength(1);
    expect(screen.getByTestId('saved-variants-table')).toHaveTextContent('ABCA4');

    // Reset pedigree and filter by Causative only
    fireEvent.change(screen.getByTestId('candidates-family-filter'), {
      target: { value: 'ALL' },
    });
    fireEvent.change(screen.getByTestId('candidates-status-filter'), {
      target: { value: 'causative' },
    });
    expect(screen.getAllByTestId('saved-candidate-row')).toHaveLength(1);
    expect(screen.getByTestId('saved-variants-table')).toHaveTextContent('SCN1A');

    // Switch classification inline
    fireEvent.change(screen.getByTestId(`saved-status-select-${entries[0].key}`), {
      target: { value: 'candidate' },
    });
    expect(onUpdateCls).toHaveBeenCalledWith(entries[0].key, 'candidate');
  });
});
