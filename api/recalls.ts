import type { RecallFeedItem } from '../types';

const OPENFDA_API_URL = 'https://api.fda.gov/food/enforcement.json';
const FDA_DAILY_RSS_URL =
  'https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/recalls/rss.xml';
const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const CACHE_CONTROL_HEADER = 'public, s-maxage=900, stale-while-revalidate=1800';
const REQUEST_USER_AGENT = 'Health-In-Check/2.0 (https://health-in-check-v1-9.vercel.app)';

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
  source: string;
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

function formatEasternDate(dateObj: Date): string {
  return dateObj.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  });
}

function toEasternIsoDate(dateObj: Date): string {
  return dateObj.toLocaleDateString('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/New_York',
  });
}

function toIsoDate(dateObj: Date): string {
  return dateObj.toISOString().slice(0, 10);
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

export function generateActionForRisk(risk: 'Critical' | 'High' | 'Moderate'): string {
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
    source: 'openfda',
  }));
}

export function decodeXmlEntities(raw: string): string {
  let text = String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ');

  // Decode twice to handle FDA's occasional double-encoded entities (e.g., &amp;amp;)
  for (let pass = 0; pass < 2; pass += 1) {
    text = text
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  return text.replace(/\s+/g, ' ').trim();
}

const NON_HUMAN_FOOD_PATTERNS = [
  /\b(?:cat|dog|pet|puppy|kitten|canine|feline)\s+(?:food|treat|treats|chew|chews|kibble|diet|nutrition)\b/i,
  /\b(?:animal\s+feed|veterinary|livestock|equine|poultry\s+feed)\b/i,
  /\b(?:medical\s+device|bloodlines?|catheter|infusion\s+pump|syringe|ventilator|pacemaker|defibrillator|stent|implant|surgical|dialysis|diagnostic\s+test|wheelchair|glucometer|lancet|oxygen\s+concentrator|cpap|bipap)\b/i,
  /\b(?:injectable|injection|ampul(?:e|s)?|vial(?:s)?|intravenous|\biv\s+solution|\busp\b|mg\/ml|mcg\/ml|ophthalmic|eye\s+drops?|ear\s+drops?|nasal\s+spray|inhaler|topical\s+(?:cream|gel|ointment|lotion)|transdermal|suppositor(?:y|ies)|prescription\s+drug|pharmaceutical|pharma\s+(?:ltd|inc|llc)|antiseptic|hand\s+sanitizer|sunscreen|shampoo|conditioner|cosmetic|mascara|lipstick)\b/i,
  /\b(?:tablets?|capsules?|oral\s+solution|oral\s+suspension|extended[- ]release)\b.*\b(?:\d+\s*(?:mg|mcg)|rx|prescription|usp|ndc)\b/i,
];

export function isHumanFoodRssRecall(title: string, description: string): boolean {
  const combined = `${title} ${description}`.trim();
  if (!combined) return false;
  return !NON_HUMAN_FOOD_PATTERNS.some((pattern) => pattern.test(combined));
}

function extractXmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractBrandFromRssTitle(title: string): string {
  const splitMatch = title.match(
    /^(.+?)\s+(?:Issues|Voluntarily\s+Recalls|Recalls|Announces|Expands|Updates|Initiates|Warns)\b/i
  );
  if (splitMatch && splitMatch[1].trim().length >= 2) {
    return splitMatch[1].trim().replace(/[,:;\-]+$/, '').trim();
  }
  return title.length > 72 ? `${title.slice(0, 69).trim()}...` : title;
}

function extractHazardFromRss(title: string, description: string): string {
  const desc = description || '';
  const combined = `${title} ${desc}`;

  // Specific pathogen or heavy metal from description is much clearer than generic "Possible Health Risk"
  const pathogenMatch = desc.match(
    /(?:contaminated\s+with|adulteration\s+(?:by|with)|presence\s+of|potential\s+for|positive\s+for|risk\s+of)\s+((?:Clostridium\s+botulinum|Listeria\s+monocytogenes|Listeria|Salmonella|E\.?\s*coli(?:\s+O\d+:H\d+)?|Cronobacter|Hepatitis\s+A|Norovirus|Cyclospora|botulism)[^.;,]*)/i
  );
  if (pathogenMatch && pathogenMatch[1]) {
    const clean = pathogenMatch[1].trim().replace(/\s+(?:a\s+bacterium|an\s+organism).*$/i, '').trim();
    return `Potential ${clean} contamination`;
  }

  const heavyMetalMatch = desc.match(
    /(elevated\s+levels\s+of\s+(?:lead|arsenic|cadmium|mercury)[^.;,]*)/i
  );
  if (heavyMetalMatch && heavyMetalMatch[1]) {
    const clean = heavyMetalMatch[1].trim();
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  const allergenMatch = combined.match(
    /(?:undeclared|traces?\s+of)\s+([a-z0-9 ,&/-]{2,60}?)(?:\s+in\b|\s+allergen\b|[.;]|$)/i
  );
  if (allergenMatch && allergenMatch[1]) {
    return `Undeclared ${allergenMatch[1].trim()}`;
  }

  if (/allergy\s+alert/i.test(title)) {
    const namedAllergen = desc.match(
      /\b(peanuts?|tree\s+nuts?|almonds?|walnuts?|cashews?|pecans?|pistachios?|hazelnuts?|milk|dairy|eggs?|wheat|gluten|soy|sesame|shellfish|shrimp|fish|sulfites?)\b/i
    );
    if (namedAllergen && namedAllergen[1]) {
      return `Allergy Alert: Undeclared ${namedAllergen[1].toLowerCase()}`;
    }
  }

  const reasonInTitle = title.match(/\b(?:Because\s+of|Due\s+to)\s+(.+)$/i);
  if (reasonInTitle && reasonInTitle[1]) {
    const candidate = reasonInTitle[1]
      .split(';')[0]
      .replace(/^the\s+/i, '')
      .trim();
    if (candidate && !/^(?:possible|potential)\s+health\s+risk$/i.test(candidate)) {
      return candidate.charAt(0).toUpperCase() + candidate.slice(1);
    }
  }

  const alertOnMatch = title.match(/\bAlert\s+on\s+(.+)$/i);
  if (alertOnMatch && alertOnMatch[1]) {
    return alertOnMatch[1].trim();
  }

  return 'Safety recall alert issued by FDA.';
}

export function inferRssRiskLevel(title: string, description: string): 'Critical' | 'High' | 'Moderate' {
  const text = `${title} ${description}`.toLowerCase();
  if (
    /\b(?:botulinum|botulism|listeria|salmonella|e\.?\s*coli|cronobacter|hepatitis|undeclared|allergy\s+alert|allergen|life-threatening|anaphylaxis|uneviscerated|lead|glass|metal\s+fragment|choking)\b/i.test(
      text
    )
  ) {
    return 'Critical';
  }
  if (
    /\b(?:foreign\s+(?:matter|material|object)|plastic|pit|pits|fragment|spoilage|mold|yeast|swollen|possible\s+health\s+risk|potential\s+health\s+risk)\b/i.test(
      text
    )
  ) {
    return 'High';
  }
  return 'Moderate';
}

function buildDailyRecallId(dateObj: Date | null, brand: string, link: string, index: number): string {
  const ymd = dateObj ? toEasternIsoDate(dateObj).replace(/-/g, '') : 'recent';
  const slugSource = link.split('/').filter(Boolean).pop() || brand || `item-${index}`;
  const slug = slugSource
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `FDA-DAILY-${ymd}-${slug || index}`;
}

function normalizeFdaUrl(rawUrl: string): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  if (/^http:\/\/www\.fda\.gov\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (/^https:\/\/(?:www\.)?fda\.gov\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function parseFDADailyRss(xml: string): RecallFeedItem[] {
  const items: RecallFeedItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = extractXmlTag(block, 'title');
    const description = extractXmlTag(block, 'description');
    const link = extractXmlTag(block, 'link') || extractXmlTag(block, 'guid');
    const pubDateRaw = extractXmlTag(block, 'pubDate');

    if (!title || !isHumanFoodRssRecall(title, description)) {
      idx += 1;
      continue;
    }

    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : null;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
    const brand = extractBrandFromRssTitle(title);
    const hazard = extractHazardFromRss(title, description);
    const riskLevel = inferRssRiskLevel(title, description);
    const cleanDescription = description && description.length >= 25 ? description : title;

    items.push({
      id: buildDailyRecallId(validDate, brand, link, idx),
      date: validDate ? formatEasternDate(validDate) : 'Recent',
      product_type: 'Food · Daily Alert',
      brand_names: brand,
      hazard,
      risk_level: riskLevel,
      description: cleanDescription,
      action_required: generateActionForRisk(riskLevel),
      source: 'fda-daily',
      source_url: normalizeFdaUrl(link),
    });
    idx += 1;
  }

  return items;
}

function parseDisplayDateToUtcMs(dateStr?: string): number {
  const clean = String(dateStr || '').trim();
  if (!clean) return 0;
  const parsed = Date.parse(`${clean} UTC`);
  if (!Number.isNaN(parsed)) return parsed;
  const fallback = Date.parse(clean);
  return Number.isNaN(fallback) ? 0 : fallback;
}

function normalizeBrandKey(brand: string): string {
  return String(brand || '')
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|company|co|dba|foods?|farms?|trading)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
}

function extractKeywordSet(text: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'because', 'potential', 'possible',
    'recall', 'recalls', 'recalling', 'voluntary', 'voluntarily', 'issues', 'alert', 'food',
    'products', 'product', 'select', 'lots', 'limited', 'quantity', 'health', 'risk',
  ]);
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !stopWords.has(token));
  return new Set(tokens);
}

