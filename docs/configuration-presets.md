# Session Configuration & Custom Filter Presets

RAREFIND Explorer supports reusable **Custom Variant Filtering Presets** and a portable **Session Configuration JSON** that can be passed on the command line (`--config`) or loaded directly inside the web UI.

## Creating Custom Presets in the UI

1. Configure any combination of filters in the **Variant Explorer** sidebar (inheritance models, provenance, impacts, dynamic INFO filters, Consequence-Specific INFO Rules, segregation, GADO thresholds, ROH, quality).
2. Click **+ Save Preset** next to the **Preset** dropdown.
3. Enter a preset name (and optional description) and click **Save Current Filters as Preset**.
4. Your preset immediately appears under **Custom Presets** in the Preset selector, persists in browser `localStorage`, and is automatically included when you click **Export Config**.

## Session Configuration JSON Schema

```json
{
  "version": "1.0",
  "af": {
    "cohortAfField": "AF",
    "populationAfField": "gnomad_popmax_af"
  },
  "defaultPresetId": "rare_missense_splice",
  "customGenes": ["SCN1A", "BRCA1", "MYH7"],
  "presets": [
    {
      "id": "rare_missense_splice",
      "label": "Rare Missense (CADD>20) + Splice (SpliceAI>=0.5)",
      "description": "High-impact LoF plus filtered missense and splice-region candidates",
      "filter": {
        "consequenceRuleMode": "include_matching",
        "consequenceInfoRules": [
          {
            "id": "rule_lof",
            "enabled": true,
            "consequences": ["stop_gained", "frameshift_variant", "splice_donor_variant", "splice_acceptor_variant"],
            "conditions": []
          },
          {
            "id": "rule_missense",
            "enabled": true,
            "consequences": ["missense_variant", "inframe_deletion"],
            "conditionLogic": "OR",
            "conditions": [
              { "id": "c1", "infoColumn": "cadd_phred", "op": ">", "value": "20", "includeMissing": false },
              { "id": "c1b", "infoColumn": "revel", "op": ">=", "value": "0.7", "includeMissing": false }
            ]
          },
          {
            "id": "rule_regulatory",
            "enabled": true,
            "consequences": ["greendb_enhancer", "greendb_promoter"],
            "conditionLogic": "AND",
            "conditions": [
              { "id": "c2", "infoColumn": "greendb_level", "op": ">=", "value": "3", "includeMissing": false }
            ]
          }
        ],
        "infoFilters": {
          "info_gnomad_popmax_af": {
            "min": "",
            "max": "0.005",
            "text": "",
            "boolValue": "any",
            "includeMissing": true
          }
        }
      }
    }
  ]
}
```

### Supported Top-Level Keys

| Field | Description |
| --- | --- |
| `version` | Schema version string (`"1.0"`). |
| `af.cohortAfField` | INFO field name for Cohort AF in Overview AF plots (default: `"AF"`). |
| `af.populationAfField` | INFO field name for Population AF in Overview AF plots (default: `"gnomad_af"`). |
| `presets` | Array of custom `CustomFilterPreset` objects (`id`, `label`, optional `description`, and partial `filter`). |
| `defaultPresetId` | Optional ID of a built-in or custom preset to apply automatically when the config loads. |
| `consequenceGrouping` | Optional custom `{ coding, exonic, genic, flanking }` SO consequence mapping overriding the default biological grouping. |
| `activeFilter` | Optional partial `FilterState` applied immediately on load (overrides `defaultPresetId` if both are present). |
| `customGenes` | Optional array of HGNC gene symbols loaded into the Custom Gene List. |

## Loading a Configuration File

- **From CLI (Standalone Binary)**:
  ```bash
  ./rarefind-explorer-darwin-arm64 --config ./my_session_config.json --data-dir ./cohort_out
  ```
  The launcher validates the JSON at startup and exposes it read-only via `/api/config`; the UI applies it automatically on page load.
- **From the UI**:
  Click **Load Config** in the top loader bar to load any Session Config JSON (or click **Export Config** to download your current session setup).
- **Single-Filter JSON**:
  The **Save JSON / Load JSON** buttons at the bottom of the Filter Sidebar continue to export/import individual `FilterState` snapshots as well.
