import { describe, expect, it } from 'vitest';
import {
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
});
