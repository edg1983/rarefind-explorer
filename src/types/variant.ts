export type SourceType = 'small' | 'sv';

export type InheritanceModel = 'dominant' | 'recessive' | 'denovo' | 'compound_het';

export type LinkSource =
  | 'coding'
  | 'exonic'
  | 'genic'
  | 'flanking'
  | 'regulatory_closest'
  | 'regulatory_controlled'
  | 'regulatory_both'
  | 'coding+regulatory_closest'
  | 'coding+regulatory_controlled'
  | 'coding+regulatory_both'
  | 'exonic+regulatory_closest'
  | 'exonic+regulatory_controlled'
  | 'exonic+regulatory_both'
  | 'genic+regulatory_closest'
  | 'genic+regulatory_controlled'
  | 'genic+regulatory_both'
  | 'none';

export type ConsequenceGroup = 'coding' | 'exonic' | 'genic' | 'flanking';

export type ConsequenceGroupingConfig = Record<ConsequenceGroup, string[]>;

export type ImpactLevel = 'HIGH' | 'MODERATE' | 'LOW' | 'MODIFIER';

export interface PedSample {
  fid: string;
  iid: string;
  pid: string;
  mid: string;
  sex: number; // 1 = male, 2 = female, 0 = unknown
  phenotype: number; // 1 = unaffected, 2 = affected, 0 = missing
}

export interface CohortFiltersApplied {
  small_filters?: Array<string | { expr: string; missing_passes?: boolean }>;
  sv_filters?: Array<string | { expr: string; missing_passes?: boolean }>;
  [key: string]: unknown;
}

export interface CohortMetadata {
  format_version: string;
  dataset_name: string;
  family_id: string;
  table_type: 'candidates' | 'clinvar';
  pedigree: PedSample[];
  samples: string[];
  info_columns: string[];
  filters_applied: CohortFiltersApplied;
}

export interface SampleGenotype {
  gt: string;
  gq?: number;
  dp?: number;
  ad?: number[];
  pr?: number[];
  sr?: number[];
  ab?: number;
}

export type Zygosity = 'hom_ref' | 'het' | 'hom_alt' | 'hemizygous' | 'missing';

export interface VariantRow {
  rowKey: string;
  family_id: string;
  variant_id: string;
  source_type: SourceType;
  chrom: string;
  pos: number;
  end: number;
  ref_allele: string;
  alt_allele: string;
  sv_type: string | null;
  sv_len: number | null;
  qual: number | null;
  filter_status: string;
  passed_configured_filters: boolean;
  gene_symbol: string | null;
  raw_gene_symbol: string | null;
  ensembl_gene_id: string | null;
  link_source: LinkSource | string;
  is_closest_gene: boolean;
  is_controlled_gene: boolean;
  regulatory_region_ids: string | null;
  regionIdsList: string[];
  consequence: string | null;
  impact: string | null;
  transcript_id: string | null;
  clinvar_sig: string | null;
  inheritance_models: string;
  modelsList: InheritanceModel[];
  is_dominant: boolean;
  is_recessive: boolean;
  is_denovo: boolean;
  is_compound_het: boolean;
  comp_het_partner_ids: string | null;
  compHetPartnersList: string[];
  genotypes_json: string;
  genotypesBySample: Record<string, SampleGenotype>;
  proband_gq: number | null;
  proband_dp: number | null;
  proband_ab: number | null;
  info_json: string;
  infoMap: Record<string, unknown>;
  infoColumns: Record<string, string | number | boolean | null>;
}

export type InfoFieldKind = 'number' | 'boolean' | 'string';

export interface InfoColumnMeta {
  name: string;
  label: string;
  kind: InfoFieldKind;
  min?: number;
  max?: number;
}

export interface LoadedParquetFile {
  id: string;
  fileName: string;
  encrypted: boolean;
  metadata: CohortMetadata;
  rowCount: number;
  rows: VariantRow[];
  infoColumns: InfoColumnMeta[];
}