function isLikelyDuplicateRecall(a: RecallFeedItem, b: RecallFeedItem): boolean {
  if (a.id === b.id) return true;
  const brandA = normalizeBrandKey(a.brand_names);
  const brandB = normalizeBrandKey(b.brand_names);
  if (!brandA || !brandB) return false;
  const sameBrand = brandA === brandB || brandA.includes(brandB) || brandB.includes(brandA);
  if (!sameBrand) return false;

  const tsA = parseDisplayDateToUtcMs(a.date);
  const tsB = parseDisplayDateToUtcMs(b.date);
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
  if (tsA > 0 && tsB > 0 && Math.abs(tsA - tsB) > FOURTEEN_DAYS_MS) {
    return false;
  }

  const wordsA = extractKeywordSet(`${a.hazard} ${a.description}`);
  const wordsB = extractKeywordSet(`${b.hazard} ${b.description}`);
  let overlap = 0;
  wordsA.forEach((word) => {
    if (wordsB.has(word)) overlap += 1;
  });
  return overlap >= 2;
}

export function mergeAndSortRecalls(
  dailyItems: RecallFeedItem[],
  weeklyItems: RecallFeedItem[],
  limit: number
): RecallFeedItem[] {
  const merged: RecallFeedItem[] = [];
  const combined = [...dailyItems, ...weeklyItems].sort((a, b) => {
    const diff = parseDisplayDateToUtcMs(b.date) - parseDisplayDateToUtcMs(a.date);
    if (diff !== 0) return diff;
    // Prefer richer daily breaking alerts over weekly rows on same day
    if (a.source === 'fda-daily' && b.source !== 'fda-daily') return -1;
    if (b.source === 'fda-daily' && a.source !== 'fda-daily') return 1;
    return 0;
  });

  for (const candidate of combined) {
    const existingIdx = merged.findIndex((existing) => isLikelyDuplicateRecall(existing, candidate));
    if (existingIdx === -1) {
      merged.push(candidate);
    } else if (!merged[existingIdx].source_url && candidate.source_url) {
      merged[existingIdx] = {
        ...merged[existingIdx],
        source_url: candidate.source_url,
      };
    }
    if (merged.length >= limit) break;
  }

  return merged;
}

