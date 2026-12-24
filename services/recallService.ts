import { RecallFeedItem } from '../types';

/**
 * Service to fetch real-time food recall data from OpenFDA via the same-origin
 * /api/recalls proxy (avoiding browser CORS/network blocks and rate limits),
 * with a direct OpenFDA fallback when running without an API server.
 */

const OPENFDA_API_URL = 'https://api.fda.gov/food/enforcement.json';
const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;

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
  results?: FDARecallResult[];
}

let sharedRecallCache: { expiresAt: number; recalls: RecallFeedItem[]; fetchedLimit: number } | null = null;

export function clearRecallCache(): void {
  sharedRecallCache = null;
}

const formatFDADate = (dateStr?: string): string => {
  const clean = String(dateStr || '').trim();
  if (clean.length !== 8) return clean || 'Recent';
  const year = parseInt(clean.substring(0, 4), 10);
  const month = parseInt(clean.substring(4, 6), 10);
  const day = parseInt(clean.substring(6, 8), 10);
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return dateObj.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

const mapClassificationToRisk = (classification?: string): 'Critical' | 'High' | 'Moderate' => {
  const value = String(classification || '');
  if (value.includes('Class I') && !value.includes('Class II') && !value.includes('Class III')) {
    return 'Critical';
  }
  if (value.includes('Class II')) {
    return 'High';
  }
  return 'Moderate';
};

const generateAction = (classification?: string): string => {
  const risk = mapClassificationToRisk(classification);
  if (risk === 'Critical') {
    return 'DO NOT CONSUME. Return to place of purchase immediately for a full refund. This product poses a serious health risk.';
  }
  if (risk === 'High') {
    return 'Discard product or return to store. Do not consume if you are pregnant, elderly, or immunocompromised.';
  }
  return 'Check batch codes. Return if matching affected lot numbers.';
};

async function fetchFromProxy(limit: number, forceRefresh: boolean): Promise<RecallFeedItem[] | null> {
  if (typeof window === 'undefined') return null;
  const query = forceRefresh ? `?limit=${limit}&refresh=1` : `?limit=${limit}`;
  const response = await fetch(`/api/recalls${query}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return null;
  const data = await response.json();
  if (Array.isArray(data?.recalls)) {
    return data.recalls as RecallFeedItem[];
  }
  return null;
}

async function fetchDirectFromOpenFDA(limit: number): Promise<RecallFeedItem[]> {
  const params = new URLSearchParams({
    search: 'product_type:"Food"',
    sort: 'report_date:desc',
    limit: String(limit),
  });
  const response = await fetch(`${OPENFDA_API_URL}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`FDA API Error: ${response.status} ${response.statusText}`);
  }
  const data: FDAApiResponse = await response.json();
  return (data.results || []).map((item, idx) => ({
    id: String(item.recall_number || `fda-${idx}`),
    date: formatFDADate(item.report_date),
    product_type: String(item.product_type || 'Food'),
    brand_names: String(item.recalling_firm || 'Various').trim(),
    hazard: String(item.reason_for_recall || 'Safety recall issued by FDA.').trim(),
    risk_level: mapClassificationToRisk(item.classification),
    description: String(item.product_description || 'Check product label and lot codes.').trim(),
    action_required: generateAction(item.classification),
  }));
}

/**
 * Fetches the latest FDA food recalls.
 * Uses same-origin /api/recalls proxy first (cached & reliable in all browsers/WebViews),
 * falling back to direct OpenFDA sorted query when no local API is present.
 */
export const fetchRealRecalls = async (
  limit: number = 10,
  options?: { forceRefresh?: boolean }
): Promise<RecallFeedItem[]> => {
  const safeLimit = Math.max(1, Math.min(25, Math.floor(limit || 10)));
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  if (
    !forceRefresh &&
    sharedRecallCache &&
    sharedRecallCache.expiresAt > now &&
    sharedRecallCache.fetchedLimit >= safeLimit
  ) {
    return sharedRecallCache.recalls.slice(0, safeLimit);
  }

  try {
    const proxied = await fetchFromProxy(safeLimit, forceRefresh);
    if (proxied && proxied.length > 0) {
      sharedRecallCache = { expiresAt: now + CLIENT_CACHE_TTL_MS, recalls: proxied, fetchedLimit: safeLimit };
      return proxied;
    }
  } catch (proxyError) {
    console.warn('Same-origin /api/recalls unavailable, trying direct OpenFDA fallback:', proxyError);
  }

  try {
    const direct = await fetchDirectFromOpenFDA(safeLimit);
    if (direct.length > 0) {
      sharedRecallCache = { expiresAt: now + CLIENT_CACHE_TTL_MS, recalls: direct, fetchedLimit: safeLimit };
    }
    return direct;
  } catch (error) {
    console.error('Failed to fetch real recalls:', error);
    return [];
  }
};
