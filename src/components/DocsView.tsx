import React, { useMemo, useState } from 'react';

interface DocSection {
  id: string;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  bullets: string[];
  example?: string;
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: 'loading',
    category: 'Data & Security',
    title: 'Loading Parquet & Encrypted CVARENC1 Files',
    summary:
      'All Parquet parsing and CVARENC1 decryption execute 100% locally in your browser—no genomic data leaves your machine.',
    keywords: ['parquet', 'enc', 'cvarenc1', 'password', 'decrypt', 'data-dir', 'upload', 'folder'],
    bullets: [
      'Drag-and-drop or select multiple <FID>.candidates.parquet[.enc] and <FID>.clinvar.parquet[.enc] files.',
      'Password-protected .parquet.enc containers use Argon2id + AES-256-GCM (WebCrypto on 127.0.0.1 / HTTPS).',
      'Standalone binaries accept --data-dir <dir> to expose local files for one-click loading and --config <file.json> to pre-load session settings.',
    ],
    example: './rarefind-explorer-darwin-arm64 --data-dir ./cohort_out --config ./session_config.json',
  },
  {
    id: 'config-presets',
    category: 'Configuration',
    title: 'App Config JSON Structure & Custom Presets',
    summary:
      'Use a portable JSON session config file (loaded via CLI --config or the top-bar "Load Config" button) to pre-configure AF fields, custom filter presets, consequence INFO rules, and custom gene lists.',
    keywords: ['config', 'json', 'schema', 'structure', 'preset', 'custom', 'cli', 'af', 'session', 'defaultPresetId', 'customGenes'],
    bullets: [
      'version ("1.0"): schema version identifier.',
      'af: { cohortAfField, populationAfField } — INFO field names contrasted in Overview AF Distribution & AF Scatter (defaults: "AF" and "gnomad_af").',
      'presets: array of reusable presets { id, label, description, filter } where filter can specify any Variant Explorer setting (inheritanceModels, impacts, provenanceMode, infoFilters, consequenceRuleMode, consequenceInfoRules with conditionLogic "AND"|"OR", segregation, GADO thresholds, ROH).',
      'defaultPresetId: optional ID of a built-in or custom preset applied automatically when the config loads (or supply activeFilter to apply a raw FilterState directly).',
      'customGenes: optional array of HGNC gene symbols pre-loaded into the Custom Gene List.',
      'Tip: configure filters in the UI, click "+ Save Preset", then click "Export Config" to generate a valid JSON template automatically.',
    ],
    example:
      '{\n' +
      '  "version": "1.0",\n' +
      '  "af": { "cohortAfField": "AF", "populationAfField": "gnomad_af" },\n' +
      '  "defaultPresetId": "missense_or_reg",\n' +
      '  "customGenes": ["SCN1A", "BRCA1"],\n' +
      '  "presets": [\n' +
      '    {\n' +
      '      "id": "missense_or_reg",\n' +
      '      "label": "Missense (CADD>20 OR REVEL>=0.7) + Enhancers",\n' +
      '      "filter": {\n' +
      '        "consequenceRuleMode": "include_matching",\n' +
      '        "consequenceInfoRules": [\n' +
      '          {\n' +
      '            "id": "r1", "enabled": true,\n' +
      '            "consequences": ["missense_variant", "inframe_deletion"],\n' +
      '            "conditionLogic": "OR",\n' +
      '            "conditions": [\n' +
      '              { "id": "c1", "infoColumn": "cadd_phred", "op": ">", "value": "20", "includeMissing": false },\n' +
      '              { "id": "c2", "infoColumn": "revel", "op": ">=", "value": "0.7", "includeMissing": false }\n' +
      '            ]\n' +
      '          },\n' +
      '          {\n' +
      '            "id": "r2", "enabled": true,\n' +
      '            "consequences": ["greendb_enhancer", "greendb_promoter"],\n' +
      '            "conditionLogic": "AND",\n' +
      '            "conditions": [\n' +
      '              { "id": "c3", "infoColumn": "greendb_level", "op": ">=", "value": "3", "includeMissing": false }\n' +
      '            ]\n' +
      '          }\n' +
      '        ]\n' +
      '      }\n' +
      '    }\n' +
      '  ]\n' +
      '}',
  },
  {
    id: 'overview-pedigree-af',
    category: 'Overview',
    title: 'Overview Dashboard, Pedigree Diagram & AF Comparison',
    summary:
      'Inspect KPI counts, single-family pedigree diagrams with mating/descent connectors, and Cohort AF vs Population AF charts.',
    keywords: ['overview', 'pedigree', 'af', 'scatter', 'distribution', 'gnomad', 'cohort', 'svg'],
    bullets: [
      'Select a single family from the top-right "Active Family" dropdown to display its Pedigree Structure SVG diagram and Pedigree Summary table (hidden when viewing All Families).',
      'AF Distribution (grouped bars) and AF Scatter contrast Cohort AF (default: AF) against Population AF (default: gnomad_af).',
      'If either AF INFO column is missing in the loaded Parquet files, the panels show a warning listing available numeric INFO columns; override fields inline or via Session Config.',
    ],
  },
  {
    id: 'filtering-core',
    category: 'Filtering',
    title: 'Variant Explorer Filters & Filter Funnel Order',
    summary:
      'Variants pass sequentially through: Custom BED -> ROH -> Proband GQ/DP/AB -> Variant & INFO (incl. Consequence Rules) -> Inheritance & Segregation -> Gene & GADO.',
    keywords: ['filter', 'inheritance', 'dominant', 'recessive', 'denovo', 'compound_het', 'provenance', 'closest', 'controlled', 'gq', 'segregation'],
    bullets: [
      'Inheritance Models support ANY (at least one selected), ALL (must have all selected), and EXACT matching across dominant, recessive, denovo, and compound_het.',
      'Link Provenance classifies variants biologically into Coding (CDS & splice sites) ⊂ Exonic (Coding + UTRs & ncRNA exons) ⊂ Genic (Exonic + intronic), plus Flanking (upstream/downstream) and Regulatory closest-gene (is_closest_gene) / controlled-gene (is_controlled_gene) links.',
      'Drag & Drop Consequence Grouping: open "Customize Consequence Grouping" in Variant Explorer to reassign SO consequences across Coding, Exonic, Genic, Flanking, or Unassigned groups in real time (saved in localStorage and Session Config JSON).',
      'SVs can be exempted from proband GQ thresholds because many SV callers omit FORMAT/GQ.',
      'Segregation supports carrier-count rules (e.g. perfect_recessive, perfect_dominant, dnm_highconf) and per-sample genotype matrices (0/0, 0/1, 1/1).',
    ],
  },
  {
    id: 'consequence-info-rules',
    category: 'Filtering',
    title: 'Consequence-Specific INFO Filter Rules & GREEN-DB Consequences',
    summary:
      'Select multiple consequences per rule (including greendb_<std_type> regulatory consequences) and evaluate multiple INFO conditions with AND or OR logic.',
    keywords: ['consequence', 'info', 'cadd', 'spliceai', 'missense', 'splice_region', 'rule', 'revel', 'or', 'and', 'greendb', 'enhancer', 'promoter', 'regulatory', 'grouping', 'drag'],
    bullets: [
      'Multi-select consequences: check multiple SO consequences and/or GREEN-DB regulatory consequences (e.g. greendb_enhancer, greendb_promoter, greendb_bivalent, aligned with GREEN-VARAN v3 CSQ and GRCh38_GREEN-DB.bed.gz std_type) on each rule.',
      'Within-rule AND / OR logic: choose "ALL conditions must match (AND)" or "ANY condition can match (OR)" when evaluating multiple INFO conditions for the same consequence group (e.g. missense with CADD > 20 OR REVEL >= 0.7).',
      'Across rules: Union / OR mode keeps variants matching ANY enabled rule; Gate mode enforces thresholds on matching consequences while keeping unmentioned consequences untouched.',
      'All Consequence-Specific INFO Rules (including multi-consequence selections and conditionLogic) are saved in Custom Presets and Session Config JSON files.',
    ],
  },
  {
    id: 'genes-gado-panelapp',
    category: 'Genes & Panels',
    title: 'GADO Priority Lists, HGNC Map & PanelApp Import',
    summary:
      'Prioritize candidate genes using GADO HPO Z-scores/ranks and build disease gene lists directly from Genomics England PanelApp.',
    keywords: ['gado', 'hpo', 'panelapp', 'green', 'orange', 'amber', 'gene list', 'hgnc', 'igv'],
    bullets: [
      'GADO Mode 1 (Folder/Files): load <FID>.txt / <FID>.tsv / <FID>.gado.txt files (samples.txt is automatically ignored and Rank-before-Zscore format is handled automatically).',
      'GADO Mode 2 (Single Table): upload a multi-family TSV/CSV and map Family ID, Hgnc, Ensg, Zscore, and Rank columns.',
      'PanelApp Import: search Genomics England PanelApp by disease name and import either Green genes only (confidence >= 3) or Green + Orange genes (confidence >= 2) into your Custom Gene List.',
    ],
  },
  {
    id: 'clinvar-acmg',
    category: 'Clinical & ACMG',
    title: 'ClinVar P/LP Filter-Bypass & ACMG Secondary Findings',
    summary:
      'Review Pathogenic/Likely Pathogenic variants regardless of cohort INFO filters, alongside automated ACMG SF v3.3 actionable secondary findings evaluation.',
    keywords: ['clinvar', 'pathogenic', 'acmg', 'secondary', 'actionable', 'rescued', 'hfe', 'ttn', 'v3.3'],
    bullets: [
      'ClinVar P/LP rows show whether each variant passed cohort filters or was "Rescued" (filtered out by AF/quality filters).',
      'ACMG Secondary Findings evaluates loaded ClinVar P/LP variants against the embedded ACMG SF v3.3 table (81 genes) respecting each gene\'s "Variants to report" rule: All P/LP (AD/XL), 2 variants (AR hom or >=2 het), XL hemi/hom/2-het (ABCD1), HFE p.C282Y homozygotes only, and TTN truncating variants only.',
      'Upload a custom TSV with the same columns at any time to override the embedded ACMG table, or reset back to ACMG SF v3.3.',
    ],
  },
  {
    id: 'combinations-roh-export',
    category: 'Analysis & Export',
    title: 'Combinations, ROH Regions, Candidate Variants & Exports',
    summary:
      'Inspect Small+SV and Coding+Regulatory compound-het pairs, detect proband ROH blocks, curate Candidate/Causative findings across pedigrees, and export JSON/TSV/CSV/SVG/IGV XML.',
    keywords: ['comphet', 'compound', 'combination', 'roh', 'bed', 'saved', 'candidate', 'causative', 'bookmark', 'export', 'import', 'csv', 'tsv', 'json', 'igv', 'reminder'],
    bullets: [
      'Combinations & Comp-Het pairs maternal/paternal or multi-hit candidates per gene, highlighting Small+SV and Coding+Regulatory pairs, and lets you mark pairs as Candidate or Causative.',
      'ROH & Regions detects runs of homozygosity client-side and supports uploading external ROH BED (with AFFECTED_SHARED intersection) and Custom Target BED files.',
      'Candidate Variants tracks single variants and compound-het combinations marked as Candidate or Causative across pedigrees, supports JSON/TSV export & import, and warns before closing the app if unsaved candidate changes exist.',
    ],
  },
];

