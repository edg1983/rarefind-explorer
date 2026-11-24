import { PedSample, VariantRow } from '../../src/types/variant';

export function makeTestRow(overrides: Partial<VariantRow> = {}): VariantRow {
  const variant_id = overrides.variant_id ?? 'chr1:1000:A:G';
  const family_id = overrides.family_id ?? 'FAM1';
  const gene_symbol = overrides.gene_symbol === undefined ? 'GENE1' : overrides.gene_symbol;
  const modelsList = overrides.modelsList ?? ['dominant'];

  return {
    rowKey: overrides.rowKey ?? `candidates::${family_id}::${variant_id}::${gene_symbol ?? ''}::0`,
    family_id,
    variant_id,
    source_type: overrides.source_type ?? 'small',
    chrom: overrides.chrom ?? 'chr1',
    pos: overrides.pos ?? 1000,
    end: overrides.end ?? 1000,
    ref_allele: overrides.ref_allele ?? 'A',
    alt_allele: overrides.alt_allele ?? 'G',
    sv_type: overrides.sv_type ?? null,
    sv_len: overrides.sv_len ?? null,
    qual: overrides.qual ?? 99,
    filter_status: overrides.filter_status ?? 'PASS',
    passed_configured_filters: overrides.passed_configured_filters ?? true,
    gene_symbol,
    raw_gene_symbol: overrides.raw_gene_symbol ?? gene_symbol,
    ensembl_gene_id: overrides.ensembl_gene_id ?? 'ENSG00000100003',
    link_source: overrides.link_source ?? 'coding',
    is_closest_gene: overrides.is_closest_gene ?? false,
    is_controlled_gene: overrides.is_controlled_gene ?? false,
    regulatory_region_ids: overrides.regulatory_region_ids ?? null,
    regionIdsList: overrides.regionIdsList ?? [],
    consequence: overrides.consequence ?? 'missense_variant',
    impact: overrides.impact ?? 'MODERATE',
    transcript_id: overrides.transcript_id ?? 'ENST0001',
    clinvar_sig: overrides.clinvar_sig ?? null,
    inheritance_models: overrides.inheritance_models ?? modelsList.join(','),
    modelsList,
    is_dominant: overrides.is_dominant ?? modelsList.includes('dominant'),
    is_recessive: overrides.is_recessive ?? modelsList.includes('recessive'),
    is_denovo: overrides.is_denovo ?? modelsList.includes('denovo'),
    is_compound_het: overrides.is_compound_het ?? modelsList.includes('compound_het'),
    comp_het_partner_ids: overrides.comp_het_partner_ids ?? null,
    compHetPartnersList: overrides.compHetPartnersList ?? [],
    genotypes_json: overrides.genotypes_json ?? '{}',
    genotypesBySample: overrides.genotypesBySample ?? {
      PROBAND: { gt: '0/1', gq: 45, dp: 35, ab: 0.5 },
      DAD: { gt: '0/0', gq: 35, dp: 30, ab: 0.0 },
      MOM: { gt: '0/0', gq: 35, dp: 30, ab: 0.0 },
    },
    proband_gq: overrides.proband_gq === undefined ? 45 : overrides.proband_gq,
    proband_dp: overrides.proband_dp === undefined ? 35 : overrides.proband_dp,
    proband_ab: overrides.proband_ab === undefined ? 0.5 : overrides.proband_ab,
    info_json: overrides.info_json ?? '{}',
    infoMap: overrides.infoMap ?? {},
    infoColumns: overrides.infoColumns ?? { info_gnomad_af: 0.001, info_cadd_phred: 25 },
  };
}

export const TRIO_PEDIGREE: PedSample[] = [
  { fid: 'FAM1', iid: 'PROBAND', pid: 'DAD', mid: 'MOM', sex: 1, phenotype: 2 },
  { fid: 'FAM1', iid: 'DAD', pid: '0', mid: '0', sex: 1, phenotype: 1 },
  { fid: 'FAM1', iid: 'MOM', pid: '0', mid: '0', sex: 2, phenotype: 1 },
];
