import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  evaluateAcmgSecondaryFindings,
  filterRelevantClinvarRows,
  getDefaultAcmgTable,
  parseAcmgTableTsv,
} from '../../src/lib/acmg';
import {
  parseSessionConfigJson,
  resolveInfoColumnKey,
  serializeSessionConfigJson,
} from '../../src/lib/appConfig';
import {
  createDefaultFilterState,
  evaluateConsequenceInfoRules,
  filterVariants,
} from '../../src/lib/filters';
import { fetchPanelAppGenes, searchPanelAppPanels } from '../../src/lib/panelapp';
import { ClinvarView } from '../../src/components/ClinvarView';
import { DocsView } from '../../src/components/DocsView';
import { FilterSidebar } from '../../src/components/FilterSidebar';
import { computePedigreeLayout, PedigreeDiagram } from '../../src/components/PedigreeDiagram';
import { SummaryDashboard } from '../../src/components/SummaryDashboard';
import { ConsequenceInfoRule, CustomFilterPreset, InfoColumnMeta } from '../../src/types/variant';
import { makeTestRow, TRIO_PEDIGREE } from './rowFactory';

describe('Pedigree diagram layout & Overview visibility (Item 1)', () => {
  it('computes mating and descent lines for a trio and renders SVG connectors', () => {
    const layout = computePedigreeLayout(TRIO_PEDIGREE);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.matings).toHaveLength(1);
    expect(layout.matings[0].children).toHaveLength(1);

    const { container } = render(<PedigreeDiagram pedigree={TRIO_PEDIGREE} familyId="FAM1" />);
    expect(container.querySelectorAll('[data-testid="pedigree-mating-line"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-testid="pedigree-descent-line"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-testid="pedigree-child-line"]')).toHaveLength(1);
  });

  it('hides pedigree in SummaryDashboard when ALL families selected and shows it for a single family', () => {
    const row = makeTestRow({ family_id: 'FAM1' });
    const { rerender } = render(
      <SummaryDashboard
        loadedFiles={[]}
        activeFamilyId="ALL"
        candidateRows={[row]}
        filteredCandidateRows={[row]}
        clinvarRows={[]}
        pedigree={TRIO_PEDIGREE}
        rohRegions={[]}
        gadoData={null}
      />
    );
    expect(screen.queryByTestId('overview-pedigree-panel')).not.toBeInTheDocument();

    rerender(
      <SummaryDashboard
        loadedFiles={[]}
        activeFamilyId="FAM1"
        candidateRows={[row]}
        filteredCandidateRows={[row]}
        clinvarRows={[]}
        pedigree={TRIO_PEDIGREE}
        rohRegions={[]}
        gadoData={null}
      />
    );
    expect(screen.getByTestId('overview-pedigree-panel')).toBeInTheDocument();
    expect(screen.getByTestId('pedigree-svg')).toBeInTheDocument();
    expect(screen.getByTestId('pedigree-table')).toBeInTheDocument();
  });
});

