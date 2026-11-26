import React, { useMemo, useRef } from 'react';
import { PedSample } from '../types/variant';
import { downloadSvgElement } from '../lib/export';

interface PedigreeDiagramProps {
  pedigree: PedSample[];
  familyId?: string;
}

interface PlacedNode {
  sample: PedSample;
  gen: number;
  x: number;
  y: number;
}

interface MatingEdge {
  key: string;
  x1: number;
  x2: number;
  y: number;
  midX: number;
  children: PlacedNode[];
}

interface SingleParentEdge {
  key: string;
  parent: PlacedNode;
  children: PlacedNode[];
}

const NODE_RADIUS = 15;
const GEN_STEP_Y = 96;
const TOP_PAD = 42;
const SIDE_PAD = 72;
const H_SPACING = 112;
const PARTNER_SPACING = 88;

function isKnownParent(id: string | undefined, byId: Map<string, PedSample>): boolean {
  return Boolean(id && id !== '0' && id !== '.' && byId.has(id));
}

export function computePedigreeLayout(pedigree: PedSample[]): {
  nodes: PlacedNode[];
  matings: MatingEdge[];
  singleParentLinks: SingleParentEdge[];
  width: number;
  height: number;
} {
  const byId = new Map<string, PedSample>();
  for (const p of pedigree) {
    byId.set(p.iid, p);
  }

  // Topological generation assignment (cycle-safe)
  const genMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const getGen = (iid: string): number => {
    const cached = genMemo.get(iid);
    if (cached !== undefined) return cached;
    if (visiting.has(iid)) return 0;
    visiting.add(iid);
    const p = byId.get(iid);
    if (!p) {
      visiting.delete(iid);
      return 0;
    }
    const hasPid = isKnownParent(p.pid, byId);
    const hasMid = isKnownParent(p.mid, byId);
    let g = 0;
    if (hasPid || hasMid) {
      const pg = hasPid ? getGen(p.pid) : -1;
      const mg = hasMid ? getGen(p.mid) : -1;
      g = Math.max(pg, mg) + 1;
    }
    visiting.delete(iid);
    genMemo.set(iid, g);
    return g;
  };

  for (const p of pedigree) {
    getGen(p.iid);
  }

  // Group mating pairs (pid, mid) that have children in the pedigree
  const pairChildren = new Map<string, { pid: string; mid: string; children: PedSample[] }>();
  const singleParentChildren = new Map<string, PedSample[]>();

  for (const p of pedigree) {
    const hasPid = isKnownParent(p.pid, byId);
    const hasMid = isKnownParent(p.mid, byId);
    if (hasPid && hasMid) {
      const key = `${p.pid}::${p.mid}`;
      const existing = pairChildren.get(key) ?? { pid: p.pid, mid: p.mid, children: [] };
      existing.children.push(p);
      pairChildren.set(key, existing);
    } else if (hasPid) {
      const arr = singleParentChildren.get(p.pid) ?? [];
      arr.push(p);
      singleParentChildren.set(p.pid, arr);
    } else if (hasMid) {
      const arr = singleParentChildren.get(p.mid) ?? [];
      arr.push(p);
      singleParentChildren.set(p.mid, arr);
    }
  }

  // Align mating partners onto the same generation row (max of the two)
  for (const pair of pairChildren.values()) {
    const g1 = genMemo.get(pair.pid) ?? 0;
    const g2 = genMemo.get(pair.mid) ?? 0;
    const aligned = Math.max(g1, g2);
    genMemo.set(pair.pid, aligned);
    genMemo.set(pair.mid, aligned);
    for (const child of pair.children) {
      const cg = genMemo.get(child.iid) ?? aligned + 1;
      if (cg <= aligned) {
        genMemo.set(child.iid, aligned + 1);
      }
    }
  }

  // Bucket samples by generation
  const gens = new Map<number, PedSample[]>();
  let maxGen = 0;
  for (const p of pedigree) {
    const g = genMemo.get(p.iid) ?? 0;
    if (g > maxGen) maxGen = g;
    const list = gens.get(g) ?? [];
    list.push(p);
    gens.set(g, list);
  }

  const placedById = new Map<string, PlacedNode>();

  // Place generation 0..maxGen top-down, grouping mating partners together and centering children under parents
  for (let g = 0; g <= maxGen; g++) {
    const row = gens.get(g) ?? [];
    const y = TOP_PAD + g * GEN_STEP_Y;

    if (g === 0) {
      // Order partners adjacent to each other
      const ordered: PedSample[] = [];
      const used = new Set<string>();
      for (const pair of pairChildren.values()) {
        if ((genMemo.get(pair.pid) ?? 0) === g && (genMemo.get(pair.mid) ?? 0) === g) {
          const dad = byId.get(pair.pid);
          const mom = byId.get(pair.mid);
          if (dad && !used.has(dad.iid)) {
            ordered.push(dad);
            used.add(dad.iid);
          }
          if (mom && !used.has(mom.iid)) {
            ordered.push(mom);
            used.add(mom.iid);
          }
        }
      }
      for (const p of row) {
        if (!used.has(p.iid)) {
          ordered.push(p);
          used.add(p.iid);
        }
      }

      let cursorX = SIDE_PAD;
      for (let i = 0; i < ordered.length; i++) {
        const cur = ordered[i];
        if (i > 0) {
          const prev = ordered[i - 1];
          const arePartners =
            pairChildren.has(`${prev.iid}::${cur.iid}`) ||
            pairChildren.has(`${cur.iid}::${prev.iid}`);
          cursorX += arePartners ? PARTNER_SPACING : H_SPACING;
        }
        placedById.set(cur.iid, { sample: cur, gen: g, x: cursorX, y });
      }
    } else {
      // Compute ideal X for each node based on parents' midpoint
      const desired = row.map((p, idx) => {
        const dad = isKnownParent(p.pid, byId) ? placedById.get(p.pid) : undefined;
        const mom = isKnownParent(p.mid, byId) ? placedById.get(p.mid) : undefined;
        let idealX = SIDE_PAD + idx * H_SPACING;
        if (dad && mom) {
          idealX = (dad.x + mom.x) / 2;
        } else if (dad) {
          idealX = dad.x;
        } else if (mom) {
          idealX = mom.x;
        }
        return { sample: p, idealX };
      });

      // Group sibships so siblings stay contiguous and centered around idealX
      desired.sort((a, b) => a.idealX - b.idealX || a.sample.iid.localeCompare(b.sample.iid));

      // Place with minimum horizontal separation while respecting centered groups
      const groupCenters = new Map<string, typeof desired>();
      for (const item of desired) {
        const key = `${item.sample.pid}::${item.sample.mid}`;
        const arr = groupCenters.get(key) ?? [];
        arr.push(item);
        groupCenters.set(key, arr);
      }

      const prelim: Array<{ sample: PedSample; x: number }> = [];
      for (const group of groupCenters.values()) {
        const center = group[0].idealX;
        const span = (group.length - 1) * H_SPACING;
        const startX = center - span / 2;
        group.forEach((item, idx) => {
          prelim.push({ sample: item.sample, x: startX + idx * H_SPACING });
        });
      }
      prelim.sort((a, b) => a.x - b.x);

      // Resolve any overlaps from left to right
      for (let i = 1; i < prelim.length; i++) {
        const minX = prelim[i - 1].x + PARTNER_SPACING;
        if (prelim[i].x < minX) {
          prelim[i].x = minX;
        }
      }

      for (const item of prelim) {
        placedById.set(item.sample.iid, { sample: item.sample, gen: g, x: item.x, y });
      }
    }
  }

  // Normalize X so minimum X >= SIDE_PAD
  const nodes = [...placedById.values()];
  let minX = Infinity;
  let maxX = SIDE_PAD;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
  }
  const shiftX = Number.isFinite(minX) && minX < SIDE_PAD ? SIDE_PAD - minX : 0;
  if (shiftX > 0) {
    for (const n of nodes) {
      n.x += shiftX;
    }
    maxX += shiftX;
  }

  const matings: MatingEdge[] = [];
  for (const [key, pair] of pairChildren.entries()) {
    const dad = placedById.get(pair.pid);
    const mom = placedById.get(pair.mid);
    if (!dad || !mom) continue;
    const left = dad.x <= mom.x ? dad : mom;
    const right = dad.x <= mom.x ? mom : dad;
    const kids = pair.children
      .map((c) => placedById.get(c.iid))
      .filter((n): n is PlacedNode => Boolean(n))
      .sort((a, b) => a.x - b.x);
    matings.push({
      key,
      x1: left.x + NODE_RADIUS,
      x2: right.x - NODE_RADIUS,
      y: left.y,
      midX: (left.x + right.x) / 2,
      children: kids,
    });
  }

  const singleParentLinks: SingleParentEdge[] = [];
  for (const [parentId, kidsRaw] of singleParentChildren.entries()) {
    const parent = placedById.get(parentId);
    if (!parent) continue;
    const kids = kidsRaw
      .map((c) => placedById.get(c.iid))
      .filter((n): n is PlacedNode => Boolean(n))
      .sort((a, b) => a.x - b.x);
    if (kids.length > 0) {
      singleParentLinks.push({ key: parentId, parent, children: kids });
    }
  }

  const width = Math.max(360, Math.ceil(maxX + SIDE_PAD));
  const height = Math.max(150, TOP_PAD + maxGen * GEN_STEP_Y + 62);

  return { nodes, matings, singleParentLinks, width, height };
}

