import type { BarcodeProductInfo } from '../types';

const OPEN_FOOD_FACTS_API_BASE = 'https://world.openfoodfacts.org/api/v2/product';
const USER_AGENT = 'Health-In-Check/2.0 (https://health-in-check-v1-9.vercel.app)';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 8000;
const CACHE_CONTROL_HEADER = 'public, s-maxage=3600, stale-while-revalidate=86400';

interface OpenFoodFactsIngredient {
  id?: string;
  text?: string;
}

interface OpenFoodFactsProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  generic_name_en?: string;
  brands?: string;
  ingredients_text?: string;
  ingredients_text_en?: string;
  ingredients?: OpenFoodFactsIngredient[];
  nova_group?: number | string;
  nutriscore_grade?: string;
  nutrition_grades?: string;
  image_front_small_url?: string;
  image_front_url?: string;
  image_url?: string;
}

interface OpenFoodFactsResponse {
  code?: string;
  status?: number;
  status_verbose?: string;
  product?: OpenFoodFactsProduct;
}

interface CacheEntry {
  expiresAt: number;
  product: BarcodeProductInfo;
}

const serverCache = new Map<string, CacheEntry>();

export function clearServerBarcodeCache(): void {
  serverCache.clear();
}

export function getServerBarcodeCacheSize(): number {
  return serverCache.size;
}

export function normalizeBarcode(raw: string): string {
  return String(raw || '').replace(/[\s-]+/g, '').trim();
}

export function isValidBarcode(raw: string): boolean {
  const normalized = normalizeBarcode(raw);
  return /^\d{8,14}$/.test(normalized);
}

function cleanIngredientToken(token: string): string {
  return token
    .replace(/^ingredients\s*:\s*/i, '')
    .replace(/^(?:contains\s+(?:less\s+than\s+)?\d+(?:\.\d+)?%\s+or\s+less\s+of|less\s+than\s+\d+(?:\.\d+)?%\s+of)\s*:?\s*/i, '')
    .replace(/^[\s•·\-*]+/, '')
    .replace(/[\s.,;:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseIngredientsText(raw: string): string[] {
  const input = String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\*/g, '')
    .replace(/^\s*ingredients\s*:\s*/i, '')
    .replace(
      /(?:\.\s+|\s+)(?:contains\s+(?:less\s+than\s+)?\d+(?:\.\d+)?%\s+or\s+less\s+of|less\s+than\s+\d+(?:\.\d+)?%\s+of)\s*:?\s*/gi,
      ', '
    )
    .trim();

  if (!input) return [];

  const tokens: string[] = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') {
      parenDepth += 1;
      current += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
    } else if (ch === '[') {
      bracketDepth += 1;
      current += ch;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += ch;
    } else if ((ch === ',' || ch === ';') && parenDepth === 0 && bracketDepth === 0) {
      tokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) {
    tokens.push(current);
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawToken of tokens) {
    const cleaned = cleanIngredientToken(rawToken);
    if (!cleaned || /^[\d.%\s]+$/.test(cleaned)) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(cleaned);
  }

  return result;
}

function extractIngredientsFromArray(items?: OpenFoodFactsIngredient[]): string[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const rawText = typeof item?.text === 'string' ? item.text : '';
    const cleaned = cleanIngredientToken(rawText.replace(/_([^_]+)_/g, '$1').replace(/_/g, ' '));
    if (!cleaned || /^[\d.%\s]+$/.test(cleaned)) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(cleaned);
  }

  return result;
}

function parseNovaGroup(value: unknown): 1 | 2 | 3 | 4 | undefined {
  const num = Number(value);
  if (num === 1 || num === 2 || num === 3 || num === 4) {
    return num;
  }
  return undefined;
}

function parseNutriScore(product: OpenFoodFactsProduct): string | undefined {
  const raw = String(product.nutriscore_grade || product.nutrition_grades || '').trim();
  if (/^[a-e]$/i.test(raw)) {
    return raw.toUpperCase();
  }
  return undefined;
}

function parseImageUrl(product: OpenFoodFactsProduct): string | undefined {
  const candidate = product.image_front_small_url || product.image_front_url || product.image_url;
  if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
    return candidate.trim();
  }
  return undefined;
}