export const DocsView: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const categories = useMemo(() => {
    const cats = new Set<string>();
    DOC_SECTIONS.forEach((s) => cats.add(s.category));
    return ['ALL', ...cats];
  }, []);

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DOC_SECTIONS.filter((sec) => {
      if (selectedCategory !== 'ALL' && sec.category !== selectedCategory) return false;
      if (!q) return true;
      const hay = [
        sec.category,
        sec.title,
        sec.summary,
        ...sec.keywords,
        ...sec.bullets,
        sec.example ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [query, selectedCategory]);

  return (
    <div className="tab-view" role="region" aria-label="RAREFIND Explorer Documentation" data-testid="docs-view">
      <div className="panel-card">
        <div className="toolbar-row">
          <div>
            <h2>RAREFIND Explorer Quick Reference &amp; Documentation</h2>
            <p className="muted-text">
              Search filtering logic, session config schema, PanelApp import, GADO modes, and ACMG
              secondary finding rules.
            </p>
          </div>
          <span className="status-pill-light" data-testid="docs-match-count">
            {filteredSections.length} / {DOC_SECTIONS.length} topics
          </span>
        </div>

        <div className="inline-controls mt-sm">
          <input
            type="search"
            data-testid="docs-search-input"
            aria-label="Search documentation"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search docs (e.g. ACMG, PanelApp, CADD, pedigree, --config, GADO)..."
            className="docs-search-input"
          />
          <div className="btn-row-tight">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={selectedCategory === cat ? 'btn-primary btn-xs' : 'btn-secondary btn-xs'}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat === 'ALL' ? 'All Topics' : cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredSections.length === 0 ? (
        <div className="panel-card">
          <p className="empty-box" data-testid="docs-empty-state">
            No documentation topics matched &ldquo;{query}&rdquo;. Try searching for{' '}
            <code>filtering</code>, <code>ACMG</code>, <code>PanelApp</code>, <code>AF</code>, or{' '}
            <code>config</code>.
          </p>
        </div>
      ) : (
        <div className="docs-grid" data-testid="docs-sections-list">
          {filteredSections.map((sec) => (
            <article key={sec.id} className="panel-card doc-card" data-testid={`doc-card-${sec.id}`}>
              <span className="badge badge-info">{sec.category}</span>
              <h3 className="mt-xs">{sec.title}</h3>
              <p className="muted-text">{sec.summary}</p>
              <ul className="doc-bullets">
                {sec.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
              {sec.example && (
                <pre className="doc-code">
                  <code>{sec.example}</code>
                </pre>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
