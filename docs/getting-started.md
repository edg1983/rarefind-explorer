# Getting Started & Overview Dashboard

## Launching the Application

### Standalone Binaries (macOS, Windows, Linux)

Download the pre-built executable for your operating system from the GitHub Release page:

| Platform | Binary |
| --- | --- |
| macOS (Apple Silicon M1–M4) | `rarefind-explorer-darwin-arm64` |
| macOS (Intel) | `rarefind-explorer-darwin-amd64` |
| Windows (x86_64) | `rarefind-explorer-windows-amd64.exe` |
| Linux (x86_64) | `rarefind-explorer-linux-amd64` |

Supported CLI flags:

- `--port <int>`: TCP port on `127.0.0.1` (default `0`, automatically chooses an ephemeral free port).
- `--no-open`: Start the local server without opening a browser window.
- `--data-dir <dir>`: Expose local `.parquet`, `.parquet.enc`, `.tsv`, `.txt`, `.csv`, and `.bed` files read-only via `/api/data-files` for one-click loading in the UI.
- `--config <file.json>`: Pre-load a RAREFIND Explorer Session Configuration JSON file (AF fields, custom presets, default preset, custom genes) automatically at startup.

!!! tip "macOS Gatekeeper"
    If macOS warns that the downloaded binary is from an unidentified developer, clear the quarantine attribute once:
    ```bash
    xattr -d com.apple.quarantine ./rarefind-explorer-darwin-arm64
    ```

## Loading Cohort Files

In the **Cohort Parquet File Loader** panel at the top of the app:

1. **Drag-and-drop** or click **Select Parquet / .enc Files** / **Select Output Folder** to load `<FID>.candidates.parquet[.enc]` and `<FID>.clinvar.parquet[.enc]`.
2. If you launched with `--data-dir`, click **Load --data-dir** to ingest all Parquet files from that folder.
3. For encrypted `.parquet.enc` (`CVARENC1`) files, enter the decryption password and click **Unlock & Load**. Use **Apply to all** to decrypt an entire batch with one password entry.

## Overview & Charts

The **Overview & Charts** tab provides high-level cohort and family summaries:

- **KPI Summary Cards**: Distinct variants, Small vs SV breakdown, Dominant/Recessive/De novo/Comp-Het counts, ClinVar P/LP count, and GADO matched genes.
- **Single-Family Pedigree Structure & Summary**:
  - When a **single family** is selected in the top-right **Active Family** selector, Variant Explorer renders an interactive clinical SVG pedigree diagram (male squares, female circles, unknown-sex diamonds, filled affected symbols, horizontal mating lines, vertical parent-offspring descent lines, and sibship bars) alongside the PLINK pedigree table.
  - When **All Families** is selected, the pedigree section is automatically hidden to keep cohort-wide overview clean.
- **Cohort AF vs Population AF Plots**:
  - **AF Distribution** contrasts binned variant counts for **Cohort AF** (default INFO column: `AF`) vs **Population AF** (default INFO column: `gnomad_af`) in side-by-side grouped bars.
  - **AF Scatter** plots **Population AF (X-axis)** against **Cohort AF (Y-axis)** per distinct variant.
  - Both fields can be changed inline in the Overview AF bar or configured persistently via a [Session Config JSON](configuration-presets.md).
  - If one or both configured columns are absent from the loaded Parquet files, both panels display a clear warning banner naming the missing column(s) and listing available numeric INFO columns.
