import type { BarcodeProductInfo } from '../types';

const OPEN_FOOD_FACTS_API_BASE = 'https://world.openfoodfacts.org/api/v2/product';
const USER_AGENT = 'Health-In-Check/2.0 (https://health-in-check-v1-9.vercel.app)';
const FETCH_TIMEOUT_MS = 8000;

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

class DefinitiveBarcodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DefinitiveBarcodeError';
  }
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
    .replace(
      /^(?:contains\s+(?:less\s+than\s+)?\d+(?:\.\d+)?%\s+or\s+less\s+of|less\s+than\s+\d+(?:\.\d+)?%\s+of)\s*:?\s*/i,
      ''
    )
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

function mapOpenFoodFactsProduct(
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

  const novaNum = Number(product.nova_group);
  if (novaNum === 1 || novaNum === 2 || novaNum === 3 || novaNum === 4) {
    info.novaGroup = novaNum;
  }

  const rawNutri = String(product.nutriscore_grade || product.nutrition_grades || '').trim();
  if (/^[a-e]$/i.test(rawNutri)) {
    info.nutriScore = rawNutri.toUpperCase();
  }

  const imageCandidate = product.image_front_small_url || product.image_front_url || product.image_url;
  if (typeof imageCandidate === 'string' && /^https?:\/\//i.test(imageCandidate.trim())) {
    info.imageUrl = imageCandidate.trim();
  }

  return info;
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function lookupViaProxy(
  normalizedCode: string,
  fetchFn: typeof fetch
): Promise<BarcodeProductInfo | null> {
  const response = await fetchWithTimeout(
    fetchFn,
    `/api/barcode?code=${encodeURIComponent(normalizedCode)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );

  if (response.ok) {
    const data = await response.json();
    if (data?.product && Array.isArray(data.product.ingredients) && data.product.ingredients.length > 0) {
      return data.product as BarcodeProductInfo;
    }
    return null;
  }

  if (response.status === 400 || response.status === 404) {
    let errorMessage: string | null = null;
    try {
      const errData = await response.json();
      if (typeof errData?.error === 'string' && errData.error.trim()) {
        errorMessage = errData.error.trim();
      }
    } catch {
      // Non-JSON 404 (e.g. static server without /api/barcode) -> allow direct fallback
    }
    if (errorMessage) {
      throw new DefinitiveBarcodeError(errorMessage);
    }
  }

  return null;
}

async function lookupDirectOpenFoodFacts(
  normalizedCode: string,
  fetchFn: typeof fetch
): Promise<BarcodeProductInfo> {
  const url = `${OPEN_FOOD_FACTS_API_BASE}/${encodeURIComponent(normalizedCode)}.json`;
  const response = await fetchWithTimeout(fetchFn, url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
  });

  if (response.status === 404) {
    throw new Error(
      'We could not find this barcode in Open Food Facts. Try snapping a photo of the ingredient label instead!'
    );
  }

  if (!response.ok) {
    throw new Error(
      'Unable to reach Open Food Facts right now. Try snapping a photo of the ingredient label instead!'
    );
  }

  const data = (await response.json()) as OpenFoodFactsResponse;
  if (data?.status === 0 || !data?.product) {
    throw new Error(
      'We could not find this barcode in Open Food Facts. Try snapping a photo of the ingredient label instead!'
    );
  }

  const parsed = mapOpenFoodFactsProduct(normalizedCode, data.product);
  if (!parsed) {
    throw new Error(
      'This product was found, but its ingredient list is missing in Open Food Facts. Snap a photo of the label instead!'
    );
  }

  return parsed;
}

export async function lookupBarcode(
  rawCode: string,
  fetchFn?: typeof fetch
): Promise<BarcodeProductInfo> {
  const normalized = normalizeBarcode(rawCode);
  if (!isValidBarcode(normalized)) {
    throw new Error('Please enter a valid 8–14 digit UPC or EAN barcode.');
  }

  const activeFetch = fetchFn ?? fetch;

  try {
    const proxied = await lookupViaProxy(normalized, activeFetch);
    if (proxied) {
      return proxied;
    }
  } catch (error) {
    if (error instanceof DefinitiveBarcodeError) {
      throw new Error(error.message);
    }
    // Proxy unavailable in non-browser/test or static environments; fall through to direct Open Food Facts
  }

  try {
    return await lookupDirectOpenFoodFacts(normalized, activeFetch);
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new Error(
        'Barcode lookup timed out. Try again or snap a photo of the ingredient label instead!'
      );
    }
    throw error instanceof Error
      ? error
      : new Error(
          'Unable to look up this barcode right now. Try snapping a photo of the ingredient label instead!'
        );
  }
}
