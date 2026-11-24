import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCohortFileBytes } from '../../src/lib/parquetLoader';
import { GeneratedFixtures, generateCohortFixtures } from './fixturesHelper';

describe('parquetLoader with real cohort_analysis Parquet outputs', () => {
  let fixtures: GeneratedFixtures | undefined;

  beforeAll(() => {
    fixtures = generateCohortFixtures();
  });

  afterAll(() => {
    if (fixtures?.workDir) {
      fs.rmSync(fixtures.workDir, { recursive: true, force: true });
    }
  });

  it('parses unencrypted candidates Parquet, cohort_metadata, BigInt->number, and regulatory provenance', async () => {
    const bytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures!.plainOutDir, 'FAM1.candidates.parquet'))
    );
    const loaded = await loadCohortFileBytes(bytes, 'FAM1.candidates.parquet');

    expect(loaded.encrypted).toBe(false);
    expect(loaded.metadata.family_id).toBe('FAM1');
    expect(loaded.metadata.table_type).toBe('candidates');
    expect(loaded.metadata.dataset_name).toBe('M4_Test_Cohort');
    expect(loaded.metadata.pedigree.length).toBe(3);
    expect(loaded.rowCount).toBeGreaterThanOrEqual(7);

    // Verify Int64 BigInt fields converted to JS number cleanly
    for (const row of loaded.rows) {
      expect(typeof row.pos).toBe('number');
      expect(typeof row.end).toBe('number');
      if (row.sv_len !== null) expect(typeof row.sv_len).toBe('number');
    }

    // Verify closest vs controlled regulatory provenance separated cleanly
    const closestRow = loaded.rows.find(
      (r) => r.gene_symbol === 'GENE_CLOSEST_A' && r.variant_id === 'chr2:2100:A:G'
    );
    const controlledRow = loaded.rows.find(
      (r) => r.gene_symbol === 'GENE_CONTROLLED_B' && r.source_type === 'small'
    );
    expect(closestRow?.is_closest_gene).toBe(true);
    expect(closestRow?.is_controlled_gene).toBe(false);
    expect(closestRow?.link_source).toBe('regulatory_closest');
    expect(closestRow?.regulatory_region_ids).toBe('REG_2');

    expect(controlledRow?.is_closest_gene).toBe(false);
    expect(controlledRow?.is_controlled_gene).toBe(true);
    expect(controlledRow?.link_source).toBe('regulatory_controlled');

    // Verify SV comp-het partner
    const svRow = loaded.rows.find((r) => r.source_type === 'sv');
    expect(svRow?.sv_type).toBe('DEL');
    expect(svRow?.sv_len).toBe(-2500);
    expect(svRow?.is_compound_het).toBe(true);
    expect(svRow?.compHetPartnersList.length).toBeGreaterThanOrEqual(1);
  });

  it('parses clinvar.parquet with passed_configured_filters=false for rescued P/LP variants', async () => {
    const bytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures!.plainOutDir, 'FAM1.clinvar.parquet'))
    );
    const loaded = await loadCohortFileBytes(bytes, 'FAM1.clinvar.parquet');

    expect(loaded.metadata.table_type).toBe('clinvar');
    expect(loaded.rowCount).toBe(1);
    expect(loaded.rows[0].gene_symbol).toBe('CLINGENE');
    expect(loaded.rows[0].clinvar_sig).toBe('Pathogenic');
    expect(loaded.rows[0].passed_configured_filters).toBe(false);
  });

  it('handles 0-row Snappy Parquet files cleanly with full metadata', async () => {
    const bytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures!.plainOutDir, 'FAM_EMPTY.candidates.parquet'))
    );
    const loaded = await loadCohortFileBytes(bytes, 'FAM_EMPTY.candidates.parquet');

    expect(loaded.metadata.family_id).toBe('FAM_EMPTY');
    expect(loaded.rowCount).toBe(0);
    expect(loaded.rows).toEqual([]);
    expect(loaded.metadata.pedigree.length).toBe(1);
  });

  it('loads encrypted .parquet.enc with password', async () => {
    const bytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures!.encOutDir, 'FAM1.candidates.parquet.enc'))
    );
    const loaded = await loadCohortFileBytes(bytes, 'FAM1.candidates.parquet.enc', fixtures!.password);
    expect(loaded.encrypted).toBe(true);
    expect(loaded.metadata.family_id).toBe('FAM1');
    expect(loaded.rowCount).toBeGreaterThanOrEqual(7);
  });
});