describe('Configurable Cohort AF vs Population AF Overview charts (Item 2)', () => {
  it('shows placeholder warnings when AF or gnomad_af is missing and renders plots when both exist', () => {
    const rowMissing = makeTestRow({ infoColumns: { info_gnomad_af: 0.001 } });
    const partialCols: InfoColumnMeta[] = [{ name: 'info_gnomad_af', label: 'gnomad_af', kind: 'number' }];

    const { rerender } = render(
      <SummaryDashboard
        loadedFiles={[]}
        activeFamilyId="FAM1"
        candidateRows={[rowMissing]}
        filteredCandidateRows={[rowMissing]}
        clinvarRows={[]}
        pedigree={TRIO_PEDIGREE}
        rohRegions={[]}
        gadoData={null}
        infoColumns={partialCols}
      />
    );
    expect(screen.getByTestId('af-distribution-warning')).toHaveTextContent('Cohort AF ("AF")');
    expect(screen.getByTestId('af-scatter-warning')).toHaveTextContent('Cohort AF ("AF")');

    const rowBoth = makeTestRow({ infoColumns: { info_AF: 0.02, info_gnomad_af: 0.001 } });
    const bothCols: InfoColumnMeta[] = [
      { name: 'info_AF', label: 'AF', kind: 'number' },
      { name: 'info_gnomad_af', label: 'gnomad_af', kind: 'number' },
    ];
    rerender(
      <SummaryDashboard
        loadedFiles={[]}
        activeFamilyId="FAM1"
        candidateRows={[rowBoth]}
        filteredCandidateRows={[rowBoth]}
        clinvarRows={[]}
        pedigree={TRIO_PEDIGREE}
        rohRegions={[]}
        gadoData={null}
        infoColumns={bothCols}
      />
    );
    expect(screen.queryByTestId('af-distribution-warning')).not.toBeInTheDocument();
    expect(screen.queryByTestId('af-scatter-warning')).not.toBeInTheDocument();
    expect(screen.getByText(/AF Distribution \(AF vs gnomad_af\)/)).toBeInTheDocument();
    expect(screen.getByText(/AF Scatter \(gnomad_af vs AF\)/)).toBeInTheDocument();
  });
});

describe('Session Config JSON & Custom Filter Presets (Items 3 & 4)', () => {
  it('round-trips AF fields, custom presets with consequence rules, and custom genes', () => {
    const preset: CustomFilterPreset = {
      id: 'custom_missense_splice',
      label: 'Missense CADD>20 + Splice',
      description: 'Combined missense & splice filter',
      filter: {
        consequenceRuleMode: 'include_matching',
        consequenceInfoRules: [
          {
            id: 'r1',
            enabled: true,
            consequences: ['missense_variant'],
            conditions: [
              { id: 'c1', infoColumn: 'cadd_phred', op: '>', value: '20', includeMissing: false },
            ],
          },
        ],
      },
    };
    const json = serializeSessionConfigJson({
      af: { cohortAfField: 'cohort_af', populationAfField: 'gnomad_popmax_af' },
      presets: [preset],
      defaultPresetId: preset.id,
      customGenes: new Set(['SCN1A', 'BRCA1']),
    });
    const parsed = parseSessionConfigJson(json);
    expect(parsed.af).toEqual({ cohortAfField: 'cohort_af', populationAfField: 'gnomad_popmax_af' });
    expect(parsed.presets).toHaveLength(1);
    expect(parsed.presets[0].id).toBe('custom_missense_splice');
    expect(parsed.defaultPresetId).toBe('custom_missense_splice');
    expect(parsed.customGenes).toEqual(['BRCA1', 'SCN1A']);
  });

  it('allows creating and saving a custom preset directly in FilterSidebar', () => {
    const onSavePreset = vi.fn();
    render(
      <FilterSidebar
        filter={createDefaultFilterState()}
        onChange={() => {}}
        familyIds={['FAM1']}
        svTypes={[]}
        infoColumns={[]}
        pedigree={TRIO_PEDIGREE}
        customGeneCount={0}
        hasGado={false}
        onRestoreLastFilters={() => {}}
        customPresets={[]}
        onSaveCustomPreset={onSavePreset}
      />
    );
    fireEvent.click(screen.getByTestId('toggle-create-preset-btn'));
    fireEvent.change(screen.getByTestId('custom-preset-name-input'), {
      target: { value: 'My Rare Panel Preset' },
    });
    fireEvent.click(screen.getByTestId('save-custom-preset-btn'));
    expect(onSavePreset).toHaveBeenCalledTimes(1);
    expect(onSavePreset.mock.calls[0][0].label).toBe('My Rare Panel Preset');
  });

  it('resolves bare and prefixed INFO columns case-insensitively', () => {
    const cols: InfoColumnMeta[] = [
      { name: 'info_gnomad_af', label: 'gnomad_af', kind: 'number' },
      { name: 'info_AF', label: 'AF', kind: 'number' },
    ];
    expect(resolveInfoColumnKey(cols, 'af', true)?.name).toBe('info_AF');
    expect(resolveInfoColumnKey(cols, 'info_gnomad_af', true)?.name).toBe('info_gnomad_af');
    expect(resolveInfoColumnKey(cols, 'missing_col', true)).toBeNull();
  });
});

