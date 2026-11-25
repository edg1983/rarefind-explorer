import { describe, expect, it } from 'vitest';
import {
  detectTableDelimiter,
  formatGadoZscore,
  matchGadoForRow,
  parseGadoFolderFiles,
  parseGadoHeaders,
  parseGadoSingleTable,
  parseHgncSymbolMapTsv,
} from '../../src/lib/gado';
import { makeTestRow } from './rowFactory';

describe('GADO integration (folder mode & single-table configurable FID mode)', () => {
  it('parses folder mode ignoring samples.txt, handling Rank before Zscore, empty Hgnc, NA, and duplicate genes', () => {
    const files = [
      { name: 'samples.txt', content: 'FAM1\nFAM2\n' },
      {
        name: 'FAM1.gado.txt',
        content: [
          'Ensg\tHgnc\tRank\tZscore\tHP:0001',
          'ENSG00000100003\tGENE1\t1\t5.50\t5.50',
          'ENSG00000100003\tGENE1\t4\t2.10\t2.10',
          'ENSG00000100009\t\t2\t3.20\t3.20',
          'ENSG00000100010\tGENE_NA\tNA\tNaN\tNA',
        ].join('\n'),
      },
    ];

    const data = parseGadoFolderFiles(files, ['FAM1']);
    expect(data.mode).toBe('folder');
    expect(data.entriesByFamily.has('samples')).toBe(false);
    expect(data.entriesByFamily.get('FAM1')?.length).toBe(3);

    // Duplicate GENE1 kept higher Zscore 5.50
    const rowGene1 = makeTestRow({ family_id: 'FAM1', gene_symbol: 'GENE1', ensembl_gene_id: 'ENSG00000100003' });
    const hit1 = matchGadoForRow(rowGene1, data);
    expect(hit1?.zscore).toBe(5.5);
    expect(hit1?.rank).toBe(1);

    // Empty Hgnc matched via Ensg fallback (even with version suffix)
    const rowEnsg = makeTestRow({
      family_id: 'FAM1',
      gene_symbol: 'RENAMED',
      ensembl_gene_id: 'ENSG00000100009.4',
    });
    const hit2 = matchGadoForRow(rowEnsg, data);
    expect(hit2?.zscore).toBe(3.2);
  });

  it('parses single-table CSV/TSV with custom configurable Family ID column and HGNC symbol map', () => {
    const tableText = [
      'CustomCaseCol,EnsemblGene,Symbol,GadoRank,ScoreZ',
      'FAM_X,ENSG00000100001,OLD_ALIAS,1,6.25',
      'FAM_Y,ENSG00000100002,GENE_Y,2,4.10',
    ].join('\n');

    const { headers, suggestedMapping } = parseGadoHeaders(tableText);
    expect(headers).toEqual(['CustomCaseCol', 'EnsemblGene', 'Symbol', 'GadoRank', 'ScoreZ']);
    expect(suggestedMapping.familyIdCol).toBe(''); // non-standard column name

    const hgncMap = parseHgncSymbolMapTsv(
      'input_symbol\tofficial_symbol\thgnc_id\tensembl_gene_id\tlocus_group\tmatch_type\tambiguous\tcandidates\n' +
        'OLD_ALIAS\tNEW_OFFICIAL\tHGNC:1\tENSG00000100001\tprotein-coding gene\tprev_symbol\tfalse\t\n'
    );

    const parsed = parseGadoSingleTable(
      tableText,
      'cohort_gado.csv',
      {
        familyIdCol: 'CustomCaseCol',
        hgncCol: 'Symbol',
        ensgCol: 'EnsemblGene',
        zscoreCol: 'ScoreZ',
        rankCol: 'GadoRank',
      },
      ['FAM_X', 'FAM_Y'],
      hgncMap
    );

    const row = makeTestRow({
      family_id: 'FAM_X',
      gene_symbol: 'NEW_OFFICIAL',
      ensembl_gene_id: null,
    });
    const hit = matchGadoForRow(row, parsed);
    expect(hit?.zscore).toBe(6.25);
    expect(hit?.harmonizedHgnc).toBe('NEW_OFFICIAL');
  });

  it('formats GADO Z-scores preserving 2..4 decimal places without extra trailing zeros', () => {
    expect(formatGadoZscore(6.1)).toBe('6.10');
    expect(formatGadoZscore(0)).toBe('0.00');
    expect(formatGadoZscore(-0)).toBe('0.00');
    expect(formatGadoZscore(10.25)).toBe('10.25');
    expect(formatGadoZscore(4.125)).toBe('4.125');
    expect(formatGadoZscore(-2.456)).toBe('-2.456');
    expect(formatGadoZscore(1.2345)).toBe('1.2345');
    expect(formatGadoZscore(1.23456)).toBe('1.2346');
    expect(formatGadoZscore(null)).toBe('—');
    expect(formatGadoZscore(Number.NaN)).toBe('—');
  });

  it('warns clearly on missing families and rejects colliding or malformed single-table inputs', () => {
    const missingFidRes = parseGadoSingleTable(
      'PedigreeID\tEnsg\tHgnc\tZscore\tRank\nFAM_OTHER\tENSG1\tSCN1A\t9.9\t1\n',
      'other.tsv',
      { familyIdCol: 'PedigreeID', hgncCol: 'Hgnc', ensgCol: 'Ensg', zscoreCol: 'Zscore', rankCol: 'Rank' },
      ['FAM_X']
    );
    expect(missingFidRes.warnings.join(' ')).toMatch(/not found/i);
    expect(missingFidRes.warnings.join(' ')).toMatch(/no matching families found/i);

    const collideRes = parseGadoSingleTable(
      'Gene\tFoo\nSCN1A\tbar\n',
      'missing_cols.tsv',
      { familyIdCol: 'Gene', hgncCol: 'Gene', ensgCol: '', zscoreCol: '', rankCol: '' },
      ['FAM_MAL']
    );
    expect(collideRes.entriesByFamily.size).toBe(0);
    expect(collideRes.warnings.join(' ')).toMatch(/cannot be the same/i);

    const collideWithEnsgRes = parseGadoSingleTable(
      'Gene\tEnsg\tZscore\nFAM_MAL\tENSG1\t5.0\n',
      'collide_ensg.tsv',
      { familyIdCol: 'Gene', hgncCol: 'Gene', ensgCol: 'Ensg', zscoreCol: 'Zscore', rankCol: '' },
      ['FAM_MAL']
    );
    expect(collideWithEnsgRes.entriesByFamily.size).toBe(0);
    expect(collideWithEnsgRes.warnings.join(' ')).toMatch(/cannot be the same/i);

    const missingScoreRankRes = parseGadoSingleTable(
      'PedigreeID\tGene\tOther\nFAM_MAL\tSCN1A\tbar\n',
      'no_score_rank.tsv',
      { familyIdCol: 'PedigreeID', hgncCol: 'Gene', ensgCol: '', zscoreCol: '', rankCol: '' },
      ['FAM_MAL']
    );
    expect(missingScoreRankRes.entriesByFamily.size).toBe(0);
    expect(missingScoreRankRes.warnings.join(' ')).toMatch(/Z-score or Rank/i);

    const garbage = parseGadoHeaders('@@@not-a-tsv@@@\n');
    expect(garbage.headers.length).toBeLessThan(2);
    expect(garbage.previewRows.length).toBe(0);
  });

  it('T-G4: skips leading/mid-file # comments, strips UTF-8 BOM, handles CRLF, and detects comma-rich TSV headers', () => {
    const folderContent = [
      '# GADO v1.0 output',
      '# generated 2026-11-25',
      '\uFEFF#Ensg\tHgnc\tZscore\tRank',
      '# comment\tFAKE_GENE\t9.9\t1',
      'ENSG00000144285\tSCN1A\t6.5\t1',
    ].join('\r\n');

    const folderData = parseGadoFolderFiles(
      [{ name: 'FAM1.txt', content: folderContent }],
      ['FAM1']
    );
    const fam1Entries = folderData.entriesByFamily.get('FAM1') ?? [];
    expect(fam1Entries.map((e) => e.hgnc)).toEqual(['SCN1A']);
    expect(fam1Entries[0].zscore).toBe(6.5);

    const singleContent = [
      '# GADO cohort summary',
      '\uFEFF#Family_ID\tEnsg\tHgnc\tZscore\tRank',
      '# comment\tENSG000\tFAKE_GENE\t9.9\t1',
      'FAM1\tENSG00000144285\tSCN1A\t7.2\t1',
    ].join('\r\n');
    const hdr = parseGadoHeaders(singleContent);
    expect(hdr.headers).toEqual(['Family_ID', 'Ensg', 'Hgnc', 'Zscore', 'Rank']);
    const singleData = parseGadoSingleTable(
      singleContent,
      'gado.tsv',
      hdr.suggestedMapping,
      ['FAM1']
    );
    expect((singleData.entriesByFamily.get('FAM1') ?? []).map((e) => e.hgnc)).toEqual(['SCN1A']);

    expect(detectTableDelimiter('Hgnc\tNotes(a,b,c)\nSCN1A\tfoo')).toBe('\t');
  });
});
