import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { CombinationExplorer } from '../../src/components/CombinationExplorer';
import { GeneGadoView } from '../../src/components/GeneGadoView';
import { ClinvarView } from '../../src/components/ClinvarView';
import { RohView } from '../../src/components/RohView';
import { SimpleScatterChart } from '../../src/components/SvgChart';
import * as exportLib from '../../src/lib/export';
import { createDefaultFilterState } from '../../src/lib/filters';
import {
  buildIntervalIndex,
  DEFAULT_ROH_PARAMS,
  variantOverlapsIndexedIntervals,
  variantOverlapsIntervals,
} from '../../src/lib/roh';
import { BedInterval, RohRegion, VariantRow } from '../../src/types/variant';
import { makeTestRow } from './rowFactory';

function buildLargeCompHetDataset(geneCount: number): VariantRow[] {
  const rows: VariantRow[] = [];
  for (let i = 0; i < geneCount; i++) {
    const gene = `GENE_${String(i).padStart(4, '0')}`;
    const v1Id = `chr1:${1000 + i * 10}:A:G`;
    const v2Id = `chr1:${1005 + i * 10}:C:T`;
    rows.push(
      makeTestRow({
        rowKey: `cand::FAM1::${v1Id}::${gene}::0`,
        family_id: 'FAM1',
        variant_id: v1Id,
        pos: 1000 + i * 10,
        gene_symbol: gene,
        link_source: 'coding',
        impact: i % 2 === 0 ? 'HIGH' : 'MODERATE',
        modelsList: ['compound_het'],
        is_dominant: false,
        is_compound_het: true,
        comp_het_partner_ids: v2Id,
        compHetPartnersList: [v2Id],
      }),
      makeTestRow({
        rowKey: `cand::FAM1::${v2Id}::${gene}::1`,
        family_id: 'FAM1',
        variant_id: v2Id,
        pos: 1005 + i * 10,
        gene_symbol: gene,
        link_source: 'regulatory_closest',
        is_closest_gene: true,
        impact: 'MODIFIER',
        modelsList: ['compound_het'],
        is_dominant: false,
        is_compound_het: true,
        comp_het_partner_ids: v1Id,
        compHetPartnersList: [v1Id],
      })
    );
  }
  return rows;
}

