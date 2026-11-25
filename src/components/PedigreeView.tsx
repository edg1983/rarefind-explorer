import React, { useMemo } from 'react';
import { PedSample, VariantRow } from '../types/variant';
import { classifyZygosity } from '../lib/genotypes';

interface PedigreeViewProps {
  pedigree: PedSample[];
  samples: string[];
  filteredRows: VariantRow[];
}

export const PedigreeView: React.FC<PedigreeViewProps> = ({
  pedigree,
  samples,
  filteredRows,
}) => {
  const sampleCols = useMemo(() => {
    if (pedigree.length > 0) return pedigree.map((p) => p.iid);
    if (samples.length > 0) return samples;
    const set = new Set<string>();
    filteredRows.forEach((r) => Object.keys(r.genotypesBySample).forEach((s) => set.add(s)));
    return [...set];
  }, [pedigree, samples, filteredRows]);

  // Distinct variants for matrix
  const distinctVariants = useMemo(() => {
    const map = new Map<string, VariantRow>();
    for (const r of filteredRows) {
      const key = `${r.family_id}::${r.variant_id}::${r.alt_allele}`;
      if (!map.has(key)) map.set(key, r);
    }
    return [...map.values()].slice(0, 150);
  }, [filteredRows]);

  return (
    <div className="tab-view" role="region" aria-label="Pedigree and Sample Genotype Matrix">
      <div className="panel-card">
        <h2>Pedigree Structure</h2>
        {pedigree.length <= 1 ? (
          <p className="muted-text">
            <span className="badge badge-info">SINGLETON</span>{' '}
            {pedigree.length === 1
              ? `Single sample ${pedigree[0].iid} (FID=${pedigree[0].fid}, Sex=${pedigree[0].sex}, Phenotype=${pedigree[0].phenotype}).`
              : 'No pedigree rows available in loaded Parquet metadata.'}
          </p>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${Math.max(420, pedigree.length * 130)} 150`}
              className="pedigree-svg"
              role="img"
              aria-label="Pedigree diagram"
            >
              {pedigree.map((p, idx) => {
                const cx = 75 + idx * 120;
                const cy = p.pid === '0' && p.mid === '0' ? 42 : 108;
                const fill = p.phenotype === 2 ? '#1e293b' : '#ffffff';
                const textFill = p.phenotype === 2 ? '#0f172a' : '#0f172a';
                return (
                  <g key={`${p.fid}::${p.iid}`}>
                    {p.sex === 1 ? (
                      <rect
                        x={cx - 14}
                        y={cy - 14}
                        width={28}
                        height={28}
                        fill={fill}
                        stroke="#0f172a"
                        strokeWidth={2}
                      />
                    ) : p.sex === 2 ? (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={14}
                        fill={fill}
                        stroke="#0f172a"
                        strokeWidth={2}
                      />
                    ) : (
                      <polygon
                        points={`${cx},${cy - 16} ${cx + 16},${cy} ${cx},${cy + 16} ${cx - 16},${cy}`}
                        fill={fill}
                        stroke="#0f172a"
                        strokeWidth={2}
                      />
                    )}
                    <text x={cx} y={cy + 30} textAnchor="middle" fontSize="11" fill={textFill}>
                      {p.iid}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="table-scroll">
              <table className="data-table compact" data-testid="pedigree-table">
                <thead>
                  <tr>
                    <th>FID</th>
                    <th>IID</th>
                    <th>PID</th>
                    <th>MID</th>
                    <th>Sex</th>
                    <th>Phenotype</th>
                  </tr>
                </thead>
                <tbody>
                  {pedigree.map((p) => (
                    <tr key={`${p.fid}::${p.iid}`}>
                      <td>{p.fid}</td>
                      <td><strong>{p.iid}</strong></td>
                      <td>{p.pid}</td>
                      <td>{p.mid}</td>
                      <td>{p.sex === 1 ? 'Male' : p.sex === 2 ? 'Female' : 'Unknown'}</td>
                      <td>
                        <span className={`badge ${p.phenotype === 2 ? 'badge-affected' : 'badge-unaffected'}`}>
                          {p.phenotype === 2 ? 'Affected (2)' : p.phenotype === 1 ? 'Unaffected (1)' : 'Missing (0)'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="panel-card">
        <h3>Per-Sample Carrier &amp; Genotype Matrix ({distinctVariants.length} distinct variants)</h3>
        {distinctVariants.length === 0 ? (
          <p className="empty-box">No filtered variants available to display genotype matrix.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table compact" data-testid="genotype-matrix-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Variant</th>
                  <th>Gene</th>
                  <th>Models</th>
                  {sampleCols.map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {distinctVariants.map((row) => (
                  <tr key={`${row.family_id}::${row.variant_id}`}>
                    <td>{row.family_id}</td>
                    <td className="mono-small">{row.variant_id}</td>
                    <td>{row.gene_symbol ?? '—'}</td>
                    <td>{row.inheritance_models}</td>
                    {sampleCols.map((s) => {
                      const g = row.genotypesBySample[s];
                      const ped = pedigree.find((p) => p.iid === s);
                      const z = classifyZygosity(g?.gt, row.chrom, ped?.sex);
                      return (
                        <td key={s} className={`gt-cell gt-${z}`}>
                          <span className="mono-small">{g?.gt ?? './.'}</span>
                          {g?.gq !== undefined && (
                            <span className="muted-small"> (GQ:{g.gq})</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
