# variant_explorer

`variant_explorer` is a modern, permissively licensed (MIT) cross-platform application for exploring rare-disease candidate variants produced by `cohort_analysis`.

## Architecture Overview

- **Client-side Web Application**: React + TypeScript + Vite single-page application loading local `cohort_analysis` Parquet outputs (`.candidates.parquet`, `.clinvar.parquet`) directly in the browser, including client-side Argon2id + AES-256-GCM decryption for password-protected `.enc` files.
- **Rare-Disease Exploration Views**: Interactive filtering across the four evaluated inheritance models (`dominant`, `recessive`, `denovo`, `compound_het`), variant types (small variants, SVs, regulatory-linked variants with `closest_gene` vs `controlled_gene` provenance), ClinVar Pathogenic / Likely Pathogenic tables, variant combinations / compound-het exploration, ROH/homozygosity filtering, pedigree/sample genotype matrices, summary charts, and CSV/TSV export.
- **GADO Integration**: Optional HPO-based gene prioritization supporting both per-family folder mode (`<FID>.txt`/`.tsv`) and single-table mode with configurable Family ID and gene/score columns.
- **Cross-Platform Standalone Binaries**: Static production web app bundle (`dist/`) embedded into zero-CGO Go (`CGO_ENABLED=0`, BSD-3-Clause) standalone executables for macOS (`darwin/amd64`, `darwin/arm64`), Windows (`windows/amd64.exe`), and Linux (`linux/amd64`).

## License

Licensed under the [MIT License](LICENSE). All dependencies are restricted to permissive open-source licenses (MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, Zlib).
