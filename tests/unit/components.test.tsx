import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FilterSidebar } from '../../src/components/FilterSidebar';
import { SummaryDashboard } from '../../src/components/SummaryDashboard';
import { VariantTable } from '../../src/components/VariantTable';
import { createDefaultFilterState, evaluateCarrierSegregation } from '../../src/lib/filters';
import { FilterState } from '../../src/types/variant';
import { makeTestRow, TRIO_PEDIGREE } from './rowFactory';

describe('Tier 5 UI Component Edge Cases (T-G10)', () => {
  it('FilterSidebar deep-merges partial segregation JSON imports without crashing evaluateCarrierSegregation', async () => {
    const onChange = vi.fn();
    render(
      <FilterSidebar
        filter={createDefaultFilterState()}
        onChange={onChange}
        familyIds={['FAM1']}
        svTypes={[]}
        infoColumns={[]}
        pedigree={TRIO_PEDIGREE}
        customGeneCount={0}
        hasGado={false}
        onRestoreLastFilters={() => {}}
      />
    );

    const input = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    const partialJson = JSON.stringify({ segregation: { applyMode: 'segregation_only' } });
    const file = new File([partialJson], 'partial.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => partialJson });

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const merged = onChange.mock.calls[0][0] as FilterState;
    expect(merged.segregation.applyMode).toBe('segregation_only');
    expect(merged.segregation.homAffected).toBeDefined();
    expect(merged.segregation.dnmAffected).toBeDefined();
    expect(() =>
      evaluateCarrierSegregation(makeTestRow(), merged.segregation, TRIO_PEDIGREE)
    ).not.toThrow();
  });

  it('SummaryDashboard scopes ClinVar P/LP and candidate denominator KPIs by activeFamilyId', () => {
    const fam1Cand = makeTestRow({ family_id: 'FAM1', variant_id: 'chr1:1:A:G' });
    const fam2Cand = makeTestRow({ family_id: 'FAM2', variant_id: 'chr1:2:A:G' });
    const fam1Clin = makeTestRow({ family_id: 'FAM1', variant_id: 'chr1:10:C:T', clinvar_sig: 'Pathogenic' });
    const fam2ClinA = makeTestRow({ family_id: 'FAM2', variant_id: 'chr1:20:C:T', clinvar_sig: 'Pathogenic' });
    const fam2ClinB = makeTestRow({ family_id: 'FAM2', variant_id: 'chr1:30:C:T', clinvar_sig: 'Likely_pathogenic' });

    render(
      <SummaryDashboard
        loadedFiles={[]}
        activeFamilyId="FAM1"
        candidateRows={[fam1Cand, fam2Cand]}
        filteredCandidateRows={[fam1Cand]}
        clinvarRows={[fam1Clin, fam2ClinA, fam2ClinB]}
        pedigree={TRIO_PEDIGREE}
        rohRegions={[]}
        gadoData={null}
      />
    );

    expect(screen.getByText('1 / 1 gene-link rows')).toBeInTheDocument();
    const clinvarCard = screen.getByText('ClinVar P/LP').closest('.kpi-card');
    expect(clinvarCard).toHaveTextContent('1');
  });

  it('VariantTable resets pagination to page 1 when rows change after filtering and restoring', () => {
    const rows60 = Array.from({ length: 60 }, (_, i) =>
      makeTestRow({
        rowKey: `k_${i}`,
        variant_id: `chr1:${100 + i}:A:G`,
        pos: 100 + i,
      })
    );

    const { rerender } = render(
      <VariantTable
        rows={rows60}
        infoColumns={[]}
        gadoData={null}
        savedVariants={[]}
        onSaveVariant={() => {}}
      />
    );

    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();

    rerender(
      <VariantTable
        rows={rows60.slice(0, 5)}
        infoColumns={[]}
        gadoData={null}
        savedVariants={[]}
        onSaveVariant={() => {}}
      />
    );
    expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument();

    rerender(
      <VariantTable
        rows={rows60}
        infoColumns={[]}
        gadoData={null}
        savedVariants={[]}
        onSaveVariant={() => {}}
      />
    );
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
  });
});
