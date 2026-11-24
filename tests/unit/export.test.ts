import { describe, expect, it } from 'vitest';
import {
  buildIgvSessionXml,
  serializeCompHetPairs,
  serializeVariantsTable,
} from '../../src/lib/export';
import { extractCompHetPairs } from '../../src/lib/combinations';
import { makeTestRow } from './rowFactory';

describe('CSV/TSV/IGV export helpers', () => {
  it('escapes CSV commas/quotes and TSV tabs cleanly', () => {
    const r = makeTestRow({
      clinvar_sig: 'Pathogenic, "expert"',
      infoColumns: { info_note: 'tab\there' },
    });

    const csv = serializeVariantsTable([r], 'csv', ['info_note']);
    expect(csv).toContain('"Pathogenic, ""expert"""');

    const tsv = serializeVariantsTable([r], 'tsv', ['info_note']);
    expect(tsv.split('\n')[1]).toContain('tab here');
  });

  it('serializes compound-het pairs and IGV XML session', () => {
    const v1 = makeTestRow({
      rowKey: 'k1',
      variant_id: 'chr1:100:A:G',
      gene_symbol: 'GENE1',
      is_compound_het: true,
      compHetPartnersList: ['chr1:200:C:T'],
    });
    const v2 = makeTestRow({
      rowKey: 'k2',
      variant_id: 'chr1:200:C:T',
      gene_symbol: 'GENE1',
      is_compound_het: true,
      compHetPartnersList: ['chr1:100:A:G'],
    });

    const { pairs } = extractCompHetPairs([v1, v2]);
    const csv = serializeCompHetPairs(pairs, 'csv');
    expect(csv).toContain('GENE1');
    expect(csv).toContain('chr1:100:A:G');
    expect(csv).toContain('chr1:200:C:T');

    const xml = buildIgvSessionXml(v1);
    expect(xml).toContain('<Session genome="hg38" locus="chr1:850-1150"');
  });
});
