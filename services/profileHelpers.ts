export const COMMON_ALLERGENS = [
  'Peanuts',
  'Tree Nuts',
  'Dairy',
  'Gluten',
  'Shellfish',
  'Soy',
  'Eggs',
  'Sesame'
] as const;

export const COMMON_DISLIKED_FOODS = [
  'Mushrooms',
  'Cilantro',
  'Olives',
  'Seafood',
  'Broccoli',
  'Onions',
  'Tomatoes',
  'Spicy Foods'
] as const;

export interface ParsedProfileItemList {
  isNone: boolean;
  items: string[];
}

export function parseProfileItemList(raw?: string): ParsedProfileItemList {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { isNone: false, items: [] };
  }
  if (trimmed.toLowerCase() === 'none') {
    return { isNone: true, items: [] };
  }

  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of trimmed.split(/[,;\n]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === 'none' || seen.has(key)) continue;
    seen.add(key);
    items.push(clean);
  }

  return { isNone: false, items };
}

export function serializeProfileItemList(items: string[], isNone: boolean): string {
  if (isNone) return 'None';
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of items) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (key === 'none' || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned.join(', ');
}

export function getFriendlyFirstName(username?: string): string | null {
  const trimmed = String(username || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'guest' || lower === 'user' || lower === 'system admin') {
    return null;
  }
  const first = trimmed.split(/\s+/)[0]?.trim();
  return first || null;
}
