import { describe, expect, it } from 'vitest';
import {
  buildIgvSessionXml,
  serializeCompHetPairs,
  serializeSavedVariants,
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

  it('T-G2: neutralizes CSV/TSV formula injection while keeping negative numbers, and escapes IGV XML', () => {
    const dangerous = makeTestRow({
      variant_id: 'chr1:100:A:G--bad',
      family_id: 'FAM"1',
      gene_symbol: 'G<1>&',
      sv_len: -2500,
      clinvar_sig: '=CMD|" /C calc"!A0',
      infoColumns: {
        info_plus: '+1+1',
        info_minus_expr: '-2+3+cmd',
        info_at: '@SUM(1,1)',
        info_tab: '\t=1',
        info_cr: '\r=1',
        info_ws: '  =HYPERLINK()',
        info_neg: -1,
      },
    });

    const cols = [
      'info_plus',
      'info_minus_expr',
      'info_at',
      'info_tab',
      'info_cr',
      'info_ws',
      'info_neg',
    ];
    const csvLine = serializeVariantsTable([dangerous], 'csv', cols).split('\n')[1];
    expect(csvLine).toContain("'=CMD");
    expect(csvLine).toContain("'+1+1");
    expect(csvLine).toContain("'-2+3+cmd");
    expect(csvLine).toContain("'@SUM(1,1)");
    expect(csvLine).toContain("'\t=1");
    expect(csvLine).toContain("'\r=1");
    expect(csvLine).toContain("'  =HYPERLINK()");
    // Genuine negative numbers remain unprefixed
    expect(csvLine).toContain(',-2500,');
    expect(csvLine).toMatch(/,-1$/);

    const tsvFields = serializeVariantsTable([dangerous], 'tsv', cols).split('\n')[1].split('\t');
    expect(tsvFields.some((f) => f.startsWith("'=CMD"))).toBe(true);
    expect(tsvFields.some((f) => f === "'+1+1")).toBe(true);
    expect(tsvFields.some((f) => f === "'-2+3+cmd")).toBe(true);
    expect(tsvFields.some((f) => f === "'@SUM(1,1)")).toBe(true);
    expect(tsvFields.some((f) => f.startsWith("' =1"))).toBe(true);
    expect(tsvFields.includes('-2500')).toBe(true);
    expect(tsvFields.includes('-1')).toBe(true);

    const savedCsv = serializeSavedVariants(
      [
        {
          key: 'k',
          familyId: 'FAM1',
          variantId: 'chr1:1:A:G',
          geneSymbol: 'G1',
          chrom: 'chr1',
          pos: 1,
          end: 1,
          ref: 'A',
          alt: 'G',
          sourceType: 'small',
          linkSource: 'coding',
          inheritanceModels: 'dominant',
          clinvarSig: null,
          genotypesSummary: 'P1:0/1',
          note: '=HYPERLINK("http://evil","click")',
          savedAt: '2026-01-01',
        },
      ],
      'csv'
    );
    expect(savedCsv).toContain("'=HYPERLINK");

    const xml = buildIgvSessionXml(dangerous, 'hg38"bad');
    expect(xml).toContain('genome="hg38&quot;bad"');
    const commentLine = xml.split('\n').find((l) => l.includes('<!--'))!;
    const commentBody = commentLine.replace(/^\s*<!--/, '').replace(/-->\s*$/, '');
    expect(commentBody).not.toContain('--');
    expect(xml).toContain('G<1>&');
  });
});