describe('UI Scalability & Pagination', () => {
  it('paginates CombinationExplorer comp-het pairs and gene combinations and resets page on filter change', () => {
    const rows = buildLargeCompHetDataset(60); // 120 rows -> 60 comp-het pairs, 60 gene combos

    render(
      <CombinationExplorer
        allCandidateRows={rows}
        filteredCandidateRows={rows}
        activeFamilyId="FAM1"
      />
    );

    const pairsTable = screen.getByTestId('comphet-pairs-table');
    expect(within(pairsTable).getAllByRole('row')).toHaveLength(26); // 1 header + 25 rows
    expect(screen.getByTestId('comphet-pagination')).toHaveTextContent('Page 1 of 3 (60 total pairs)');
    expect(screen.getByTestId('comphet-prev-btn')).toBeDisabled();

    // Advance to page 2
    fireEvent.click(screen.getByTestId('comphet-next-btn'));
    expect(screen.getByTestId('comphet-pagination')).toHaveTextContent('Page 2 of 3');
    expect(within(pairsTable).getByText('GENE_0025')).toBeInTheDocument();

    // Change page size -> resets to page 1 and shows 50 rows
    fireEvent.change(screen.getByTestId('comphet-page-size'), { target: { value: '50' } });
    expect(screen.getByTestId('comphet-pagination')).toHaveTextContent('Page 1 of 2 (60 total pairs)');
    expect(within(pairsTable).getAllByRole('row')).toHaveLength(51);

    // Go to page 2, then apply impact filter -> resets to page 1
    fireEvent.click(screen.getByTestId('comphet-next-btn'));
    expect(screen.getByTestId('comphet-pagination')).toHaveTextContent('Page 2 of 2');
    const impactSelect = screen.getByLabelText(/At least 1 partner impact/i);
    fireEvent.change(impactSelect, { target: { value: 'HIGH' } });
    expect(screen.getByTestId('comphet-pagination')).toHaveTextContent('Page 1 of 1 (30 total pairs)');

    // Gene combinations pagination
    const combosTable = screen.getByTestId('gene-combinations-table');
    expect(within(combosTable).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByTestId('combos-pagination')).toHaveTextContent('Page 1 of 3 (60 total genes)');
    fireEvent.click(screen.getByTestId('combos-next-btn'));
    expect(screen.getByTestId('combos-pagination')).toHaveTextContent('Page 2 of 3');

    // Changing min distinct variants resets combos page to 1
    const minVarsInput = screen.getByLabelText(/Min distinct variants in gene/i);
    fireEvent.change(minVarsInput, { target: { value: '3' } });
    expect(screen.queryByTestId('gene-combinations-table')).not.toBeInTheDocument();

    // Verify CSV export still exports all pairs across all pages
    fireEvent.change(impactSelect, { target: { value: 'any' } });
    const spy = vi.spyOn(exportLib, 'triggerTextDownload').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(spy).toHaveBeenCalledTimes(1);
    const csvPayload = spy.mock.calls[0][0];
    const csvLines = csvPayload.trim().split('\n');
    expect(csvLines).toHaveLength(61); // 1 header + all 60 pairs
    expect(csvPayload).toContain('GENE_0000');
    expect(csvPayload).toContain('GENE_0059');
    spy.mockRestore();
  });

  it('paginates GeneGadoView summary and detail tables, ClinvarView, and RohView tables', () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      makeTestRow({
        rowKey: `r_${i}`,
        variant_id: `chr1:${100 + i}:A:G`,
        gene_symbol: `GENE_${String(i).padStart(2, '0')}`,
        clinvar_sig: 'Pathogenic',
        passed_configured_filters: false,
      })
    );

    const { unmount } = render(
      <GeneGadoView
        knownFamilyIds={['FAM1']}
        activeFamilyId="FAM1"
        filteredRows={rows}
        allRows={rows}
        gadoData={null}
        onSetGadoData={() => {}}
        customGenes={new Set()}
        onChangeCustomGenes={() => {}}
        filter={createDefaultFilterState()}
        onChangeFilter={() => {}}
        selectedGene={null}
        onSelectGene={() => {}}
      />
    );
    expect(within(screen.getByTestId('genes-summary-table')).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByTestId('genes-pagination')).toHaveTextContent('Page 1 of 2 (30 total genes)');
    unmount();

    const detailRows = Array.from({ length: 30 }, (_, i) =>
      makeTestRow({
        rowKey: `detail_${i}`,
        variant_id: `chr2:${1000 + i}:C:T`,
        gene_symbol: 'BIG_GENE',
      })
    );
    const { unmount: unmountDetail } = render(
      <GeneGadoView
        knownFamilyIds={['FAM1']}
        activeFamilyId="FAM1"
        filteredRows={detailRows}
        allRows={detailRows}
        gadoData={null}
        onSetGadoData={() => {}}
        customGenes={new Set()}
        onChangeCustomGenes={() => {}}
        filter={createDefaultFilterState()}
        onChangeFilter={() => {}}
        selectedGene="BIG_GENE"
        onSelectGene={() => {}}
      />
    );
    const detailPanel = screen.getByTestId('gene-detail-panel');
    expect(within(detailPanel).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByTestId('gene-detail-pagination')).toHaveTextContent('Page 1 of 2 (30 total rows)');
    unmountDetail();

    const { unmount: unmountClinvar } = render(
      <ClinvarView clinvarRows={rows} activeFamilyId="FAM1" />
    );
    expect(within(screen.getByTestId('clinvar-table')).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByTestId('clinvar-pagination')).toHaveTextContent('Page 1 of 2 (30 total variants)');
    unmountClinvar();

    const rohRegions: RohRegion[] = Array.from({ length: 30 }, (_, i) => ({
      id: `ROH_${i + 1}`,
      familyId: 'FAM1',
      sampleId: 'PROBAND',
      chrom: 'chr1',
      start: i * 1_000_000,
      end: i * 1_000_000 + 600_000,
      lengthBp: 600_000,
      variantCount: 5,
      homCount: 5,
      homRatio: 1,
      genes: [`GENE_${i}`],
      source: 'computed',
    }));

    render(
      <RohView
        rohParams={DEFAULT_ROH_PARAMS}
        onChangeRohParams={() => {}}
        computedRohRegions={rohRegions}
        uploadedRohBed={[]}
        affectedSharedBed={[]}
        onUploadRohBed={() => {}}
        customBedIntervals={[]}
        onUploadCustomBed={() => {}}
        filter={createDefaultFilterState()}
        onChangeFilter={() => {}}
        pedigree={[]}
      />
    );
    expect(within(screen.getByTestId('roh-regions-table')).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByTestId('roh-pagination')).toHaveTextContent('Page 1 of 2 (30 total regions)');
  });

  it('computes SimpleScatterChart bounds without stack overflow on 150,000 points', () => {
    const points = Array.from({ length: 150_000 }, (_, i) => ({
      x: i === 149_999 ? 987 : (i % 100) + 1,
      y: i === 149_998 ? 654 : (i % 50) + 2,
      label: `pt_${i}`,
      passed: i % 2 === 0,
    }));

    const { container } = render(
      <SimpleScatterChart title="Huge Scatter" points={points} xLabel="DP" yLabel="GQ" />
    );
    expect(screen.getByRole('img', { name: 'Huge Scatter' })).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(1500);
    expect(container.textContent).toContain('987');
    expect(container.textContent).toContain('654');
  });

  it('renders zoomed SimpleScatterChart points beyond index 1,500 on 100,000 points', () => {
    const points = Array.from({ length: 100_000 }, (_, i) => ({
      x: i >= 90_000 && i < 90_005 ? 500 + (i - 90_000) : (i % 100) + 1,
      y: i >= 90_000 && i < 90_005 ? 800 + (i - 90_000) : (i % 50) + 1,
      label: `zoom_${i}`,
      passed: true,
    }));

    const { container } = render(
      <SimpleScatterChart
        title="Zoomed Scatter"
        points={points}
        xLabel="DP"
        yLabel="GQ"
        xMin={499}
        xMax={510}
        yMin={799}
        yMax={810}
      />
    );
    const circles = container.querySelectorAll('circle');
    expect(circles).toHaveLength(5);
    expect(circles[0].textContent).toContain('zoom_90000');
  });

  it('matches linear variantOverlapsIntervals with pre-indexed binary search', () => {
    const intervals: BedInterval[] = [
      { chrom: 'chr1', start: 100, end: 500 },
      { chrom: '1', start: 200, end: 300 }, // overlapping & alt chrom format
      { chrom: 'chr1', start: 500, end: 700 }, // touching
      { chrom: 'chr1', start: 1000, end: 1200 },
      { chrom: 'chrX', start: 50, end: 150 },
      { chrom: 'MT', start: 10, end: 20 },
    ];
    const index = buildIntervalIndex(intervals);

    const probes = [
      makeTestRow({ chrom: '1', pos: 99, end: 99 }),
      makeTestRow({ chrom: 'chr1', pos: 100, end: 100 }),
      makeTestRow({ chrom: 'chr1', pos: 350, end: 350 }),
      makeTestRow({ chrom: '1', pos: 650, end: 650 }),
      makeTestRow({ chrom: 'chr1', pos: 701, end: 999 }),
      makeTestRow({ chrom: 'chr1', pos: 950, end: 1050 }),
      makeTestRow({ chrom: 'chr1', pos: 1201, end: 1300 }),
      makeTestRow({ chrom: 'X', pos: 100, end: 100 }),
      makeTestRow({ chrom: 'chrM', pos: 15, end: 15 }),
      makeTestRow({ chrom: 'chr2', pos: 100, end: 200 }),
    ];

    for (const row of probes) {
      expect(variantOverlapsIndexedIntervals(row, index)).toBe(
        variantOverlapsIntervals(row, intervals)
      );
    }
  });
});
