export interface PanelAppPanelSummary {
  id: number;
  name: string;
  version: string;
  diseaseGroup: string;
  diseaseSubGroup: string;
  relevantDisorders: string[];
  status: string;
  numberOfGenes: number;
}

export type PanelAppConfidenceFilter = 'green' | 'green_amber';

export interface PanelAppImportResult {
  panelId: number;
  panelName: string;
  version: string;
  confidence: PanelAppConfidenceFilter;
  genes: string[];
}

const PANELAPP_DIRECT_BASE = 'https://panelapp.genomicsengland.co.uk/api/v1/panels/';
const PANELAPP_PROXY_BASE = '/api/panelapp/';

let cachedPanelsCatalog: PanelAppPanelSummary[] | null = null;

export function clearPanelAppCache(): void {
  cachedPanelsCatalog = null;
}

async function fetchPanelAppJson<T>(
  relativePathWithQuery: string,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const directUrl = `${PANELAPP_DIRECT_BASE}${relativePathWithQuery}`;
  try {
    const res = await fetchImpl(directUrl, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`PanelApp API HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } catch (directErr) {
    // Fallback to standalone Go launcher read-only proxy if running on localhost/127.0.0.1
    const canTryProxy =
      typeof window !== 'undefined' &&
      (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
    if (!canTryProxy) {
      throw directErr;
    }
    const proxyUrl = `${PANELAPP_PROXY_BASE}${relativePathWithQuery}`;
    const proxyRes = await fetchImpl(proxyUrl, {
      headers: { Accept: 'application/json' },
    });
    if (!proxyRes.ok) {
      throw new Error(`PanelApp proxy HTTP ${proxyRes.status}`);
    }
    return (await proxyRes.json()) as T;
  }
}

interface RawPanelEntry {
  id?: number;
  name?: string;
  version?: string;
  disease_group?: string;
  disease_sub_group?: string;
  relevant_disorders?: string[];
  status?: string;
  stats?: { number_of_genes?: number };
}

interface RawPanelListResponse {
  count?: number;
  next?: string | null;
  results?: RawPanelEntry[];
}

interface RawPanelDetailResponse {
  id?: number;
  name?: string;
  version?: string;
  genes?: Array<{
    confidence_level?: string | number;
    entity_name?: string;
    gene_data?: {
      gene_symbol?: string;
      hgnc_symbol?: string;
    };
  }>;
}

function mapRawPanelEntry(p: RawPanelEntry): PanelAppPanelSummary {
  return {
    id: p.id!,
    name: p.name!,
    version: String(p.version ?? ''),
    diseaseGroup: String(p.disease_group ?? ''),
    diseaseSubGroup: String(p.disease_sub_group ?? ''),
    relevantDisorders: Array.isArray(p.relevant_disorders)
      ? p.relevant_disorders.map((d) => String(d ?? '').trim()).filter(Boolean)
      : [],
    status: String(p.status ?? ''),
    numberOfGenes: Number(p.stats?.number_of_genes ?? 0),
  };
}

/**
 * Fetch the full Genomics England PanelApp panel catalog across all pages.
 * Note: PanelApp v1 `/api/v1/panels/` ignores `?search=...` and only filters exact
 * panel names on `?name=...`, missing disease groups/subgroups/disorders. Fetching
 * the full catalog (~433 panels across 5 pages) once and caching it in-memory enables
 * fast, accurate multi-token search across panel names, IDs, disease groups, and disorders.
 */
async function fetchAllPanelAppPanels(
  fetchImpl: typeof fetch = fetch
): Promise<PanelAppPanelSummary[]> {
  const useCache = fetchImpl === fetch;
  if (useCache && cachedPanelsCatalog) {
    return cachedPanelsCatalog;
  }

  const firstPage = await fetchPanelAppJson<RawPanelListResponse>('?format=json', fetchImpl);
  const allRaw: RawPanelEntry[] = Array.isArray(firstPage?.results) ? [...firstPage.results] : [];

  if (firstPage?.next && allRaw.length > 0) {
    const pageLen = allRaw.length;
    const totalCount =
      typeof firstPage.count === 'number' && firstPage.count > pageLen
        ? firstPage.count
        : pageLen * 2;
    const totalPages = Math.min(20, Math.ceil(totalCount / pageLen));
    const pageNumbers: number[] = [];
    for (let page = 2; page <= totalPages; page++) {
      pageNumbers.push(page);
    }
    const extraPages = await Promise.all(
      pageNumbers.map((page) =>
        fetchPanelAppJson<RawPanelListResponse>(`?format=json&page=${page}`, fetchImpl)
      )
    );
    for (const pageData of extraPages) {
      if (Array.isArray(pageData?.results)) {
        allRaw.push(...pageData.results);
      }
    }
  }

  const byId = new Map<number, PanelAppPanelSummary>();
  for (const raw of allRaw) {
    if (typeof raw.id === 'number' && typeof raw.name === 'string') {
      if (!byId.has(raw.id)) {
        byId.set(raw.id, mapRawPanelEntry(raw));
      }
    }
  }
  const catalog = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (useCache) {
    cachedPanelsCatalog = catalog;
  }
  return catalog;
}

export function filterAndRankPanelAppPanels(
  panels: PanelAppPanelSummary[],
  query: string
): PanelAppPanelSummary[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return panels;
  }
  const qLower = trimmed.toLowerCase();
  const tokens = qLower.split(/\s+/).filter(Boolean);

  const scored: Array<{ panel: PanelAppPanelSummary; rank: number }> = [];
  for (const panel of panels) {
    const idStr = String(panel.id);
    const nameLower = panel.name.toLowerCase();
    const haystack = [
      idStr,
      nameLower,
      panel.diseaseGroup.toLowerCase(),
      panel.diseaseSubGroup.toLowerCase(),
      panel.relevantDisorders.join(' ').toLowerCase(),
    ].join(' ');

    if (!tokens.every((tok) => haystack.includes(tok))) {
      continue;
    }

    let rank = 4;
    if (idStr === qLower || nameLower === qLower) {
      rank = 0;
    } else if (nameLower.startsWith(qLower)) {
      rank = 1;
    } else if (nameLower.includes(qLower)) {
      rank = 2;
    } else if (tokens.every((tok) => nameLower.includes(tok))) {
      rank = 3;
    }
    scored.push({ panel, rank });
  }

  scored.sort(
    (a, b) => a.rank - b.rank || a.panel.name.localeCompare(b.panel.name) || a.panel.id - b.panel.id
  );
  return scored.map((s) => s.panel);
}

export async function searchPanelAppPanels(
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<PanelAppPanelSummary[]> {
  const catalog = await fetchAllPanelAppPanels(fetchImpl);
  return filterAndRankPanelAppPanels(catalog, query);
}

export function extractGenesByConfidence(
  rawGenes: RawPanelDetailResponse['genes'],
  confidence: PanelAppConfidenceFilter
): string[] {
  const minLevel = confidence === 'green' ? 3 : 2;
  const set = new Set<string>();
  for (const entry of rawGenes ?? []) {
    const level = Number(entry.confidence_level);
    if (!Number.isFinite(level) || level < minLevel) continue;
    const sym =
      entry.gene_data?.gene_symbol?.trim() ||
      entry.gene_data?.hgnc_symbol?.trim() ||
      entry.entity_name?.trim() ||
      '';
    if (sym) {
      set.add(sym.toUpperCase());
    }
  }
  return [...set].sort();
}

export async function fetchPanelAppGenes(
  panelId: number,
  confidence: PanelAppConfidenceFilter,
  fetchImpl: typeof fetch = fetch
): Promise<PanelAppImportResult> {
  const data = await fetchPanelAppJson<RawPanelDetailResponse>(
    `${panelId}/?format=json`,
    fetchImpl
  );
  const genes = extractGenesByConfidence(data?.genes, confidence);
  return {
    panelId,
    panelName: String(data?.name ?? `Panel ${panelId}`),
    version: String(data?.version ?? ''),
    confidence,
    genes,
  };
}