export function mapOpenFoodFactsProduct(
  barcode: string,
  product: OpenFoodFactsProduct
): BarcodeProductInfo | null {
  const rawIngredientsText = String(product.ingredients_text_en || product.ingredients_text || '').trim();
  let ingredients = parseIngredientsText(rawIngredientsText);
  if (ingredients.length === 0) {
    ingredients = extractIngredientsFromArray(product.ingredients);
  }
  if (ingredients.length === 0) {
    return null;
  }

  const brand = String(product.brands || '').trim() || undefined;
  const productName =
    String(
      product.product_name_en ||
        product.product_name ||
        product.generic_name_en ||
        product.generic_name ||
        ''
    ).trim() || (brand ? `${brand} Product` : `Product ${barcode}`);

  const info: BarcodeProductInfo = {
    barcode,
    productName,
    ingredients,
    source: 'openfoodfacts',
  };

  if (brand) info.brand = brand;
  if (rawIngredientsText) info.rawIngredientsText = rawIngredientsText;
  const novaGroup = parseNovaGroup(product.nova_group);
  if (novaGroup) info.novaGroup = novaGroup;
  const nutriScore = parseNutriScore(product);
  if (nutriScore) info.nutriScore = nutriScore;
  const imageUrl = parseImageUrl(product);
  if (imageUrl) info.imageUrl = imageUrl;

  return info;
}

function setCacheEntry(code: string, product: BarcodeProductInfo, now: number): void {
  if (serverCache.has(code)) {
    serverCache.delete(code);
  }

  if (serverCache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, entry] of serverCache.entries()) {
      if (entry.expiresAt <= now) {
        serverCache.delete(key);
      }
    }
  }

  while (serverCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = serverCache.keys().next().value;
    if (oldestKey === undefined) break;
    serverCache.delete(oldestKey);
  }

  serverCache.set(code, {
    expiresAt: now + CACHE_TTL_MS,
    product,
  });
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rawCodeParam = Array.isArray(req.query?.code) ? req.query.code[0] : req.query?.code;
  const normalizedCode = normalizeBarcode(String(rawCodeParam || ''));

  if (!isValidBarcode(normalizedCode)) {
    return res.status(400).json({
      error: 'Please enter a valid 8–14 digit UPC or EAN barcode.',
    });
  }

  const now = Date.now();
  const cached = serverCache.get(normalizedCode);
  if (cached && cached.expiresAt > now) {
    // Refresh LRU position
    serverCache.delete(normalizedCode);
    serverCache.set(normalizedCode, cached);
    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
    }
    return res.status(200).json({
      product: cached.product,
      cached: true,
    });
  }

  const url = `${OPEN_FOOD_FACTS_API_BASE}/${encodeURIComponent(normalizedCode)}.json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      return res.status(404).json({
        error:
          'We could not find this barcode in Open Food Facts. Try snapping a photo of the ingredient label instead!',
      });
    }

    if (!response.ok) {
      throw new Error(`Open Food Facts returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as OpenFoodFactsResponse;
    if (data?.status === 0 || !data?.product) {
      return res.status(404).json({
        error:
          'We could not find this barcode in Open Food Facts. Try snapping a photo of the ingredient label instead!',
      });
    }

    const parsedProduct = mapOpenFoodFactsProduct(normalizedCode, data.product);
    if (!parsedProduct) {
      return res.status(404).json({
        error:
          'This product was found, but its ingredient list is missing in Open Food Facts. Snap a photo of the label instead!',
      });
    }

    setCacheEntry(normalizedCode, parsedProduct, now);

    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
    }

    return res.status(200).json({
      product: parsedProduct,
      cached: false,
    });
  } catch (error: any) {
    console.error('[api/barcode] Open Food Facts lookup failed:', error?.message || error);

    if (cached && cached.product) {
      if (typeof res.setHeader === 'function') {
        res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
      }
      return res.status(200).json({
        product: cached.product,
        cached: true,
      });
    }

    const isTimeout = error?.name === 'AbortError';
    return res.status(isTimeout ? 504 : 502).json({
      error: isTimeout
        ? 'Barcode lookup timed out. Try again or snap a photo of the ingredient label instead!'
        : 'Unable to reach Open Food Facts right now. Try snapping a photo of the ingredient label instead!',
    });
  } finally {
    clearTimeout(timeout);
  }
}