export const PedigreeDiagram: React.FC<PedigreeDiagramProps> = ({ pedigree, familyId }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const layout = useMemo(() => computePedigreeLayout(pedigree), [pedigree]);

  if (pedigree.length === 0) {
    return null;
  }

  return (
    <div className="pedigree-diagram-wrap">
      <div className="toolbar-row mb-xs">
        <div className="pedigree-legend" aria-label="Pedigree legend">
          <span className="legend-item">
            <span className="legend-swatch swatch-male" /> Male
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-female" /> Female
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-affected" /> Affected (2)
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-unaffected" /> Unaffected (1)
          </span>
        </div>
        <button
          type="button"
          className="btn-xs"
          onClick={() =>
            downloadSvgElement(svgRef.current, `pedigree_${familyId ?? 'family'}.svg`)
          }
        >
          Export SVG
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="pedigree-svg"
        data-testid="pedigree-svg"
        role="img"
        aria-label={`Pedigree diagram${familyId ? ` for family ${familyId}` : ''}`}
      >
        {/* Mating lines & parent-offspring descent/sibship connectors */}
        {layout.matings.map((m) => {
          if (m.children.length === 0) return null;
          const minChildY = Math.min(...m.children.map((c) => c.y));
          const sibBarY = Math.round(m.y + (minChildY - m.y) * 0.56);
          const minChildX = Math.min(m.midX, ...m.children.map((c) => c.x));
          const maxChildX = Math.max(m.midX, ...m.children.map((c) => c.x));

          return (
            <g key={`mating-${m.key}`} className="pedigree-connectors">
              {/* Horizontal mating line between parents */}
              <line
                data-testid="pedigree-mating-line"
                x1={m.x1}
                y1={m.y}
                x2={m.x2}
                y2={m.y}
                stroke="#0f172a"
                strokeWidth={2}
              />
              {/* Vertical descent from mating midpoint down to sibship bar */}
              <line
                data-testid="pedigree-descent-line"
                x1={m.midX}
                y1={m.y}
                x2={m.midX}
                y2={sibBarY}
                stroke="#0f172a"
                strokeWidth={2}
              />
              {/* Horizontal sibship bar spanning all children (and midpoint if offset) */}
              {maxChildX > minChildX && (
                <line
                  data-testid="pedigree-sibship-line"
                  x1={minChildX}
                  y1={sibBarY}
                  x2={maxChildX}
                  y2={sibBarY}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              )}
              {/* Vertical drops from sibship bar to each child */}
              {m.children.map((child) => (
                <line
                  key={`drop-${m.key}-${child.sample.iid}`}
                  data-testid="pedigree-child-line"
                  x1={child.x}
                  y1={sibBarY}
                  x2={child.x}
                  y2={child.y - NODE_RADIUS}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              ))}
            </g>
          );
        })}

        {/* Single-parent descent connectors */}
        {layout.singleParentLinks.map((sp) => {
          const minChildY = Math.min(...sp.children.map((c) => c.y));
          const sibBarY = Math.round(sp.parent.y + (minChildY - sp.parent.y) * 0.58);
          const minChildX = Math.min(sp.parent.x, ...sp.children.map((c) => c.x));
          const maxChildX = Math.max(sp.parent.x, ...sp.children.map((c) => c.x));
          return (
            <g key={`single-${sp.key}`} className="pedigree-connectors">
              <line
                data-testid="pedigree-descent-line"
                x1={sp.parent.x}
                y1={sp.parent.y + NODE_RADIUS}
                x2={sp.parent.x}
                y2={sibBarY}
                stroke="#0f172a"
                strokeWidth={2}
              />
              {maxChildX > minChildX && (
                <line
                  data-testid="pedigree-sibship-line"
                  x1={minChildX}
                  y1={sibBarY}
                  x2={maxChildX}
                  y2={sibBarY}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              )}
              {sp.children.map((child) => (
                <line
                  key={`sdrop-${sp.key}-${child.sample.iid}`}
                  data-testid="pedigree-child-line"
                  x1={child.x}
                  y1={sibBarY}
                  x2={child.x}
                  y2={child.y - NODE_RADIUS}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              ))}
            </g>
          );
        })}

        {/* Individual nodes */}
        {layout.nodes.map((node) => {
          const { sample: p, x: cx, y: cy } = node;
          const fill =
            p.phenotype === 2 ? '#1e293b' : p.phenotype === 1 ? '#ffffff' : '#e2e8f0';
          return (
            <g key={`${p.fid}::${p.iid}`} data-testid={`pedigree-node-${p.iid}`}>
              {p.sex === 1 ? (
                <rect
                  x={cx - NODE_RADIUS}
                  y={cy - NODE_RADIUS}
                  width={NODE_RADIUS * 2}
                  height={NODE_RADIUS * 2}
                  fill={fill}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              ) : p.sex === 2 ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={NODE_RADIUS}
                  fill={fill}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              ) : (
                <polygon
                  points={`${cx},${cy - NODE_RADIUS - 2} ${cx + NODE_RADIUS + 2},${cy} ${cx},${cy + NODE_RADIUS + 2} ${cx - NODE_RADIUS - 2},${cy}`}
                  fill={fill}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              )}
              {p.phenotype === 0 && (
                <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fill="#475569">
                  ?
                </text>
              )}
              <text x={cx} y={cy + NODE_RADIUS + 16} textAnchor="middle" fontSize="11" fill="#0f172a">
                {p.iid}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
