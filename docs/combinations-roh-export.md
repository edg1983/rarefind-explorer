# Combinations, ROH Regions, Candidate Variants & Exports

## Combinations & Compound-Heterozygote Explorer

The **Combinations & Comp-Het** tab supports two workflows:

1. **Gene-Level Compound-Heterozygote Pairs**:
   - Inspects candidate pairs sharing the same gene in the same family, explicitly labeling pair types (`Small + Small`, `Small + SV`, `Coding + Regulatory`) and whether either variant involves a `closest` or `controlled` regulatory link.
   - Toggle the `comphet` pair rule filter to restrict to pairs where both variants satisfy current Variant Explorer filters, export pairs as CSV/TSV, or click **Mark Pair** to classify a compound-het combination as **Candidate** or **Causative** for that family.
2. **Multi-Condition Combination Builder**:
   - Define multiple variant conditions (Source Type, Provenance, Inheritance Model, Impact) and find genes harboring hits across all configured conditions.

## ROH & Target Regions

The **ROH & Regions** tab supports both client-side homozygosity run detection and external BED overlays:

- **Client-Side Proband ROH Detector**: Configure minimum variants, minimum span (bp), maximum inter-variant gap, minimum homozygosity ratio, and X-chromosome hemizygous inclusion.
- **External ROH BED**: Upload a 3- or 4-column BED (`chrom start end [sample]`); when `AFFECTED_SHARED` is selected, RAREFIND Explorer intersects intervals shared across affected pedigree members.
- **Custom Target BED**: Restrict variants to user-supplied genomic intervals via **Custom BED Only** in the Filter Sidebar.

## Candidate & Causative Variants Curation

- **Marking Variants & Compound-Het Pairs**:
  - In **Variant Explorer**, click **Mark** on any row (or **Mark Candidate** / **Mark Causative** in the Details drawer) to classify a single variant as **Candidate** or **Causative** for its family with an optional analyst note.
  - In **Combinations & Comp-Het**, click **Mark Pair** on any compound-heterozygote pair to classify the combination as **Candidate** or **Causative** for its family.
  - Marked rows display color-coded `Candidate` / `Causative` badges and row highlighting across views.
- **Candidate Variants Tab**:
  - Displays all curated single variants and compound-het pairs saved across pedigrees, with summary counts (`Pedigrees`, `Causative`, `Candidate`, `Comp-Het Pairs`), pedigree/status/type filters, inline **Candidate ↔ Causative** status switching, and editable notes.
- **JSON & TSV Export / Import**:
  - Export curated candidates to **JSON**, **TSV**, or **CSV** (`rarefind_explorer_candidates.*`) and re-import from **JSON** or **TSV** across sessions (preserving both single variants and compound-het partner details).
- **Unsaved Candidates Reminder**:
  - Whenever candidate edits have not yet been exported, RAREFIND Explorer displays an amber **`Unsaved candidates — Export`** indicator in the header and prompts with a confirmation dialog before closing or reloading the browser tab.

## Exports

- Variant tables, gene summaries, compound-het pairs, candidate lists, ClinVar P/LP tables, and ACMG Secondary Findings export as spreadsheet-safe CSV or TSV (formula-injection protected).
- Overview charts, pedigree diagrams, and GADO histograms export as publication-ready SVG.
- Individual variants in Details / Gene Detail export **IGV Session XML** (`hg38`) centered on the variant locus.
