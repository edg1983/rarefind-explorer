import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const PREBUILT_FIXTURES_DIR = path.resolve(THIS_DIR, '../fixtures/prebuilt');

export const COHORT_BIN =
  process.env.RAREFIND_CLI_BIN ||
  path.resolve(THIS_DIR, '../../../rarefind-cli/target/release/rarefind-cli');

export interface GeneratedFixtures {
  workDir: string;
  plainOutDir: string;
  encOutDir: string;
  password: string;
  gadoFolderDir: string;
  gadoSingleTablePath: string;
  hgncMapPath: string;
}

export function getTestScratchBase(): string {
  const dir = path.join(os.tmpdir(), 'rarefind_explorer_test_fixtures');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function generateCohortFixtures(baseTempDir: string = getTestScratchBase()): GeneratedFixtures {
  const workDir = fs.mkdtempSync(path.join(baseTempDir, 've_fixtures_'));
  const plainOutDir = path.join(workDir, 'out_plain');
  const encOutDir = path.join(workDir, 'out_enc');
  const gadoFolderDir = path.join(workDir, 'gado_folder');
  fs.mkdirSync(plainOutDir, { recursive: true });
  fs.mkdirSync(encOutDir, { recursive: true });
  fs.mkdirSync(gadoFolderDir, { recursive: true });

  const pedPath = path.join(workDir, 'cohort.ped');
  fs.writeFileSync(
    pedPath,
    [
      'FAM1\tFAM1_PROBAND\tFAM1_DAD\tFAM1_MOM\t1\t2',
      'FAM1\tFAM1_DAD\t0\t0\t1\t1',
      'FAM1\tFAM1_MOM\t0\t0\t2\t1',
      'FAM_EMPTY\tFAM_EMPTY_PROBAND\t0\t0\t2\t2',
    ].join('\n') + '\n'
  );

  const regBedPath = path.join(workDir, 'greendb.bed');
  fs.writeFileSync(
    regBedPath,
    [
      '#chrom\tstart\tend\tregionID\tstd_type\tclosestGene_symbol\tcontrolled_genes',
      'chr1\t950\t1550\tREG_1\tenhancer\tClosestGeneA\tControlledGeneB',
      'chr2\t1950\t2550\tREG_2\tenhancer\tClosestGeneA\t.',
    ].join('\n') + '\n'
  );

  const hgncMapPath = path.join(workDir, 'hgnc_symbol_map.tsv');
  fs.writeFileSync(
    hgncMapPath,
    [
      'input_symbol\tofficial_symbol\thgnc_id\tensembl_gene_id\tlocus_group\tmatch_type\tambiguous\tcandidates',
      'ClosestGeneA\tGENE_CLOSEST_A\tHGNC:1001\tENSG00000100001\tprotein-coding gene\tprev_symbol\tfalse\t',
      'ControlledGeneB\tGENE_CONTROLLED_B\tHGNC:1002\tENSG00000100002\tprotein-coding gene\tapproved\tfalse\t',
      'GENE1\tGENE1\tHGNC:1003\tENSG00000100003\tprotein-coding gene\tapproved\tfalse\t',
      'CLINGENE\tCLINGENE\tHGNC:1004\tENSG00000100004\tprotein-coding gene\tapproved\tfalse\t',
    ].join('\n') + '\n'
  );

  const smallVcfPath = path.join(workDir, 'small.vcf');
  fs.writeFileSync(
    smallVcfPath,
    [
      '##fileformat=VCFv4.2',
      '##contig=<ID=chr1,length=248956422>',
      '##contig=<ID=chr2,length=242193529>',
      '##INFO=<ID=gnomad_af,Number=1,Type=Float,Description="gnomAD AF">',
      '##INFO=<ID=cadd_phred,Number=1,Type=Float,Description="CADD score">',
      '##INFO=<ID=greendb_id,Number=.,Type=String,Description="GREEN-DB regionID">',
      '##INFO=<ID=CLNSIG,Number=1,Type=String,Description="ClinVar">',
      '##INFO=<ID=ANN,Number=.,Type=String,Description="Functional annotations: \'Allele | Annotation | Annotation_Impact | Gene_Name | Gene_ID | Feature_Type | Feature_ID | Transcript_BioType | Rank | HGVS.c | HGVS.p | cDNA.pos / cDNA.length | CDS.pos / CDS.length | AA.pos / AA.length | Distance | ERRORS / WARNINGS / INFO\'">',
      '##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">',
      '##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">',
      '##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">',
      '##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">',
      '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tFAM1_PROBAND\tFAM1_DAD\tFAM1_MOM\tFAM_EMPTY_PROBAND',
      // 1) De novo coding variant in GENE1
      'chr1\t500\trs1\tA\tG\t99\tPASS\tgnomad_af=0.0001;cadd_phred=28.5;ANN=G|missense_variant|MODERATE|GENE1|ENSG00000100003|transcript|ENST0001|protein_coding|1/5|c.10A>G|p.Lys4Glu|10/500|10/500|4/160|0|\tGT:GQ:DP:AD\t0/1:45:40:20,20\t0/0:35:30:30,0\t0/0:35:30:30,0\t0/0:40:35:35,0',
      // 2) Regulatory variant linked to REG_1 (ControlledGeneB -> GENE_CONTROLLED_B) + comphet partner 1
      'chr1\t1200\trs2\tC\tT\t80\tPASS\tgnomad_af=0.001;cadd_phred=18.2;greendb_id=REG_1\tGT:GQ:DP:AD\t0/1:40:30:15,15\t0/1:35:30:15,15\t0/0:35:30:30,0\t0/0:35:30:30,0',
      // 2b) De novo regulatory_closest variant linked to REG_2 (ClosestGeneA -> GENE_CLOSEST_A)
      'chr2\t2100\trs2b\tA\tG\t85\tPASS\tgnomad_af=0.0004;cadd_phred=15.0;greendb_id=REG_2\tGT:GQ:DP:AD\t0/1:45:35:18,17\t0/0:35:30:30,0\t0/0:35:30:30,0\t0/0:35:30:30,0',
      // 3) ClinVar Pathogenic variant filtered OUT by gnomad_af >= 0.01 (rescued in clinvar.parquet!)
      'chr1\t3000\trs3\tG\tA\t90\tPASS\tgnomad_af=0.05;cadd_phred=32.0;CLNSIG=Pathogenic;ANN=A|stop_gained|HIGH|CLINGENE|ENSG00000100004|transcript|ENST0002|protein_coding|1/3|c.50G>A|p.Trp17*|50/300|50/300|17/100|0|\tGT:GQ:DP:AD\t0/1:50:40:20,20\t0/0:35:30:30,0\t0/0:35:30:30,0\t0/0:35:30:30,0',
      // 4) ROH homozygous run variants in FAM1_PROBAND on chr2 (recessive)
      'chr2\t100000\trs10\tA\tT\t95\tPASS\tgnomad_af=0.002;cadd_phred=22.0;ANN=T|missense_variant|MODERATE|ROHGENE|ENSG00000100009|transcript|ENST0009|protein_coding|1/2|.|.|.|.|.|0|\tGT:GQ:DP:AD\t1/1:55:35:0,35\t0/1:35:30:15,15\t0/1:35:30:15,15\t0/0:35:30:30,0',
      'chr2\t220000\trs11\tC\tG\t95\tPASS\tgnomad_af=0.002;cadd_phred=21.0;ANN=G|missense_variant|MODERATE|ROHGENE|ENSG00000100009|transcript|ENST0009|protein_coding|1/2|.|.|.|.|.|0|\tGT:GQ:DP:AD\t1/1:55:35:0,35\t0/1:35:30:15,15\t0/1:35:30:15,15\t0/0:35:30:30,0',
      'chr2\t360000\trs12\tG\tC\t95\tPASS\tgnomad_af=0.002;cadd_phred=20.0;ANN=C|missense_variant|MODERATE|ROHGENE|ENSG00000100009|transcript|ENST0009|protein_coding|1/2|.|.|.|.|.|0|\tGT:GQ:DP:AD\t1/1:55:35:0,35\t0/1:35:30:15,15\t0/1:35:30:15,15\t0/0:35:30:30,0',
    ].join('\n') + '\n'
  );

  const svVcfPath = path.join(workDir, 'sv.vcf');
  fs.writeFileSync(
    svVcfPath,
    [
      '##fileformat=VCFv4.2',
      '##contig=<ID=chr1,length=248956422>',
      '##INFO=<ID=SVTYPE,Number=1,Type=String,Description="SV type">',
      '##INFO=<ID=END,Number=1,Type=Integer,Description="End coordinate">',
      '##INFO=<ID=SVLEN,Number=1,Type=Integer,Description="SV length">',
      '##INFO=<ID=sv_af,Number=1,Type=Float,Description="SV AF">',
      '##INFO=<ID=ANN,Number=.,Type=String,Description="Functional annotations: \'Allele | Annotation | Annotation_Impact | Gene_Name | Gene_ID | Feature_Type | Feature_ID | Transcript_BioType | Rank | HGVS.c | HGVS.p | cDNA.pos / cDNA.length | CDS.pos / CDS.length | AA.pos / AA.length | Distance | ERRORS / WARNINGS / INFO\'">',
      '##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">',
      '##FORMAT=<ID=PR,Number=2,Type=Integer,Description="Spanning paired-read support">',
      '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tFAM1_PROBAND\tFAM1_DAD\tFAM1_MOM\tFAM_EMPTY_PROBAND',
      // Maternal SV in GENE_CONTROLLED_B forming Small+SV and Regulatory+Coding Comp-Het with rs2!
      'chr1\t50000\tsv1\tN\t<DEL>\t99\tPASS\tSVTYPE=DEL;END=52500;SVLEN=-2500;sv_af=0.0005;ANN=<DEL>|transcript_ablation|HIGH|GENE_CONTROLLED_B|ENSG00000100002|transcript|ENST0005|protein_coding|1/1|.|.|.|.|.|0|\tGT:PR\t0/1:15,15\t0/0:30,0\t0/1:15,15\t0/0:30,0',
    ].join('\n') + '\n'
  );

  const configPath = path.join(workDir, 'config.toml');
  fs.writeFileSync(
    configPath,
    [
      'dataset_name = "M4_Test_Cohort"',
      `output_dir = "${plainOutDir}"`,
      `ped_file = "${pedPath}"`,
      `small_variants_vcf = "${smallVcfPath}"`,
      `sv_vcf = "${svVcfPath}"`,
      'small_info_fields = ["gnomad_af", "cadd_phred"]',
      'sv_info_fields = ["sv_af"]',
      'clinvar_field = "CLNSIG"',
      'small_filters = ["gnomad_af < 0.01"]',
      'sv_filters = ["sv_af < 0.01"]',
      `regulatory_bed = "${regBedPath}"`,
      `gene_symbol_table = "${hgncMapPath}"`,
      'small_regulatory_field = "greendb_id"',
    ].join('\n') + '\n'
  );

  const password = 'TestPassword123!';
  const hasCliBinary = fs.existsSync(COHORT_BIN);

  if (hasCliBinary) {
    // Run real rarefind-cli for plain outputs
    execFileSync(COHORT_BIN, ['--config', configPath, '--threads', '2'], { stdio: 'pipe' });

    // Run real rarefind-cli for encrypted outputs
    execFileSync(
      COHORT_BIN,
      ['--config', configPath, '--out-dir', encOutDir, '--threads', '2', '--password', password],
      { stdio: 'pipe' }
    );
  } else {
    // Standalone / GitHub Actions fallback: copy committed real rarefind-cli Parquet + CVARENC1 fixtures
    const prePlain = path.join(PREBUILT_FIXTURES_DIR, 'out_plain');
    const preEnc = path.join(PREBUILT_FIXTURES_DIR, 'out_enc');
    if (!fs.existsSync(prePlain) || !fs.existsSync(preEnc)) {
      throw new Error(
        `Neither rarefind-cli binary (${COHORT_BIN}) nor prebuilt fixtures (${PREBUILT_FIXTURES_DIR}) were found.`
      );
    }
    fs.cpSync(prePlain, plainOutDir, { recursive: true });
    fs.cpSync(preEnc, encOutDir, { recursive: true });
  }

  // Create GADO folder mode fixtures (Rank before Zscore as real GADO.jar emits, plus samples.txt sidecar)
  fs.writeFileSync(path.join(gadoFolderDir, 'samples.txt'), 'FAM1\nFAM_EMPTY\n');
  fs.writeFileSync(
    path.join(gadoFolderDir, 'FAM1.txt'),
    [
      'Ensg\tHgnc\tRank\tZscore\tHP:0001250',
      'ENSG00000100003\tGENE1\t1\t5.42\t5.42',
      'ENSG00000100002\tGENE_CONTROLLED_B\t2\t3.15\t3.15',
      'ENSG00000100001\t\t3\t1.80\t1.80',
    ].join('\n') + '\n'
  );

  // Create GADO single-table mode with non-default Family ID column "PedigreeCode"
  const gadoSingleTablePath = path.join(workDir, 'gado_combined.tsv');
  fs.writeFileSync(
    gadoSingleTablePath,
    [
      'PedigreeCode\tEnsg\tHgnc\tRank\tZscore',
      'FAM1\tENSG00000100003\tGENE1\t1\t6.10',
      'FAM1\tENSG00000100002\tGENE_CONTROLLED_B\t2\t4.25',
    ].join('\n') + '\n'
  );

  return {
    workDir,
    plainOutDir,
    encOutDir,
    password,
    gadoFolderDir,
    gadoSingleTablePath,
    hgncMapPath,
  };
}
