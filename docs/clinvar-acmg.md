# ClinVar P/LP Bypass & ACMG Secondary Findings

## ClinVar P/LP Filter-Bypass Table

When `clinvar_field` is configured in `cohort_analysis`, all variants reported as **Pathogenic** or **Likely Pathogenic** are written to `<FID>.clinvar.parquet[.enc]` **disregarding any configured cohort INFO filter**.

In the **ClinVar P/LP** tab:

- Rows that passed cohort INFO filters are badged **Passed Filters**.
- Rows that would have been excluded by cohort INFO filters (e.g. AF or quality cutoffs) are highlighted as **Rescued / Filtered Out by Cohort Filters**.
- Filter between `All ClinVar P/LP`, `Rescued Only`, and `Passed Cohort Filters Only`, search by gene/variant/significance, and export to CSV or TSV.

## ACMG Actionable Secondary Findings

Above the ClinVar P/LP table, Variant Explorer automatically evaluates all loaded ClinVar Pathogenic / Likely Pathogenic variants against the **ACMG Secondary Findings** gene list.

### Embedded ACMG SF v3.3 Table & Custom Override

- **Default**: Embeds `acmg_data/ACMG_SF_v3.3.tsv` directly inside the application (`81` actionable genes / `100` gene-disease entries), so evaluation works 100% offline.
- **Custom Override**: Click **Override ACMG TSV** to upload any custom tab-separated file with the same schema (`Gene`, `Gene MIM`, `Disease/Phenotype`, `Disorder MIM`, `Phenotype Category`, `Inheritance`, `SF List Version`, `Variants to report`). Click **Reset to ACMG v3.3** at any time to revert.

### Reporting Threshold Logic (`Variants to report`)

Each ACMG gene is evaluated per family (prioritizing affected/proband samples from the pedigree) according to its exact `Variants to report` rule:

| Rule Pattern (ACMG SF v3.3) | Examples | Actionable Reporting Condition |
| --- | --- | --- |
| `All P and LP` | `BRCA1`, `LDLR`, `MYH7`, `FBN1` (AD), `TRDN` | **>= 1** carried P/LP variant (het, hom, or hemi). |
| `All hemi, het, homozygous P and LP` | `GLA`, `OTC` (XL) | **>= 1** carried P/LP variant (hemizygous, heterozygous, or homozygous). |
| `P and LP (2 variants)` | `ATP7B`, `BTD`, `GAA`, `MUTYH`, `RPE65` (AR) | **>= 1 homozygous ALT** P/LP variant **OR >= 2 distinct heterozygous** P/LP variants in the same gene. |
| `All hemi or homozygous P and LP or 2 het. P/LP variants` | `ABCD1` (XL) | **>= 1 hemizygous** OR **>= 1 homozygous ALT** OR **>= 2 distinct heterozygous** P/LP variants. |
| `p.C282Y homozygotes only` | `HFE` (AR) | **Homozygous ALT** variant matching `p.C282Y` / `p.Cys282Tyr` / `c.845G>A` / `rs1800562` / GRCh38 `chr6:26092913 G>A` (or GRCh37 `chr6:26093141 G>A`). |
| `P and LP (truncating variants only)` | `TTN` (AD) | **>= 1 truncating P/LP variant** (`HIGH` impact, `stop_gained`, `frameshift`, canonical `splice_donor`/`splice_acceptor`, `start_lost`, `transcript_ablation`, or disruptive SV). |

Variants in ACMG genes that do **not** meet the reporting threshold (for example, a single heterozygous carrier in an autosomal recessive `P and LP (2 variants)` gene, or a non-truncating missense variant in `TTN`) are listed separately in a collapsible **ACMG Gene Variants Not Meeting Secondary Finding Threshold** table so analysts have complete transparency without false-positive alerts.
