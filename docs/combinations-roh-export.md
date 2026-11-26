# Combinations, ROH Regions, Saved Variants & Exports

## Combinations & Compound-Heterozygote Explorer

The **Combinations & Comp-Het** tab supports two workflows:

1. **Gene-Level Compound-Heterozygote Pairs**:
   - Inspects candidate pairs sharing the same gene in the same family, explicitly labeling pair types (`Small + Small`, `Small + SV`, `Coding + Regulatory`) and whether either variant involves a `closest` or `controlled` regulatory link.
   - Toggle the `comphet` pair rule filter to restrict to pairs where both variants satisfy current Variant Explorer filters, and export pairs as CSV/TSV.
2. **Multi-Condition Combination Builder**:
   - Define multiple variant conditions (Source Type, Provenance, Inheritance Model, Impact) and find genes harboring hits across all configured conditions.

## ROH & Target Regions

The **ROH & Regions** tab supports both client-side homozygosity run detection and external BED overlays:

- **Client-Side Proband ROH Detector**: Configure minimum variants, minimum span (bp), maximum inter-variant gap, minimum homozygosity ratio, and X-chromosome hemizygous inclusion.
- **External ROH BED**: Upload a 3- or 4-column BED (`chrom start end [sample]`); when `AFFECTED_SHARED` is selected, Variant Explorer intersects intervals shared across affected pedigree members.
- **Custom Target BED**: Restrict variants to user-supplied genomic intervals via **Custom BED Only** in the Filter Sidebar.

## Saved Variants & Exports

- **Saved Variants**: Bookmark candidate variants from the Variant Explorer table with free-text clinical notes. Bookmarks persist in `localStorage`, highlight matching rows across views, and can be exported/imported as JSON, CSV, or TSV.
- **Exports**:
  - Variant tables, gene summaries, compound-het pairs, ClinVar P/LP tables, and ACMG Secondary Findings export as spreadsheet-safe CSV or TSV (formula-injection protected).
  - Overview charts, pedigree diagrams, and GADO histograms export as publication-ready SVG.
  - Individual variants in Gene Detail export **IGV Session XML** (`hg38`) centered on the variant locus.