async function fetchOpenFdaEnforcement(limit: number, signal: AbortSignal): Promise<{
  recalls: RecallFeedItem[];
  lastUpdated: string | null;
}> {
  const params = new URLSearchParams({
    search: 'product_type:"Food"',
    sort: 'report_date:desc',
    limit: String(limit),
  });
  const apiKey = process.env.OPENFDA_API_KEY?.trim();
  if (apiKey) {
    params.set('api_key', apiKey);
  }

  const response = await fetch(`${OPENFDA_API_URL}?${params.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    throw new Error(`OpenFDA returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as FDAApiResponse;
  return {
    recalls: normalizeFDARecalls(data.results || []),
    lastUpdated: data.meta?.last_updated || null,
  };
}

async function fetchFdaDailyRss(signal: AbortSignal): Promise<RecallFeedItem[]> {
  const response = await fetch(FDA_DAILY_RSS_URL, {
    method: 'GET',
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      'User-Agent': REQUEST_USER_AGENT,
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`FDA Daily RSS returned HTTP ${response.status}`);
  }

  if (typeof response.text !== 'function') {
    throw new Error('FDA Daily RSS response does not support text()');
  }

  const xml = await response.text();
  if (!xml || !xml.includes('<item')) {
    return [];
  }

  return parseFDADailyRss(xml);
}

function computeNewestLastUpdated(recalls: RecallFeedItem[], fallback: string | null): string | null {
  let newestMs = fallback ? Date.parse(`${fallback}T00:00:00Z`) : 0;
  if (Number.isNaN(newestMs)) newestMs = 0;

  for (const item of recalls) {
    const ms = parseDisplayDateToUtcMs(item.date);
    if (ms > newestMs) {
      newestMs = ms;
    }
  }

  if (newestMs > 0) {
    return toIsoDate(new Date(newestMs));
  }
  return fallback;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rawLimit = Number(req.query?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(25, Math.floor(rawLimit))) : 15;
  const forceRefresh = String(req.query?.refresh || '') === '1';

  const now = Date.now();
  const cached = serverCache.get(limit);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
    }
    return res.status(200).json({
      recalls: cached.recalls,
      lastUpdated: cached.lastUpdated,
      source: cached.source,
      cached: true,
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const [dailyResult, weeklyResult] = await Promise.allSettled([
      fetchFdaDailyRss(controller.signal),
      fetchOpenFdaEnforcement(limit, controller.signal),
    ]);

    const dailyItems = dailyResult.status === 'fulfilled' ? dailyResult.value : [];
    const weeklyItems = weeklyResult.status === 'fulfilled' ? weeklyResult.value.recalls : [];
    const weeklyLastUpdated =
      weeklyResult.status === 'fulfilled' ? weeklyResult.value.lastUpdated : null;

    if (dailyResult.status === 'rejected') {
      console.warn('[api/recalls] FDA Daily RSS fetch failed:', dailyResult.reason?.message || dailyResult.reason);
    }
    if (weeklyResult.status === 'rejected') {
      console.warn('[api/recalls] OpenFDA Enforcement fetch failed:', weeklyResult.reason?.message || weeklyResult.reason);
    }

    if (dailyResult.status === 'rejected' && weeklyResult.status === 'rejected') {
      throw new Error('Both FDA Daily RSS and OpenFDA Enforcement feeds failed');
    }

    const recalls = mergeAndSortRecalls(dailyItems, weeklyItems, limit);
    const hasDaily = dailyItems.length > 0;
    const hasWeekly = weeklyItems.length > 0;
    const source =
      hasDaily && hasWeekly
        ? 'fda-daily+openfda'
        : hasDaily
          ? 'fda-daily'
          : 'openfda';
    const lastUpdated = computeNewestLastUpdated(recalls, weeklyLastUpdated);

    serverCache.set(limit, {
      expiresAt: now + CACHE_TTL_MS,
      lastUpdated,
      source,
      recalls,
    });

    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
    }

    return res.status(200).json({
      recalls,
      lastUpdated,
      source,
      cached: false,
    });
  } catch (error: any) {
    console.error('[api/recalls] Recall feeds fetch failed:', error?.message || error);

    if (cached && cached.recalls.length > 0) {
      return res.status(200).json({
        recalls: cached.recalls,
        lastUpdated: cached.lastUpdated,
        source: 'fda-stale-cache',
        cached: true,
      });
    }

    return res.status(502).json({
      error: 'Unable to reach the FDA recall databases right now. Please try again shortly.',
      recalls: [],
    });
  } finally {
    clearTimeout(timeout);
  }
}