export interface BedInterval {
  chrom: string;
  start: number; // 1-based inclusive
  end: number;   // 1-based inclusive
  sample?: string;
}

export interface RohParams {
  minVariants: number;
  minSpanBp: number;
  maxGapBp: number;
  minHomRatio: number;
  includeHemizygousX: boolean;
  probandSampleId?: string;
}

export interface RohRegion {
  id: string;
  familyId: string;
  sampleId: string;
  chrom: string;
  start: number;
  end: number;
  lengthBp: number;
  variantCount: number;
  homCount: number;
  homRatio: number;
  genes: string[];
  source: 'computed' | 'bed';
}

export interface GadoGeneEntry {
  familyId: string;
  ensg: string | null;
  hgnc: string | null;
  harmonizedHgnc: string | null;
  zscore: number | null;
  rank: number | null;
  percentile: number | null;
}

export interface GadoTableData {
  mode: 'folder' | 'single_table';
  entriesByFamily: Map<string, GadoGeneEntry[]>;
  lookupByFamily: Map<string, { bySymbol: Map<string, GadoGeneEntry>; byEnsg: Map<string, GadoGeneEntry> }>;
  gado90ByFamily: Map<string, number | null>;
  warnings: string[];
  loadedFiles: string[];
}

export interface GadoColumnMapping {
  familyIdCol: string;
  hgncCol: string;
  ensgCol: string;
  zscoreCol: string;
  rankCol: string;
}

export type ProvenanceMode =
  | 'all'
  | 'coding'
  | 'exonic'
  | 'genic'
  | 'regulatory_any'
  | 'regulatory_closest'
  | 'regulatory_controlled'
  | 'regulatory_both';

export type InheritanceMatchMode = 'ANY' | 'ALL' | 'EXACT';

export type SegregationApplyMode =
  | 'off'
  | 'segregation_only'
  | 'genotype_only'
  | 'seg_or_geno'
  | 'seg_and_geno';

export type CountOperator = '>=' | '<=' | '==';

export interface CarrierCountRule {
  enabled: boolean;
  op: CountOperator;
  value: number;
}

export interface SegregationConfig {
  applyMode: SegregationApplyMode;
  preset: string;
  homAffected: CarrierCountRule;
  homUnaffected: CarrierCountRule;
  hetAffected: CarrierCountRule;
  hetUnaffected: CarrierCountRule;
  comphetAffected: CarrierCountRule;
  dnmAffected: CarrierCountRule;
  sampleGenotypes: Record<string, { expected: 'any' | '0' | '1' | '2'; allowNA: boolean }>;
}

export interface DynamicInfoFilter {
  min: string;
  max: string;
  text: string;
  boolValue: 'any' | 'true' | 'false';
  includeMissing: boolean;
}

export type ConsequenceInfoOperator = '>' | '>=' | '<' | '<=' | '==' | '!=' | 'contains';

export interface ConsequenceInfoCondition {
  id: string;
  infoColumn: string;
  op: ConsequenceInfoOperator;
  value: string;
  includeMissing: boolean;
}

export interface ConsequenceInfoRule {
  id: string;
  label?: string;
  enabled: boolean;
  consequences: string[];
  conditionLogic?: 'AND' | 'OR';
  conditions: ConsequenceInfoCondition[];
}

export type ConsequenceRuleMode = 'include_matching' | 'gate_by_consequence';

export interface AfFieldConfig {
  cohortAfField: string;
  populationAfField: string;
}

export interface CustomFilterPreset {
  id: string;
  label: string;
  description?: string;
  filter: Partial<FilterState>;
}

export interface AppSessionConfig {
  version?: string;
  af?: Partial<AfFieldConfig>;
  defaultPresetId?: string;
  presets?: CustomFilterPreset[];
  customGenes?: string[];
  activeFilter?: Partial<FilterState>;
  consequenceGrouping?: Partial<ConsequenceGroupingConfig>;
}

