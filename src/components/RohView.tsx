import React, { useEffect, useMemo, useState } from 'react';
import { BedInterval, FilterState, PedSample, RohParams, RohRegion } from '../types/variant';
import { parseBedText, summarizeRohRegions } from '../lib/roh';
import { BarDatum, SimpleBarChart } from './SvgChart';

interface RohViewProps {
  rohParams: RohParams;
  onChangeRohParams: (next: RohParams) => void;
  computedRohRegions: RohRegion[];
  uploadedRohBed: BedInterval[];
  affectedSharedBed: BedInterval[];
  onUploadRohBed: (intervals: BedInterval[], warnings: string[]) => void;
  customBedIntervals: BedInterval[];
  onUploadCustomBed: (intervals: BedInterval[], warnings: string[]) => void;
  filter: FilterState;
  onChangeFilter: (next: FilterState) => void;
  pedigree: PedSample[];
}

export const RohView: React.FC<RohViewProps> = ({
  rohParams,
  onChangeRohParams,
  computedRohRegions,
  uploadedRohBed,
  affectedSharedBed,
  onUploadRohBed,
  customBedIntervals,
  onUploadCustomBed,
  filter,
  onChangeFilter,
  pedigree,
}) => {
  const [bedWarnings, setBedWarnings] = useState<string[]>([]);
  const [rohPage, setRohPage] = useState(0);
  const [rohPageSize, setRohPageSize] = useState(25);

  useEffect(() => {
    setRohPage(0);
  }, [computedRohRegions]);

  const totalRohPages = Math.max(1, Math.ceil(computedRohRegions.length / rohPageSize));
  const safeRohPage = Math.min(rohPage, totalRohPages - 1);
  const pagedRohRegions = useMemo(
    () =>
      computedRohRegions.slice(safeRohPage * rohPageSize, (safeRohPage + 1) * rohPageSize),
    [computedRohRegions, safeRohPage, rohPageSize]
  );

  const bedSamples = useMemo(() => {
    const s = new Set<string>();
    for (const iv of uploadedRohBed) {
      if (iv.sample) s.add(iv.sample);
    }
    return [...s];
  }, [uploadedRohBed]);

  const handleRohBedUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const { intervals, warnings } = parseBedText(text);
    setBedWarnings(warnings);
    onUploadRohBed(intervals, warnings);
    e.target.value = '';
  };

  const handleCustomBedUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const { intervals, warnings } = parseBedText(text);
    setBedWarnings(warnings);
    onUploadCustomBed(intervals, warnings);
    e.target.value = '';
  };

  const summary = useMemo(() => summarizeRohRegions(computedRohRegions), [computedRohRegions]);
  const sizeChart: BarDatum[] = [
    { label: 'Small (<500kb)', value: summary.sizeBins.small, color: '#0ea5e9' },
    { label: 'Medium (500kb-2Mb)', value: summary.sizeBins.medium, color: '#6366f1' },
    { label: 'Large (>=2Mb)', value: summary.sizeBins.large, color: '#be185d' },
  ];

  return (
    <div className="tab-view" role="region" aria-label="ROH and Genomic Regions">
      <div className="two-col-panel">
        <div className="panel-card">
          <h2>Client-Side Proband ROH / Homozygosity Detector</h2>
          <p className="muted-text">
            Detects runs of consecutive homozygous proband calls across chromosomal coordinates.
          </p>
          <div className="form-grid">
            <label>
              <span>Min Homozygous Variants</span>
              <input
                type="number"
                min={2}
                value={rohParams.minVariants}
                onChange={(e) =>
                  onChangeRohParams({
                    ...rohParams,
                    minVariants: Math.max(2, Number(e.target.value) || 2),
                  })
                }
              />
            </label>
            <label>
              <span>Min ROH Span (kb)</span>
              <input
                type="number"
                min={0}
                value={Math.round(rohParams.minSpanBp / 1000)}
                onChange={(e) =>
                  onChangeRohParams({
                    ...rohParams,
                    minSpanBp: Math.max(0, Number(e.target.value) || 0) * 1000,
                  })
                }
              />
            </label>
            <label>
              <span>Max Inter-Variant Gap (kb)</span>
              <input
                type="number"
                min={1}
                value={Math.round(rohParams.maxGapBp / 1000)}
                onChange={(e) =>
                  onChangeRohParams({
                    ...rohParams,
                    maxGapBp: Math.max(1, Number(e.target.value) || 1) * 1000,
                  })
                }
              />
            </label>
            <label>
              <span>Min Homozygous Ratio</span>
              <input
                type="number"
                step="0.05"
                min={0.5}
                max={1}
                value={rohParams.minHomRatio}
                onChange={(e) =>
                  onChangeRohParams({
                    ...rohParams,
                    minHomRatio: Math.min(1, Math.max(0.5, Number(e.target.value) || 0.85)),
                  })
                }
              />
            </label>
          </div>
          <div className="inline-controls mt-sm">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={rohParams.includeHemizygousX}
                onChange={(e) =>
                  onChangeRohParams({ ...rohParams, includeHemizygousX: e.target.checked })
                }
              />
              Include male chrX hemizygous calls
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={filter.rohOnly}
                onChange={(e) => onChangeFilter({ ...filter, rohOnly: e.target.checked })}
              />
              Filter Variant Explorer to ROH Only
            </label>
          </div>
        </div>

        <div className="panel-card">
          <h2>Optional ROH BED &amp; Custom Target BED</h2>
          <p className="muted-text">
            Upload external ROH BED (<code>chrom start end [sample]</code>) for <code>AFFECTED_SHARED</code> intersection, or a custom region BED.
          </p>
          <div className="btn-row-tight">
            <label className="btn-secondary file-btn">
              Upload ROH BED ({uploadedRohBed.length} intervals)
              <input
                type="file"
                accept=".bed,.txt,.tsv"
                onChange={(e) => void handleRohBedUpload(e)}
              />
            </label>
            {uploadedRohBed.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => onUploadRohBed([], [])}
              >
                Clear ROH BED
              </button>
            )}
          </div>

          {uploadedRohBed.length > 0 && (
            <div className="inline-controls mt-sm">
              <label className="inline-field">
                <span>ROH Sample / Mode:</span>
                <select
                  value={filter.rohSample}
                  onChange={(e) => onChangeFilter({ ...filter, rohSample: e.target.value })}
                >
                  <option value="AUTO">All BED Intervals</option>
                  {affectedSharedBed.length > 0 && (
                    <option value="AFFECTED_SHARED">
                      AFFECTED_SHARED ({affectedSharedBed.length} shared intervals)
                    </option>
                  )}
                  {bedSamples.map((s) => (
                    <option key={s} value={s}>
                      {s} {pedigree.find((p) => p.iid === s)?.phenotype === 2 ? '(Affected)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="inline-controls mt-sm">
            <label className="inline-field">
              <span>Min ROH Length Filter: {filter.minRohKb} kb</span>
              <input
                type="range"
                min={0}
                max={2000}
                step={10}
                value={filter.minRohKb}
                onChange={(e) =>
                  onChangeFilter({ ...filter, minRohKb: Number(e.target.value) })
                }
              />
            </label>
          </div>

          <hr className="divider" />
          <div className="btn-row-tight">
            <label className="btn-secondary file-btn">
              Upload Custom Target BED ({customBedIntervals.length} intervals)
              <input
                type="file"
                accept=".bed,.txt,.tsv"
                onChange={(e) => void handleCustomBedUpload(e)}
              />
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={filter.customBedOnly}
                onChange={(e) => onChangeFilter({ ...filter, customBedOnly: e.target.checked })}
              />
              Filter to Custom BED Only
            </label>
          </div>
          {bedWarnings.length > 0 && (
            <p className="status-banner warn">{bedWarnings.slice(0, 3).join(' | ')}</p>
          )}
        </div>
      </div>

      <div className="charts-grid">
        <SimpleBarChart
          title="Computed ROH Size Distribution"
          data={sizeChart}
          exportFileName="roh_size_bins.svg"
        />
      </div>

      <div className="panel-card">
        <h3>Detected ROH Regions ({computedRohRegions.length})</h3>
        {computedRohRegions.length === 0 ? (
          <p className="empty-box">
            No homozygous runs met current thresholds ({rohParams.minVariants}+ hom variants,{' '}
            {Math.round(rohParams.minSpanBp / 1000)}+ kb span).
          </p>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table compact" data-testid="roh-regions-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Family</th>
                    <th>Sample</th>
                    <th>Region</th>
                    <th>Length (kb)</th>
                    <th>Hom Variants</th>
                    <th>Hom Ratio</th>
                    <th>Genes</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRohRegions.map((r) => (
                    <tr key={r.id}>
                      <td>{r.id}</td>
                      <td>{r.familyId}</td>
                      <td>{r.sampleId}</td>
                      <td className="mono-small">
                        {r.chrom}:{r.start.toLocaleString()}-{r.end.toLocaleString()}
                      </td>
                      <td>{(r.lengthBp / 1000).toFixed(1)}</td>
                      <td>{r.variantCount}</td>
                      <td>{(r.homRatio * 100).toFixed(0)}%</td>
                      <td>{r.genes.join(', ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar" data-testid="roh-pagination">
              <div>
                Page {safeRohPage + 1} of {totalRohPages} ({computedRohRegions.length} total regions)
              </div>
              <div className="btn-row-tight">
                <select
                  aria-label="ROH regions per page"
                  value={rohPageSize}
                  onChange={(e) => {
                    setRohPageSize(Number(e.target.value));
                    setRohPage(0);
                  }}
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeRohPage === 0}
                  onClick={() => setRohPage(safeRohPage - 1)}
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn-xs"
                  disabled={safeRohPage >= totalRohPages - 1}
                  onClick={() => setRohPage(safeRohPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