describe('PanelApp search & gene import (Item 5)', () => {
  it('fetches paginated catalog, filters accurately across pages, and ranks name matches first', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/402/?format=json')) {
        return new Response(
          JSON.stringify({
            id: 402,
            name: 'Genetic epilepsy syndromes',
            version: '4.1',
            genes: [
              { confidence_level: '3', gene_data: { gene_symbol: 'SCN1A' } },
              { confidence_level: '2', gene_data: { gene_symbol: 'KCNQ2' } },
              { confidence_level: '1', gene_data: { gene_symbol: 'REDGENE' } },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('page=2')) {
        return new Response(
          JSON.stringify({
            count: 3,
            next: null,
            results: [
              {
                id: 402,
                name: 'Genetic epilepsy syndromes',
                version: '4.1',
                disease_group: 'Neurology',
                relevant_disorders: ['Early infantile epileptic encephalopathy'],
                stats: { number_of_genes: 3 },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          count: 3,
          next: 'https://panelapp.genomicsengland.co.uk/api/v1/panels/?format=json&page=2',
          results: [
            {
              id: 10,
              name: 'Acute intermittent porphyria',
              version: '1.0',
              disease_group: 'Metabolic',
              stats: { number_of_genes: 1 },
            },
            {
              id: 20,
              name: 'Hypertrophic cardiomyopathy',
              version: '2.0',
              disease_group: 'Cardiovascular',
              relevant_disorders: ['Cardiomyopathy'],
              stats: { number_of_genes: 42 },
            },
          ],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const epilepsyPanels = await searchPanelAppPanels('epilepsy', mockFetch);
    expect(epilepsyPanels.map((p) => p.id)).toEqual([402]);

    const cardioPanels = await searchPanelAppPanels('cardiomyopathy', mockFetch);
    expect(cardioPanels.map((p) => p.id)).toEqual([20]);

    const nonePanels = await searchPanelAppPanels('nonexistent_xyz', mockFetch);
    expect(nonePanels).toHaveLength(0);

    const greenOnly = await fetchPanelAppGenes(402, 'green', mockFetch);
    expect(greenOnly.genes).toEqual(['SCN1A']);

    const greenAmber = await fetchPanelAppGenes(402, 'green_amber', mockFetch);
    expect(greenAmber.genes).toEqual(['KCNQ2', 'SCN1A']);
  });
});

describe('Consequence-specific INFO filter rules (Item 6)', () => {
  const rules: ConsequenceInfoRule[] = [
    {
      id: 'r_missense',
      enabled: true,
      consequences: ['missense_variant'],
      conditions: [
        { id: 'c1', infoColumn: 'cadd_phred', op: '>', value: '20', includeMissing: false },
      ],
    },
    {
      id: 'r_splice',
      enabled: true,
      consequences: ['splice_region_variant'],
      conditions: [
        { id: 'c2', infoColumn: 'spliceAI', op: '>=', value: '0.5', includeMissing: false },
      ],
    },
  ];

  const vMissenseHigh = makeTestRow({
    variant_id: 'v_mis_hi',
    consequence: 'missense_variant',
    infoColumns: { info_cadd_phred: 25.4, info_spliceAI: null },
  });
  const vMissenseLow = makeTestRow({
    variant_id: 'v_mis_lo',
    consequence: 'missense_variant',
    infoColumns: { info_cadd_phred: 12.0, info_spliceAI: null },
  });
  const vSpliceHigh = makeTestRow({
    variant_id: 'v_spl_hi',
    consequence: 'splice_region_variant',
    infoColumns: { info_cadd_phred: null, info_spliceAI: 0.65 },
  });
  const vSpliceLow = makeTestRow({
    variant_id: 'v_spl_lo',
    consequence: 'splice_region_variant',
    infoColumns: { info_cadd_phred: null, info_spliceAI: 0.2 },
  });
  const vStopGained = makeTestRow({
    variant_id: 'v_stop',
    consequence: 'stop_gained',
    infoColumns: { info_cadd_phred: null, info_spliceAI: null },
  });

  const all = [vMissenseHigh, vMissenseLow, vSpliceHigh, vSpliceLow, vStopGained];

  it('applies union/OR across multiple consequence-specific INFO rules in include_matching mode', () => {
    const kept = all.filter((r) => evaluateConsequenceInfoRules(r, rules, 'include_matching'));
    expect(kept.map((r) => r.variant_id)).toEqual(['v_mis_hi', 'v_spl_hi']);

    const f = createDefaultFilterState();
    f.consequenceInfoRules = rules;
    f.consequenceRuleMode = 'include_matching';
    const viaEngine = filterVariants(all, f, {
      pedigreeByFamily: new Map([['FAM1', TRIO_PEDIGREE]]),
      customGenes: new Set(),
      gadoData: null,
      rohIntervalsByFamily: new Map(),
      customBedIntervals: [],
    });
    expect(viaEngine.map((r) => r.variant_id)).toEqual(['v_mis_hi', 'v_spl_hi']);
  });

  it('gates matching consequences while passing unmentioned consequences in gate_by_consequence mode', () => {
    const kept = all.filter((r) => evaluateConsequenceInfoRules(r, rules, 'gate_by_consequence'));
    expect(kept.map((r) => r.variant_id)).toEqual(['v_mis_hi', 'v_spl_hi', 'v_stop']);
  });

  it('supports multiple consequences per rule, OR logic within a consequence group, and GREENDB-<std_type> consequences', () => {
    const vMissenseHighCadd = makeTestRow({
      variant_id: 'v_mis_cadd',
      consequence: 'missense_variant',
      infoColumns: { info_cadd_phred: 26, info_revel: 0.2 },
    });
    const vInframeHighRevel = makeTestRow({
      variant_id: 'v_inf_revel',
      consequence: 'inframe_deletion',
      infoColumns: { info_cadd_phred: 10, info_revel: 0.85 },
    });
    const vMissenseBothLow = makeTestRow({
      variant_id: 'v_mis_low',
      consequence: 'missense_variant',
      infoColumns: { info_cadd_phred: 10, info_revel: 0.2 },
    });
    const vEnhancer = makeTestRow({
      variant_id: 'v_reg_enh',
      link_source: 'regulatory_controlled',
      is_controlled_gene: true,
      consequence: 'GREENDB-enhancer',
      infoColumns: { info_greendb_level: 3 },
    });
    const vPromoterLow = makeTestRow({
      variant_id: 'v_reg_prom_lo',
      link_source: 'regulatory_closest',
      is_closest_gene: true,
      consequence: 'GREENDB-promoter',
      infoColumns: { info_greendb_level: 1 },
    });

    const multiOrRules: ConsequenceInfoRule[] = [
      {
        id: 'r_coding_or',
        enabled: true,
        consequences: ['missense_variant', 'inframe_deletion'],
        conditionLogic: 'OR',
        conditions: [
          { id: 'c1', infoColumn: 'cadd_phred', op: '>', value: '20', includeMissing: false },
          { id: 'c2', infoColumn: 'revel', op: '>=', value: '0.7', includeMissing: false },
        ],
      },
      {
        id: 'r_greendb',
        enabled: true,
        consequences: ['GREENDB-enhancer', 'GREENDB-promoter'],
        conditionLogic: 'AND',
        conditions: [
          { id: 'c3', infoColumn: 'greendb_level', op: '>=', value: '3', includeMissing: false },
        ],
      },
    ];

    const pool = [vMissenseHighCadd, vInframeHighRevel, vMissenseBothLow, vEnhancer, vPromoterLow];
    const kept = pool.filter((r) => evaluateConsequenceInfoRules(r, multiOrRules, 'include_matching'));
    expect(kept.map((r) => r.variant_id)).toEqual(['v_mis_cadd', 'v_inf_revel', 'v_reg_enh']);
  });

  it('allows multi-selecting consequences and switching AND/OR condition logic in FilterSidebar UI', () => {
    let currentFilter = createDefaultFilterState();
    const onChange = vi.fn((next) => {
      currentFilter = next;
    });
    const { rerender } = render(
      <FilterSidebar
        filter={currentFilter}
        onChange={onChange}
        familyIds={['FAM1']}
        svTypes={[]}
        infoColumns={[{ name: 'info_cadd_phred', label: 'cadd_phred', kind: 'number' }]}
        pedigree={TRIO_PEDIGREE}
        customGeneCount={0}
        hasGado={false}
        onRestoreLastFilters={() => {}}
        availableConsequences={['GREENDB-enhancer', 'missense_variant']}
      />
    );

    fireEvent.click(screen.getByTestId('add-consequence-rule-btn'));
    rerender(
      <FilterSidebar
        filter={currentFilter}
        onChange={onChange}
        familyIds={['FAM1']}
        svTypes={[]}
        infoColumns={[{ name: 'info_cadd_phred', label: 'cadd_phred', kind: 'number' }]}
        pedigree={TRIO_PEDIGREE}
        customGeneCount={0}
        hasGado={false}
        onRestoreLastFilters={() => {}}
        availableConsequences={['GREENDB-enhancer', 'missense_variant']}
      />
    );

    // Multi-select GREENDB-enhancer alongside default missense_variant
    fireEvent.click(screen.getByTestId('consequence-opt-0-GREENDB-enhancer'));
    expect(currentFilter.consequenceInfoRules[0].consequences).toContain('missense_variant');
    expect(currentFilter.consequenceInfoRules[0].consequences).toContain('GREENDB-enhancer');

    // Switch condition logic to OR
    fireEvent.change(screen.getByTestId('consequence-rule-logic-0'), { target: { value: 'OR' } });
    expect(currentFilter.consequenceInfoRules[0].conditionLogic).toBe('OR');
  });
});

describe('Searchable Docs view (Item 7)', () => {
  it('filters documentation topics dynamically and includes App Config JSON structure guide', () => {
    render(<DocsView />);
    expect(screen.getByTestId('docs-match-count')).toHaveTextContent('8 / 8 topics');
    expect(screen.getByTestId('doc-card-config-presets')).toHaveTextContent('defaultPresetId');
    expect(screen.getByTestId('doc-card-config-presets')).toHaveTextContent('conditionLogic');
    fireEvent.change(screen.getByTestId('docs-search-input'), { target: { value: 'PanelApp' } });
    expect(screen.getByTestId('doc-card-genes-gado-panelapp')).toBeInTheDocument();
    expect(screen.queryByTestId('doc-card-clinvar-acmg')).not.toBeInTheDocument();
  });
});

describe('ACMG SF v3.3 parser & actionable secondary findings evaluator (Item 9)', () => {
  const pedMap = new Map([['FAM1', TRIO_PEDIGREE]]);

  it('parses embedded ACMG_SF_v3.3.tsv including multiline quoted cells', () => {
    const table = getDefaultAcmgTable();
    expect(table.byGene.size).toBeGreaterThanOrEqual(80);
    expect(table.byGene.get('GLA')?.categories[0]).toContain('Cardiovascular');
    expect(table.byGene.get('GLA')?.categories[0]).toContain('Metabolic');
    expect(table.byGene.get('RPE65')?.disorderMims[0]).toContain('204100');
    expect(table.byGene.get('HFE')?.variantsToReportRules[0]).toContain('p.C282Y');
    expect(table.byGene.get('TTN')?.variantsToReportRules[0]).toContain('truncating');
  });

  it('evaluates AD, AR (2 variants), XL (ABCD1), HFE p.C282Y homozygote, and TTN truncating rules', () => {
    const table = getDefaultAcmgTable();
    const rows = [
      // AD BRCA1 1 het -> Reportable
      makeTestRow({
        variant_id: 'chr17:43091434:G:A',
        gene_symbol: 'BRCA1',
        clinvar_sig: 'Pathogenic',
        genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
      }),
      // AR MUTYH 1 het -> Non-reportable carrier
      makeTestRow({
        variant_id: 'chr1:45331833:C:T',
        gene_symbol: 'MUTYH',
        clinvar_sig: 'Pathogenic',
        genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/1' }, MOM: { gt: '0/0' } },
      }),
      // AR GAA 2 distinct het -> Reportable
      makeTestRow({
        variant_id: 'chr17:80104500:G:A',
        gene_symbol: 'GAA',
        clinvar_sig: 'Pathogenic',
        genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/1' }, MOM: { gt: '0/0' } },
      }),
      makeTestRow({
        variant_id: 'chr17:80105100:C:T',
        gene_symbol: 'GAA',
        clinvar_sig: 'Likely_pathogenic',
        genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
      }),
      // XL ABCD1 hemizygous male proband on chrX (1/1 or haploid 1) -> Reportable
      makeTestRow({
        variant_id: 'chrX:153724856:G:A',
        chrom: 'chrX',
        gene_symbol: 'ABCD1',
        clinvar_sig: 'Pathogenic',
        genotypesBySample: { PROBAND: { gt: '1/1' }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
      }),
      // HFE p.C282Y homozygote -> Reportable
      makeTestRow({
        variant_id: 'chr6:26092913:G:A',
        chrom: 'chr6',
        pos: 26092913,
        ref_allele: 'G',
        alt_allele: 'A',
        gene_symbol: 'HFE',
        clinvar_sig: 'Pathogenic',
        genotypesBySample: { PROBAND: { gt: '1/1' }, DAD: { gt: '0/1' }, MOM: { gt: '0/1' } },
      }),
      // TTN missense only -> Non-reportable (requires truncating)
      makeTestRow({
        variant_id: 'chr2:178600000:C:T',
        gene_symbol: 'TTN',
        impact: 'MODERATE',
        consequence: 'missense_variant',
        clinvar_sig: 'Likely_pathogenic',
        genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
      }),
    ];

    const res = evaluateAcmgSecondaryFindings(rows, table, pedMap, 'FAM1');
    expect(res.actionable.map((f) => f.gene)).toEqual(['ABCD1', 'BRCA1', 'GAA', 'HFE']);
    expect(res.nonReportableCarriers.map((f) => f.gene)).toEqual(['MUTYH', 'TTN']);
  });

  it('supports custom ACMG TSV override and renders findings inside ClinvarView', async () => {
    const customTsv = [
      'Gene\tGene MIM\tDisease/Phenotype\tDisorder MIM\tPhenotype Category\tInheritance\tSF List Version\tVariants to report',
      'CUSTOMGENE\t123456\tCustom Syndrome\t654321\tOther\tAD\tcustom\tAll P and LP',
    ].join('\n');
    const parsed = parseAcmgTableTsv(customTsv, 'custom.tsv');
    expect(parsed.byGene.has('CUSTOMGENE')).toBe(true);

    const brcaRow = makeTestRow({
      variant_id: 'chr17:43091434:G:A',
      gene_symbol: 'BRCA1',
      clinvar_sig: 'Pathogenic',
      genotypesBySample: { PROBAND: { gt: '0/1' }, DAD: { gt: '0/0' }, MOM: { gt: '0/1' } },
    });
    render(<ClinvarView clinvarRows={[brcaRow]} activeFamilyId="FAM1" pedigreeByFamily={pedMap} />);
    expect(screen.getByTestId('acmg-findings-table')).toHaveTextContent('BRCA1');
    expect(screen.getByTestId('acmg-actionable-badge')).toBeInTheDocument();
  });

  it('filters ClinVar & ACMG rows to relevant database/intragenic genes, excluding regulatory & flanking links', () => {
    const table = getDefaultAcmgTable();
    // Scenario 1: ClinVar variant in VWA1 (5_prime_UTR_variant) also linked to GREEN-DB controlled genes
    // (including a spurious ACMG gene like BRCA1!) and flanking upstream/downstream genes.
    const multiLinkRows = [
      makeTestRow({
        rowKey: 'clin::13281::v1::VWA1',
        family_id: '13281',
        variant_id: 'chr1:1435694:CCGAG:C',
        gene_symbol: 'VWA1',
        link_source: 'coding+regulatory_both',
        impact: 'MODIFIER',
        consequence: '5_prime_UTR_variant&GREENDB-enhancer',
        clinvar_sig: 'Pathogenic',
      }),
      makeTestRow({
        rowKey: 'clin::13281::v1::BRCA1',
        family_id: '13281',
        variant_id: 'chr1:1435694:CCGAG:C',
        gene_symbol: 'BRCA1',
        link_source: 'regulatory_controlled',
        is_controlled_gene: true,
        impact: null,
        consequence: 'GREENDB-enhancer',
        clinvar_sig: 'Pathogenic',
      }),
      makeTestRow({
        rowKey: 'clin::13281::v1::LINC01770',
        family_id: '13281',
        variant_id: 'chr1:1435694:CCGAG:C',
        gene_symbol: 'LINC01770',
        link_source: 'coding+regulatory_both',
        impact: 'MODIFIER',
        consequence: 'GREENDB-enhancer&upstream_gene_variant',
        clinvar_sig: 'Pathogenic',
      }),
      makeTestRow({
        rowKey: 'clin::13281::v1::LOC107985729',
        family_id: '13281',
        variant_id: 'chr1:1435694:CCGAG:C',
        gene_symbol: 'LOC107985729',
        link_source: 'coding',
        impact: 'MODIFIER',
        consequence: 'downstream_gene_variant',
        clinvar_sig: 'Pathogenic',
      }),
      // Scenario 2: Explicit ClinVar GENEINFO overrides overlapping transcript genes
      makeTestRow({
        rowKey: 'clin::13281::v2::PEX12',
        family_id: '13281',
        variant_id: 'chr17:35577182:AGTT:A',
        gene_symbol: 'PEX12',
        link_source: 'coding',
        impact: 'MODERATE',
        consequence: 'disruptive_inframe_deletion',
        clinvar_sig: 'Pathogenic/Likely_pathogenic',
        infoColumns: { info_GENEINFO: 'PEX12:5193' },
      }),
      makeTestRow({
        rowKey: 'clin::13281::v2::OVERLAP_GENE',
        family_id: '13281',
        variant_id: 'chr17:35577182:AGTT:A',
        gene_symbol: 'OVERLAP_GENE',
        link_source: 'coding',
        impact: 'MODERATE',
        consequence: 'missense_variant',
        clinvar_sig: 'Pathogenic/Likely_pathogenic',
        infoColumns: { info_GENEINFO: 'PEX12:5193' },
      }),
    ];

    const filtered = filterRelevantClinvarRows(multiLinkRows);
    expect(filtered.map((r) => `${r.variant_id}::${r.gene_symbol}`)).toEqual([
      'chr1:1435694:CCGAG:C::VWA1',
      'chr17:35577182:AGTT:A::PEX12',
    ]);

    // Ensure spurious GREEN-DB link to BRCA1 does NOT trigger an ACMG secondary finding
    const acmgRes = evaluateAcmgSecondaryFindings(multiLinkRows, table, new Map(), '13281');
    expect(acmgRes.actionable).toHaveLength(0);
    expect(acmgRes.nonReportableCarriers).toHaveLength(0);

    // Ensure ClinvarView renders only the 2 relevant rows, not all 6
    render(<ClinvarView clinvarRows={multiLinkRows} activeFamilyId="13281" pedigreeByFamily={new Map()} />);
    expect(screen.getByTestId('clinvar-table').querySelectorAll('tbody tr')).toHaveLength(2);
    expect(screen.getByTestId('clinvar-table')).toHaveTextContent('VWA1');
    expect(screen.getByTestId('clinvar-table')).toHaveTextContent('PEX12');
    expect(screen.getByTestId('clinvar-table')).not.toHaveTextContent('LINC01770');
    expect(screen.getByTestId('clinvar-table')).not.toHaveTextContent('OVERLAP_GENE');
  });
});