export interface AcmgGeneEntry {
  gene: string;
  geneMim: string;
  disease: string;
  disorderMim: string;
  phenotypeCategory: string;
  inheritance: string;
  sfListVersion: string;
  variantsToReport: string;
}

export interface AcmgGeneRuleGroup {
  gene: string;
  entries: AcmgGeneEntry[];
  diseases: string[];
  disorderMims: string[];
  categories: string[];
  inheritances: string[];
  variantsToReportRules: string[];
}

export interface AcmgSecondaryFinding {
  id: string;
  familyId: string;
  gene: string;
  reportable: boolean;
  reason: string;
  matchedRule: string;
  diseases: string[];
  disorderMims: string[];
  categories: string[];
  inheritances: string[];
  carrierSummary: string;
  variants: VariantRow[];
}

export interface FilterState {
  familyId: string; // 'ALL' or specific family_id
  searchText: string;
  geneSearch: string;
  geneListMode: 'all' | 'custom';
  chromRegion: string;
  sourceTypes: SourceType[];
  svTypes: string[];
  inheritanceModels: InheritanceModel[];
  inheritanceMode: InheritanceMatchMode;
  provenanceMode: ProvenanceMode;
  linkSources: string[];
  impacts: string[];
  consequenceQuery: string;
  clinvarQuery: string;
  gqTarget: 'ANY' | 'ALL' | 'AFFECTED';
  minProbandGq: string;
  excludeSvFromGq: boolean;
  minProbandDp: string;
  minProbandAb: string;
  maxProbandAb: string;
  minQual: string;
  filterStatusPassOnly: boolean;
  minGadoZscore: string;
  maxGadoRank: string;
  minGadoPercentile: string;
  includeUnmatchedGado: boolean;
  rohOnly: boolean;
  minRohKb: number;
  rohSample: string; // 'AUTO' | 'AFFECTED_SHARED' | specific sample
  customBedOnly: boolean;
  segregation: SegregationConfig;
  infoFilters: Record<string, DynamicInfoFilter>;
  consequenceInfoRules: ConsequenceInfoRule[];
  consequenceRuleMode: ConsequenceRuleMode;
  logicMode: 'AND' | 'OR';
}

export interface CompHetPair {
  id: string;
  familyId: string;
  geneSymbol: string;
  variant1: VariantRow;
  variant2: VariantRow;
  pairType: string; // e.g. 'Small + SV', 'Coding + Regulatory', 'Small + Small'
  involvesClosest: boolean;
  involvesControlled: boolean;
  passesComphetRule: boolean;
}

export interface CombinationCondition {
  id: string;
  label: string;
  sourceType: 'any' | SourceType;
  provenance: ProvenanceMode;
  inheritanceModel: 'any' | InheritanceModel;
  impact: 'any' | ImpactLevel;
}

export type CandidateClassification = 'candidate' | 'causative';
export type CandidateEntryType = 'variant' | 'comphet';

export interface SavedVariantEntry {
  key: string; // `${family_id}::${variant_id}::${gene_symbol ?? ''}` or `${family_id}::comphet::${gene}::${v1}::${v2}`
  entryType?: CandidateEntryType;
  classification?: CandidateClassification;
  familyId: string;
  variantId: string;
  geneSymbol: string;
  chrom: string;
  pos: number;
  end: number;
  ref: string;
  alt: string;
  sourceType: SourceType;
  linkSource: string;
  inheritanceModels: string;
  clinvarSig: string | null;
  genotypesSummary: string;
  // Optional compound-het partner fields when entryType === 'comphet'
  partnerVariantId?: string;
  partnerSourceType?: SourceType;
  partnerLinkSource?: string;
  partnerGenotypesSummary?: string;
  pairType?: string;
  note: string;
  savedAt: string;
}

export interface FunnelStage {
  stage: string;
  total: number;
  coding: number;
  regulatory: number;
  structural: number;
  passedDistinctVariants: number;
}
