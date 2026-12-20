import type { RecallFeedItem } from '../types';

const OPENFDA_API_URL = 'https://api.fda.gov/food/enforcement.json';
const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

interface FDARecallResult {
  recall_number?: string;
  reason_for_recall?: string;
  recalling_firm?: string;
  product_description?: string;
  report_date?: string;
  classification?: string;
  product_type?: string;
}

interface FDAApiResponse {
  meta?: {
    last_updated?: string;
  };
  results?: FDARecallResult[];
}

interface CacheEntry {
  expiresAt: number;
  lastUpdated: string | null;
  recalls: RecallFeedItem[];
}

const serverCache = new Map<number, CacheEntry>();

export function clearServerRecallsCache(): void {
  serverCache.clear();
}

export function formatFDADate(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  if (clean.length !== 8) return clean || 'Recent';
  const year = Number(clean.substring(0, 4));
  const month = Number(clean.substring(4, 6));
  const day = Number(clean.substring(6, 8));
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return clean;
  }
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return dateObj.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function mapClassificationToRisk(classification?: string): 'Critical' | 'High' | 'Moderate' {
  const value = String(classification || '');
  if (value.includes('Class I') && !value.includes('Class II') && !value.includes('Class III')) {
    return 'Critical';
  }
  if (value.includes('Class II')) {
    return 'High';
  }
  return 'Moderate';
}

export function generateRecallAction(classification?: string): string {
  const risk = mapClassificationToRisk(classification);
  if (risk === 'Critical') {
    return 'DO NOT CONSUME. Return to place of purchase immediately for a full refund. This product poses a serious health risk.';
  }
  if (risk === 'High') {
    return 'Discard product or return to store. Do not consume if you are pregnant, elderly, or immunocompromised.';
  }
  return 'Check batch codes. Return if matching affected lot numbers.';
}

export function normalizeFDARecalls(results: FDARecallResult[]): RecallFeedItem[] {
  return (results || []).map((item, idx) => ({
    id: String(item.recall_number || `fda-${idx}`),
    date: formatFDADate(item.report_date),
    product_type: String(item.product_type || 'Food'),
    brand_names: String(item.recalling_firm || 'Various').trim(),
    hazard: String(item.reason_for_recall || 'Safety recall issued by FDA.').trim(),
    risk_level: mapClassificationToRisk(item.classification),
    description: String(item.product_description || 'Check product label and lot codes.').trim(),
    action_required: generateRecallAction(item.classification),
  }));
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rawLimit = Number(req.query?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(25, Math.floor(rawLimit))) : 10;
  const forceRefresh = String(req.query?.refresh || '') === '1';

  const now = Date.now();
  const cached = serverCache.get(limit);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    }
    return res.status(200).json({
      recalls: cached.recalls,
      lastUpdated: cached.lastUpdated,
      source: 'openfda',
      cached: true,
    });
  }

  const params = new URLSearchParams({
    search: 'product_type:"Food"',
    sort: 'report_date:desc',
    limit: String(limit),
  });
  const apiKey = process.env.OPENFDA_API_KEY?.trim();
  if (apiKey) {
    params.set('api_key', apiKey);
  }

  const url = `${OPENFDA_API_URL}?${params.toString()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`OpenFDA returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as FDAApiResponse;
    const recalls = normalizeFDARecalls(data.results || []);
    const lastUpdated = data.meta?.last_updated || null;

    serverCache.set(limit, {
      expiresAt: now + CACHE_TTL_MS,
      lastUpdated,
      recalls,
    });

    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    }

    return res.status(200).json({
      recalls,
      lastUpdated,
      source: 'openfda',
      cached: false,
    });
  } catch (error: any) {
    console.error('[api/recalls] OpenFDA fetch failed:', error?.message || error);

    if (cached && cached.recalls.length > 0) {
      return res.status(200).json({
        recalls: cached.recalls,
        lastUpdated: cached.lastUpdated,
        source: 'openfda-stale-cache',
        cached: true,
      });
    }

    return res.status(502).json({
      error: 'Unable to reach the OpenFDA recall database right now. Please try again shortly.',
      recalls: [],
    });
  } finally {
    clearTimeout(timeout);
  }
}
