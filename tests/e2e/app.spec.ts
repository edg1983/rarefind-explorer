import { test, expect } from '@playwright/test';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GeneratedFixtures, generateCohortFixtures } from '../unit/fixturesHelper';

const RELEASE_BIN = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../../release/rarefind-explorer-linux-amd64'
);

async function startLauncher(): Promise<{ proc: ChildProcess; url: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(RELEASE_BIN, ['--no-open', '--port', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Launcher startup timeout. stdout=${stdoutBuf} stderr=${stderrBuf}`));
    }, 15_000);

    proc.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString();
      const match = stdoutBuf.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ proc, url: match[1] });
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
    });

    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Launcher exited early with code ${code}: ${stderrBuf}`));
    });
  });
}

test.describe('RAREFIND Explorer E2E against release/rarefind-explorer-linux-amd64', () => {
  let fixtures: GeneratedFixtures;
  let launcherProc: ChildProcess;
  let baseUrl: string;

  test.beforeAll(async () => {
    fixtures = generateCohortFixtures();
    const started = await startLauncher();
    launcherProc = started.proc;
    baseUrl = started.url;
  });

  test.afterAll(async () => {
    if (launcherProc && !launcherProc.killed) {
      launcherProc.kill('SIGTERM');
    }
    if (fixtures?.workDir) {
      fs.rmSync(fixtures.workDir, { recursive: true, force: true });
    }
  });

  test('loads unencrypted + 0-row Parquet, filters, ClinVar bypass, CompHet, GADO folder & single-table, exports, and decrypts CVARENC1', async ({
    page,
  }) => {
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // Confirm Secure Context on 127.0.0.1 for WebCrypto
    const secureInfo = await page.evaluate(() => ({
      isSecure: window.isSecureContext,
      hasSubtle: typeof window.crypto?.subtle?.decrypt === 'function',
    }));
    expect(secureInfo.isSecure).toBe(true);
    expect(secureInfo.hasSubtle).toBe(true);

    // 1. Load unencrypted FAM1.candidates.parquet, FAM1.clinvar.parquet, and 0-row FAM_EMPTY.candidates.parquet
    await page.getByTestId('parquet-file-input').setInputFiles([
      path.join(fixtures.plainOutDir, 'FAM1.candidates.parquet'),
      path.join(fixtures.plainOutDir, 'FAM1.clinvar.parquet'),
      path.join(fixtures.plainOutDir, 'FAM_EMPTY.candidates.parquet'),
    ]);

    await expect(page.getByTestId('session-counts')).toContainText('2 fam');
    await expect(page.getByTestId('kpi-distinct-variants')).toHaveText('7');

    // 2. Variant Explorer filtering (inheritance, SV, closest vs controlled, info_*, ROH)
    await page.getByTestId('tab-variants').click();
    await expect(page.getByTestId('variants-table')).toBeVisible();

    // Filter de novo -> GENE1
    await page.getByTestId('inh-denovo').check();
    await expect(page.getByTestId('variants-table')).toContainText('GENE1');
    await expect(page.getByTestId('variants-table')).not.toContainText('ROHGENE');
    await page.getByTestId('inh-denovo').uncheck();

    // Filter closest vs controlled regulatory provenance
    await page.getByTestId('provenance-mode-select').selectOption('regulatory_closest');
    await expect(page.getByTestId('variants-table')).toContainText('GENE_CLOSEST_A');
    await expect(page.getByTestId('variants-table')).not.toContainText('GENE_CONTROLLED_B');

    await page.getByTestId('provenance-mode-select').selectOption('regulatory_controlled');
    await expect(page.getByTestId('variants-table')).toContainText('GENE_CONTROLLED_B');
    await expect(page.getByTestId('variants-table')).not.toContainText('GENE_CLOSEST_A');
    await page.getByTestId('provenance-mode-select').selectOption('all');

    // Filter SV only
    await page.getByTestId('source-type-small').uncheck();
    await expect(page.getByTestId('variants-table')).toContainText('DEL');
    await page.getByTestId('source-type-small').check();

    // Filter ROH only -> ROHGENE
    await page.getByTestId('filter-roh-only').check();
    await expect(page.getByTestId('variants-table')).toContainText('ROHGENE');
    await expect(page.getByTestId('variants-table')).not.toContainText('GENE1');
    await page.getByTestId('filter-roh-only').uncheck();

    // Dynamic info_gnomad_af filter
    await page.locator('summary:has-text("Dynamic INFO Columns")').click();
    await page.getByTestId('info-max-info_gnomad_af').fill('0.0005');
    await expect(page.getByTestId('variants-table')).toContainText('GENE1');
    await page.getByTestId('info-max-info_gnomad_af').fill('');

    // Export CSV download
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-variants-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('rarefind_explorer_variants.csv');
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const csvContent = fs.readFileSync(dlPath!, 'utf8');
    expect(csvContent).toContain('GENE1');

    // 3. Combinations & Comp-Het Explorer
    await page.getByTestId('tab-combinations').click();
    await expect(page.getByTestId('comphet-pairs-table')).toContainText('GENE_CONTROLLED_B');
    await expect(page.getByTestId('comphet-pairs-table')).toContainText('Small + SV');

    // 4. Filter Explorer funnel
    await page.getByTestId('tab-funnel').click();
    await expect(page.getByTestId('filter-funnel-table')).toContainText('Unfiltered');

    // 5. Pedigree in Overview (hidden for ALL families, shown with connecting lines for single family; Pedigree tab removed)
    await expect(page.getByTestId('tab-pedigree')).toHaveCount(0);
    await page.getByTestId('tab-overview').click();
    await expect(page.getByTestId('overview-pedigree-panel')).toHaveCount(0);
    await page.getByTestId('active-family-select').selectOption('FAM1');
    await expect(page.getByTestId('overview-pedigree-panel')).toBeVisible();
    await expect(page.getByTestId('pedigree-mating-line')).toHaveCount(1);
    await expect(page.getByTestId('pedigree-child-line')).toHaveCount(1);
    await expect(page.getByTestId('pedigree-table')).toContainText('FAM1_PROBAND');
    await page.getByTestId('active-family-select').selectOption('ALL');

    // 6. ClinVar P/LP Bypass badge & ACMG SF v3.3 panel
    await page.getByTestId('tab-clinvar').click();
    await expect(page.getByTestId('acmg-section')).toBeVisible();
    await expect(page.getByTestId('acmg-source-label')).toContainText('ACMG SF v3.3');
    await expect(page.getByTestId('clinvar-table')).toContainText('CLINGENE');
    await expect(page.getByTestId('clinvar-badge-rescued')).toContainText('Rescued');

    // 6b. Searchable Docs tab
    await page.getByTestId('tab-docs').click();
    await expect(page.getByTestId('docs-view')).toBeVisible();
    await page.getByTestId('docs-search-input').fill('PanelApp');
    await expect(page.getByTestId('doc-card-genes-gado-panelapp')).toBeVisible();

    // 7. GADO Folder/Multi-file mode (ignores samples.txt, handles Rank before Zscore)
    await page.getByTestId('tab-genes').click();
    await page.getByTestId('gado-multi-input').setInputFiles([
      path.join(fixtures.gadoFolderDir, 'FAM1.txt'),
      path.join(fixtures.gadoFolderDir, 'samples.txt'),
    ]);
    await expect(page.getByTestId('genes-summary-table')).toContainText('5.42');

    // 8. GADO Single-table configurable FID column mode
    await page.getByTestId('gado-single-input').setInputFiles(fixtures.gadoSingleTablePath);
    await page.getByTestId('gado-fid-col-select').selectOption('PedigreeCode');
    await page.getByTestId('gado-apply-mapping-btn').click();
    await expect(page.getByTestId('genes-summary-table')).toContainText('6.10');

    // 9. Clear session & load encrypted .parquet.enc with wrong password then valid password
    await page.getByRole('button', { name: 'Clear Session' }).click();
    await page.getByTestId('parquet-file-input').setInputFiles([
      path.join(fixtures.encOutDir, 'FAM1.candidates.parquet.enc'),
      path.join(fixtures.encOutDir, 'FAM1.clinvar.parquet.enc'),
    ]);

    await page.getByTestId('decrypt-password-input').fill('WrongPassword');
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('decrypt-error')).toContainText('Decryption failed');

    await page.getByTestId('decrypt-password-input').fill(fixtures.password);
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('session-counts')).toContainText('1 fam');
    await expect(page.getByTestId('session-counts')).toContainText('1 ClinVar');
  });
});
