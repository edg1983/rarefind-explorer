# Filtering Logic & Consequence-Specific INFO Rules

Variant Explorer applies filters deterministically in a sequential pipeline (visualized live in the **Filter Explorer** funnel tab):

1. **Family Scope** (`Active Family` / `Family Scope`)
2. **Custom Target BED** (`Custom BED Only`)
3. **ROH Regions** (`ROH Only` — checks VCF `info_roh` flag when `minRohKb == 0` plus computed or uploaded ROH BED intervals)
4. **Proband Quality (`GQ` / `DP` / `AB`)**
5. **Variant Attributes, Dynamic INFO Columns & Consequence-Specific INFO Rules**
6. **Inheritance Models & Segregation / Per-Sample Genotype Matrix**
7. **Gene Filter, Custom Gene List & GADO Priority Thresholds**

## Inheritance Models (`ANY` / `ALL` / `EXACT`)

Each candidate row carries one or more inheritance models evaluated by `cohort_analysis` (`dominant`, `recessive`, `denovo`, `compound_het`):

- **`ANY`**: Keep rows matching **at least one** selected model.
- **`ALL`**: Keep rows matching **every** selected model (e.g. `dominant` AND `denovo`).
- **`EXACT`**: Keep rows whose model set equals the **exact** selected set.

## Link Provenance (Coding / Exonic / Genic / Flanking / Regulatory)

Variants are classified biologically by their actual SO consequences rather than mere presence in `ANN`/`CSQ`, forming a nested hierarchy (**Coding ⊂ Exonic ⊂ Genic**), alongside **Flanking** and GREEN-DB **Regulatory** (`is_closest_gene`, `is_controlled_gene`):

- **Coding Only (CDS & Splice)**: Protein-coding CDS and splice-site consequences (`coding` or `coding+regulatory_*`).
- **Exonic (Coding + UTR / ncRNA Exons)**: Includes `coding` plus non-CDS exonic consequences (`5_prime_UTR_variant`, `3_prime_UTR_variant`, `non_coding_transcript_exon_variant`, etc.).
- **Genic (Exonic + Intronic)**: Includes `exonic` plus intronic/transcript consequences (`intron_variant`, `NMD_transcript_variant`, etc.).
- **Flanking**: `upstream_gene_variant` and `downstream_gene_variant` (outside gene boundaries; excluded from `Coding`, `Exonic`, and `Genic` filters).
- **Closest Gene Only**: `is_closest_gene == true`.
- **Controlled Gene Only**: `is_controlled_gene == true`.
- **Both Closest & Controlled**: `is_closest_gene == true && is_controlled_gene == true`.

### Customizing Consequence Grouping (Drag & Drop)

Open **Customize Consequence Grouping** in the **Variant Explorer** tab (or click **Adjust Groups** next to the Link Provenance selector) to drag and drop individual SO consequence terms between **Coding**, **Exonic**, **Genic**, **Flanking**, and **Unassigned**. Changes reclassify variant provenance badges and filters live, persist in `localStorage`, and export/import via Session Configuration JSON.

## Proband Quality & SV Exemption

- **Min GQ**: Evaluates affected samples (`AFFECTED`, default), `ALL` samples, or `ANY` sample. When **Exempt SVs from GQ threshold** is checked (default), structural variants without `FORMAT/GQ` are not dropped.
- **Min DP / Min AB / Max AB**: Filters on proband read depth and allele balance.

## Dynamic INFO Columns

Every extra VCF `INFO` column exported by `cohort_analysis` (`info_<name>`) appears automatically under **Dynamic INFO Columns** with type-appropriate controls:

- **Numeric**: Min / Max bounds + `Include missing` toggle.
- **Boolean**: `Any` / `True` / `False` + `Include missing` toggle.
- **String**: Case-insensitive substring match + `Include missing` toggle.

## Consequence-Specific INFO Filter Rules & GREEN-DB Regulatory Consequences

Regulatory links inferred from `GRCh38_GREEN-DB.bed.gz` (or GREEN-VARAN v3 `ANN`/`CSQ`/`BCSQ` updates) are standardized among variant consequences using the `std_type` column as **`greendb_<std_type>`** (for example: `greendb_enhancer`, `greendb_promoter`, `greendb_bivalent`, `greendb_silencer`, `greendb_insulator`). These appear alongside SO terms in the Overview Top Consequences chart, Variant Explorer consequence search, and Consequence-Specific INFO Rules.

Use **Consequence-Specific INFO Rules** in the left sidebar to apply different INFO thresholds to different consequence groups in a single filter pass.

### Example

- **Rule #1**: Consequences `missense_variant`, `inframe_deletion` with **`ANY (OR)`** logic → `cadd_phred > 20` **OR** `revel >= 0.7`
- **Rule #2**: Consequences `splice_region_variant`, `splice_donor_variant` with **`ALL (AND)`** logic → `spliceAI >= 0.5`
- **Rule #3**: Consequences `greendb_enhancer`, `greendb_promoter` → `greendb_level >= 3`

Each rule supports:

- **Multi-select consequence picker**: select multiple SO and/or `greendb_<std_type>` consequences via checkboxes (plus search/custom entry), matched case-insensitively against `&`-joined consequences.
- **Within-rule `AND` / `OR` condition logic** (`conditionLogic: "AND" | "OR"`): require **ALL** INFO conditions to pass (`AND`) or **ANY** INFO condition to pass (`OR`) for that consequence group.
- Operators `>`, `>=`, `<`, `<=`, `==`, `!=`, `contains` with an `Include missing` toggle per condition.
- Field resolution accepts either bare names (`cadd_phred`, `CADD`) or `info_`-prefixed names (`info_cadd_phred`), case-insensitively.

### Rule Combination Modes

| Mode | Behavior | Typical Use Case |
| --- | --- | --- |
| **Keep only variants matching a rule (Union / OR)** | A variant passes if it satisfies **any** enabled rule (consequence matches AND all INFO conditions of that rule hold). | Keep *missense with CADD > 20* **OR** *splice_region with SpliceAI >= 0.5* (plus optional LoF rule with no INFO threshold). |
| **Gate matching consequences; keep other consequences** | If a variant's consequence matches one or more enabled rules, it must pass at least one of those rules; variants with unmentioned consequences pass through untouched. | Require `CADD > 20` for missense and `SpliceAI >= 0.5` for splice_region while keeping all `stop_gained`/`frameshift` variants automatically. |

## Segregation & Per-Sample Genotype Matrix

Under **Segregation & Genotype Matrix**, you can combine:

- **Carrier-count segregation presets**: `perfect_recessive`, `perfect_dominant`, `dnm_permissive`, `dnm_highconf`.
- **Per-sample expected genotypes**: Require `0/0`, `0/1`, `1/1`, or `Any` for each individual in the active pedigree.
- Combine them via `Off`, `Carrier Segregation Only`, `Per-Sample Genotype Matrix Only`, `Segregation OR Genotype Matrix`, or `Segregation AND Genotype Matrix`.
