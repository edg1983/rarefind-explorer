export interface PanelAppPanelSummary {
  id: number;
  name: string;
  version: string;
  diseaseGroup: string;
  diseaseSubGroup: string;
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

interface RawPanelListResponse {
  results?: Array<{
    id?: number;
    name?: string;
    version?: string;
    disease_group?: string;
    disease_sub_group?: string;
    status?: string;
    stats?: { number_of_genes?: number };
  }>;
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

export async function searchPanelAppPanels(
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<PanelAppPanelSummary[]> {
  const trimmed = query.trim();
  const qs = trimmed ? `?search=${encodeURIComponent(trimmed)}&format=json` : '?format=json';
  const data = await fetchPanelAppJson<RawPanelListResponse>(qs, fetchImpl);
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .filter((p) => typeof p.id === 'number' && typeof p.name === 'string')
    .map((p) => ({
      id: p.id!,
      name: p.name!,
      version: String(p.version ?? ''),
      diseaseGroup: String(p.disease_group ?? ''),
      diseaseSubGroup: String(p.disease_sub_group ?? ''),
      status: String(p.status ?? ''),
      numberOfGenes: Number(p.stats?.number_of_genes ?? 0),
    }));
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
