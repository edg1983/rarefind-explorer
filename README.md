# rarefind-explorer

**RAREFIND** (*Regulatory And Rare Exonic Family Inheritance & Novel Discovery*) — `rarefind-explorer` is a modern rare-disease WGS pedigree variant exploration web application and standalone cross-platform desktop launcher for analyzing outputs from **`rarefind-cli`**.

Licensed for **non-commercial academic and research use only** (see [`LICENSE`](LICENSE)); commercial use requires a separate commercial license from the copyright holder. All third-party dependencies remain 100% permissively licensed (verified via `scripts/audit_licenses.mjs`).

All Parquet parsing, `CVARENC1` decryption, filtering, ROH detection, compound-heterozygote pairing, GADO prioritization, charting, and exports execute **100% locally in the browser** with zero data uploaded to any external server.

---

## Features

- **Local Parquet & `CVARENC1` Decryption**:
  - Load multiple `<FID>.candidates.parquet[.enc]` and `<FID>.clinvar.parquet[.enc]` files via file picker, folder picker, drag-and-drop, or the standalone launcher's `--data-dir`.
  - Client-side decryption of `CVARENC1` containers (Argon2id via `hash-wasm` + AES-256-GCM via WebCrypto `crypto.subtle` authenticating the full 48-byte header).
  - Handles 0-row Snappy Parquet files, `Int64` (`BigInt`) coordinate normalization, and `cohort_metadata` KV JSON.
- **Full `Variant_explorer` Exploration Parity**:
  - **Overview & Charts**: KPI summary cards, pedigree table/`SINGLETON` detection, inheritance model, variant type, consequence, chromosome, AF distribution/scatter, and ROH distribution SVG charts with SVG export.
  - **Variant Explorer & Dynamic Filters**: Filter by Family ID, Source Type (`small`/`sv`/`sv_type`), Inheritance Models (`dominant`, `recessive`, `denovo`, `compound_het` with `ANY`/`ALL`/`EXACT`), Link Provenance (`coding`, `regulatory_closest`, `regulatory_controlled`, `regulatory_both`), Consequence & Impact, Gene Search & `CUSTOM GENE LIST`, Chrom/Region, ClinVar, GADO Z-score/Rank, Proband GQ/DP/AB (with SV GQ exemption), dynamic `info_<field>` min/max/text + include-missing toggle, Segregation & Per-Sample Genotype Matrix, Filter Presets, and JSON Save/Load + `localStorage`.
  - **Combinations & Comp-Het Explorer**: Gene-level Compound-Het pairs (`Small + Small`, `Small + SV`, `Coding + Regulatory`), `comphet` pair filtering rule, and multi-condition Combination Builder.
  - **ROH & Regions**: Configurable client-side proband homozygosity / ROH detector plus external ROH BED (`AFFECTED_SHARED` intersection) and Custom Target BED intersection.
  - **Filter Explorer**: Sequential filter funnel (`Unfiltered -> BED -> ROH -> GQ -> Variant & INFO -> Inheritance/Seg -> Gene & GADO`), `% PASS` charts, categorical barplot, and interactive X/Y scatter plot.
  - **Pedigree & Samples**: SVG pedigree diagram, PLINK pedigree table, and per-sample carrier/genotype matrix.
  - **Genes & GADO**:
    - **Folder / Multi-file mode**: `<input multiple>` and `<input webkitdirectory>`, stripping `.gado.txt`/`.gado.tsv`/`.txt`/`.tsv`, ignoring `samples.txt`, handling `Rank` before `Zscore` (`GADO.jar` format).
    - **Single-table mode**: TSV/CSV upload with header auto-detection and user-configurable `Family ID`, `Hgnc`, `Ensg`, `Zscore`, and `Rank` column selectors.
    - Optional `hgnc_symbol_map.tsv` upload for symbol normalization, GADO Z-score histogram, Gene Detail panel, and IGV XML export.
  - **ClinVar P/LP Bypass**: Dedicated `.clinvar.parquet[.enc]` view highlighting `passed_configured_filters` (`Passed Filters` vs `Rescued / Filtered Out by Cohort Filters`).
  - **Candidate & Causative Variants**: Mark single variants or compound-het combinations as **Candidate** or **Causative** per family with editable notes, review and filter across pedigrees in the dedicated **Candidate Variants** tab, export/import via JSON or TSV (plus CSV), and receive a close reminder when unsaved candidates are present.

---

## Standalone Binaries (`release/`)

Pre-built zero-CGO (`CGO_ENABLED=0`) standalone executables embed `dist/` via Go `embed.FS`:

- `release/rarefind-explorer-linux-amd64`
- `release/rarefind-explorer-darwin-amd64`
- `release/rarefind-explorer-darwin-arm64`
- `release/rarefind-explorer-windows-amd64.exe`

### Launcher CLI Flags

```bash
./release/rarefind-explorer-linux-amd64 [--port 0] [--no-open] [--data-dir /path/to/rarefind_outputs] [--config /path/to/session_config.json]
```

- `--port <int>`: TCP port on `127.0.0.1` (default `0`, ephemeral free port). Always binds `127.0.0.1` so browser WebCrypto `crypto.subtle` runs in a Secure Context.
- `--no-open`: Do not open the OS browser automatically.
- `--data-dir <dir>`: Expose local `.parquet`/`.parquet.enc`/GADO/BED files read-only via `/api/data-files` and `/data/` with strict path-traversal protection.

---

## Supported Input Formats

1. **`rarefind-cli` Parquet Outputs**:
   - `<FID>.candidates.parquet` / `<FID>.clinvar.parquet` (Snappy-compressed, `cohort_metadata` KV JSON, 35 fixed columns + typed `info_<field>` columns).
   - Encrypted `.parquet.enc` (`CVARENC1` 48-byte header: 8B magic `CVARENC1`, LE `u32` `m_cost`, `t_cost`, `p_cost`, 16B salt, 12B nonce + AES-256-GCM ciphertext with 48B header AAD).
2. **GADO HPO Priority Lists**:
   - Folder/multi-file (`<FID>.txt`, `<FID>.tsv`, `<FID>.gado.txt`; `samples.txt` ignored).
   - Single-table TSV/CSV with configurable `Family ID` column.
3. **BED Files**:
   - ROH BED (`chrom start end [sample]`) and Custom Target BED (`chrom start end`).

---

## Development, Testing & Release Build

On HPC systems with Environment Modules, load Node.js 22+ and Go 1.21+:

```bash
module load nodejs/22.17.0 go
npm install
```

### Verification Commands

```bash
# 1. Dependency license audit (fails on GPL/AGPL/LGPL/MPL/SSPL/unknown)
node scripts/audit_licenses.mjs

# 2. TypeScript typecheck
npx tsc --noEmit

# 3. Unit tests (Vitest)
npx vitest run

# 4. Go launcher unit tests
(cd launcher && go test ./...)

# 5. Production web build + cross-compiled release binaries
bash scripts/build_release.sh

# 6. Headless Chromium E2E tests against release/variant_explorer-linux-amd64
npx playwright test
```

---

## License Policy

Licensed under the [MIT License](LICENSE). All npm and Go dependencies are strictly restricted to permissive open-source licenses (`MIT`, `MIT-0`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Zlib`, `CC0-1.0`, `CC-BY-4.0`) enforced by `scripts/audit_licenses.mjs`. Specifically, `vite@^7.0.0` is pinned to avoid `vite@8`'s `MPL-2.0` `lightningcss` dependency, and `launcher/go.mod` uses zero external Go modules.
