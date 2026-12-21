# 3-Trio Example Dataset (`13281`, `13292`, `Y079`)

Ready-to-analyze 3-trio real 1000 Genomes DRAGEN v4.4.7 dataset (`chr1,chr17,chr22`) generated with **GREEN-VARAN v3** (CSQ update enabled on both small variants and SVs), the latest `cohort_analysis` (biological `coding` ⊂ `exonic` ⊂ `genic` + `flanking` + `regulatory` provenance, canonical `greendb_<std_type>` regulatory consequences, and filter-bypassing ClinVar P/LP with NCBI `GENEINFO`), and `GADO 1.0.1`.

## Launch in Variant Explorer

```bash
# macOS (Apple Silicon)
./release/variant_explorer-darwin-arm64 \
  -data-dir ./example_dataset_3trios \
  -config ./example_dataset_3trios/session_config.json

# macOS (Intel)
./release/variant_explorer-darwin-amd64 \
  -data-dir ./example_dataset_3trios \
  -config ./example_dataset_3trios/session_config.json

# Linux
./release/variant_explorer-linux-amd64 \
  -data-dir ./example_dataset_3trios \
  -config ./example_dataset_3trios/session_config.json

# Windows (PowerShell)
.\release\variant_explorer-windows-amd64.exe `
  -data-dir .\example_dataset_3trios `
  -config .\example_dataset_3trios\session_config.json
```

Then click **Load --data-dir** in the top loader bar to load all 6 Parquet files (candidates + ClinVar P/LP for all 3 trios), and load the 3 `.gado.txt` files in the **Genes & GADO** tab (folder/multi-file mode).

## Trio Summary (`chr1,chr17,chr22`)

| Family ID | Proband (Sex, Pop) | Parents (Father / Mother) | Candidates (Small / SV) | Coding / Exonic / Genic / Flanking | Dom / Rec / DN / CompHet | Closest / Controlled | ClinVar P/LP (Unique Variants / `GENEINFO`) | GADO HPO Profile |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `13281` | `NA12344` (M, CEU) | `NA12347` / `NA12348` | 45,965 (44,224 / 1,741) | 177 / 772 / 12,621 / 2,617 | 3,069 / 3,312 / 104 / 40,008 | 9,913 / 28,549 | 2 (`VWA1` passed, `PFAS` rescued) | Neurodevelopmental / Epilepsy (`HP:0001250`, `HP:0001263`, `HP:0001252`) |
| `13292` | `NA07014` (F, CEU) | `NA07051` / `NA07031` | 47,567 (45,968 / 1,599) | 185 / 815 / 12,988 / 3,078 | 3,103 / 3,392 / 50 / 41,521 | 10,403 / 29,389 | 1 (`TBX4` rescued) | Cardiovascular / Cardiomyopathy (`HP:0001638`, `HP:0001644`, `HP:0011675`) |
| `Y079` | `NA19115` (F, YRI) | `NA19113` / `NA19114` | 82,871 (80,629 / 2,242) | 380 / 1,412 / 22,345 / 4,687 | 4,365 / 4,347 / 49 / 75,066 | 18,712 / 52,765 | 2 (`PEX12` passed, `ABCA4` rescued) | Neoplasm / Skeletal (`HP:0002664`, `HP:0000924`, `HP:0004322`) |

*Note: Exonic counts include Coding + non-CDS Exonic (UTRs/ncRNA exons); Genic counts include Exonic + Intronic/transcript links.*

## Annotations & Included Files
- **Small variants**: DRAGEN v4.4.7 joint-called trios, `bcftools norm -m -any`, `bcftools +fill-tags` (`AF`), `snpEff 5.1` (`GRCh38.p13` `ANN`), `echtvar 0.2.0` (`gnomad.v3.1.2`: `gnomad_popmax_af`, `gnomad_af`, `gnomad_nhomalt`), NCBI GRCh38 ClinVar (`CLNSIG`, `CLNDN`, `CLNREVSTAT`, `GENEINFO`), and **GREEN-VARAN v3** (`GRCh38_GREEN-DB.bed.gz` with CSQ update enabled: `greendb_id`, `greendb_stdtype`, `greendb_constraint`, `greendb_level`, plus canonical `greendb_<std_type>` consequences).
- **Structural variants**: DRAGEN v4.4.7 trio SV VCFs, `bcftools +fill-tags` (`AF`), and **GREEN-VARAN v3** `sv` (with CSQ update enabled).
- **Filters applied by `cohort_analysis`**: `gnomad_popmax_af < 0.01`, `QUAL >= 30`, `FILTER == "PASS"` (small); `FILTER == "PASS"` (SV). ClinVar P/LP rows bypass all filters.
- **Session Config (`session_config.json`)**: Pre-configures Cohort AF (`AF`), Population AF (`gnomad_popmax_af`), 13 chr1/chr17/chr22 ACMG SF v3.3 genes in Custom Genes, and two presets demonstrating Consequence-Specific INFO Rules (including `greendb_enhancer`/`greendb_promoter`/`greendb_bivalent` with `greendb_level >= 3`).
