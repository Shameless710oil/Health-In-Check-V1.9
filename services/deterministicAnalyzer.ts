import { KNOWLEDGE_BASE } from '../constants';
import {
  AnalysisReport,
  Hazard,
  KnowledgeBaseItem,
  NutrientBlocker,
  PositiveAttribute,
  Recall,
  RecallFeedItem,
  ScoreBreakdownItem,
  Substitution,
  UserProfile
} from '../types';
import { matchDrugInteractions } from './drugInteractionEngine';

const RECALL_STOPWORDS = new Set([
  'food',
  'water',
  'milk',
  'salt',
  'acid',
  'sugar',
  'natural',
  'organic',
  'product',
  'unknown',
  'with',
  'from',
  'pure',
  'fresh',
  'pack',
  'free'
]);

const WHOLE_FOOD_BENEFITS: Array<{ keywords: string[]; name: string; benefit: string; usda_category: string }> = [
  { keywords: ['olive oil', 'extra virgin olive'], name: 'Extra Virgin Olive Oil', benefit: 'Rich in monounsaturated oleic acid and anti-inflammatory polyphenols (oleocanthal).', usda_category: 'Healthy Lipid' },
  { keywords: ['avocado oil', 'avocado'], name: 'Avocado Oil', benefit: 'High-smoke-point monounsaturated fat free of industrial hexane seed extraction.', usda_category: 'Healthy Lipid' },
  { keywords: ['oats', 'rolled oats', 'whole grain', 'quinoa', 'chia', 'flax'], name: 'Whole Grain Fiber', benefit: 'Provides beta-glucan and soluble fiber supporting glycemic stability and lipid clearance.', usda_category: 'Whole Grain' },
  { keywords: ['whey', 'pea protein', 'egg', 'salmon', 'beef', 'chicken', 'sardine', 'lentil'], name: 'Bioavailable Protein', benefit: 'Supplies essential amino acids and leucine for muscle protein synthesis.', usda_category: 'Protein' },
  { keywords: ['blueberry', 'blueberries', 'strawberry', 'strawberries', 'raspberry', 'raspberries', 'cocoa', 'cacao', 'turmeric', 'ginger', 'spinach', 'kale', 'broccoli'], name: 'Polyphenol Antioxidants', benefit: 'Delivers phytonutrients that combat oxidative cellular stress.', usda_category: 'Phytonutrient' }
];

const NOVA_4_MARKERS: string[] = [
  'red 40',
  'red 3',
  'red no 40',
  'red no 3',
  'yellow 5',
  'yellow 6',
  'yellow no 5',
  'yellow no 6',
  'blue 1',
  'blue 2',
  'blue no 1',
  'blue no 2',
  'green 3',
  'green no 3',
  'fd&c',
  'allura red',
  'tartrazine',
  'erythrosine',
  'titanium dioxide',
  'caramel color',
  'high fructose corn syrup',
  'hfcs',
  'corn syrup',
  'corn syrup solids',
  'glucose syrup',
  'invert sugar',
  'maltodextrin',
  'dextrose',
  'aspartame',
  'sucralose',
  'saccharin',
  'acesulfame',
  'neotame',
  'erythritol',
  'sorbitol',
  'maltitol',
  'xylitol',
  'polydextrose',
  'polysorbate',
  'carboxymethylcellulose',
  'cellulose gum',
  'carrageenan',
  'datem',
  'mono and diglycerides',
  'monoglycerides',
  'diglycerides',
  'stearoyl lactylate',
  'xanthan gum',
  'guar gum',
  'gellan gum',
  'locust bean gum',
  'soy lecithin',
  'sunflower lecithin',
  'modified food starch',
  'modified corn starch',
  'modified cornstarch',
  'modified starch',
  'natural flavor',
  'natural flavors',
  'natural flavoring',
  'artificial flavor',
  'artificial flavors',
  'artificial flavoring',
  'monosodium glutamate',
  'msg',
  'yeast extract',
  'autolyzed yeast',
  'hydrolyzed vegetable protein',
  'hydrolyzed soy protein',
  'disodium inosinate',
  'disodium guanylate',
  'protein isolate',
  'whey protein isolate',
  'soy protein isolate',
  'pea protein isolate',
  'sodium caseinate',
  'textured vegetable protein',
  'vital wheat gluten',
  'canola oil',
  'soybean oil',
  'vegetable oil',
  'corn oil',
  'cottonseed oil',
  'safflower oil',
  'sunflower oil',
  'palm oil',
  'palm kernel oil',
  'partially hydrogenated',
  'interesterified',
  'shortening',
  'margarine',
  'potassium bromate',
  'azodicarbonamide',
  'brominated vegetable oil',
  'bvo',
  'bha',
  'bht',
  'tbhq',
  'propylparaben',
  'sodium benzoate',
  'potassium sorbate',
  'calcium propionate',
  'sodium nitrite',
  'sodium nitrate',
  'sulfite',
  'metabisulfite',
  'sulfur dioxide',
  'phosphoric acid',
  'pyrophosphate',
  'tripolyphosphate',
  'aluminum phosphate',
  'propylene glycol',
  'silicon dioxide',
  'citric acid',
  'bleached flour',
  'enriched bleached'
];

const NOVA_2_CULINARY_INGREDIENTS = new Set([
  'olive oil',
  'extra virgin olive oil',
  'avocado oil',
  'coconut oil',
  'butter',
  'unsalted butter',
  'salted butter',
  'grass fed butter',
  'ghee',
  'lard',
  'tallow',
  'salt',
  'sea salt',
  'kosher salt',
  'himalayan salt',
  'sugar',
  'cane sugar',
  'organic cane sugar',
  'brown sugar',
  'coconut sugar',
  'honey',
  'raw honey',
  'maple syrup',
  'pure maple syrup',
  'molasses',
  'vinegar',
  'apple cider vinegar',
  'balsamic vinegar',
  'white vinegar',
  'cornstarch',
  'arrowroot',
  'tapioca starch',
  'baking soda'
]);

const NOVA_3_PROCESSING_MARKERS = [
  'salt',
  'sea salt',
  'kosher salt',
  'sugar',
  'cane sugar',
  'brown sugar',
  'honey',
  'maple syrup',
  'olive oil',
  'avocado oil',
  'coconut oil',
  'butter',
  'vinegar',
  'brine',
  'yeast',
  'sourdough',
  'cultures',
  'cheese cultures',
  'rennet',
  'enzymes',
  'pectin',
  'baking powder',
  'baking soda',
  'smoked',
  'pickled',
  'cured',
  'salted',
  'roasted',
  'canned',
  'fermented',
  'cheese',
  'tofu'
];

const AVOID_SYNONYMS: Record<string, string[]> = {
  dairy: ['dairy', 'milk', 'butter', 'ghee', 'cheese', 'whey', 'casein', 'yogurt', 'cream'],
  milk: ['milk', 'dairy', 'butter', 'ghee', 'cheese', 'whey', 'casein', 'yogurt', 'cream'],
  lactose: ['milk', 'dairy', 'butter', 'cheese', 'whey', 'yogurt', 'cream'],
  nuts: ['nut', 'almond', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut', 'macadamia', 'coconut'],
  'tree nuts': ['almond', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut', 'macadamia', 'coconut'],
  peanuts: ['peanut', 'peanuts'],
  soy: ['soy', 'soybean', 'tofu', 'edamame', 'tempeh'],
  gluten: ['gluten', 'wheat', 'barley', 'rye', 'spelt'],
  wheat: ['wheat', 'gluten', 'flour'],
  coconut: ['coconut'],
  honey: ['honey'],
  avocado: ['avocado'],
  olive: ['olive'],
  beet: ['beet', 'beets'],
  turmeric: ['turmeric', 'curcumin'],
  spirulina: ['spirulina']
};

function normalizeText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[-_/()[\],.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(str: string): string {
  return str
    .split(' ')
    .filter(Boolean)
    .map(w => (/^(bha|bht|bvo|tbhq|hfcs|datem|msg|cmc|iv)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

function containsWholeTerm(normalizedBlob: string, rawTerm: string): boolean {
  const c = normalizeText(rawTerm);
  if (!c) return false;
  const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i');
  return regex.test(normalizedBlob);
}

function getDisambiguatedBlob(fullBlob: string, canonicalKey: string): string {
  if (canonicalKey === 'refined seed oils') {
    return fullBlob
      .replace(/\bbrominated vegetable oil\b/g, '')
      .replace(/\b(?:partially hydrogenated|interesterified)\s+(?:vegetable|soybean|cottonseed|canola|corn|safflower|sunflower)\s+oil\b/g, '');
  }
  if (canonicalKey === 'refined palm oil') {
    return fullBlob.replace(/\b(?:partially hydrogenated|interesterified)\s+palm\s+oil\b/g, '');
  }
  if (canonicalKey === 'corn syrup solids') {
    return fullBlob.replace(/\bhigh fructose corn syrup\b/g, '');
  }
  if (canonicalKey === 'mono and diglycerides') {
    return fullBlob.replace(/\bdiacetyl tartaric acid esters of mono and diglycerides\b/g, '');
  }
  return fullBlob;
}

function buildHazardFromKb(key: string, item: KnowledgeBaseItem): Hazard {
  return {
    name: titleCase(key),
    risk_level: item.risk_level,
    function: item.function || item.origin || 'Food Additive',
    health_impact: item.origin ? `${item.origin} ${item.health_impact}` : item.health_impact,
    regulatory_status: item.regulatory_status || '🇺🇸 USA: Legal | Global: Varies',
    verdict: item.verdict,
    citation_source: item.citation_source || 'Peer-Reviewed Toxicology Registry',
    citation_url: item.citation_url || ''
  };
}

export function matchKnowledgeBase(ingredients: string[]): { hazards: Hazard[]; blockers: NutrientBlocker[] } {
  const normalizedList = (ingredients || []).map(normalizeText).filter(Boolean);
  const fullBlob = normalizedList.join(' ');
  const hazards: Hazard[] = [];
  const seenKeys = new Set<string>();

  const tables: Array<Record<string, KnowledgeBaseItem>> = [
    KNOWLEDGE_BASE.hazardous_additives,
    KNOWLEDGE_BASE.deceptive_ingredients
  ];

  const allCanonicalKeys = new Set<string>();
  for (const table of tables) {
    for (const key of Object.keys(table)) {
      allCanonicalKeys.add(normalizeText(key));
    }
  }

  // Pass 1: exact canonical key matches (gives dedicated entries priority over legacy aliases)
  for (const table of tables) {
    for (const [key, item] of Object.entries(table)) {
      if (seenKeys.has(key)) continue;
      const targetBlob = getDisambiguatedBlob(fullBlob, key);
      if (containsWholeTerm(targetBlob, key)) {
        seenKeys.add(key);
        hazards.push(buildHazardFromKb(key, item));
      }
    }
  }

  // Pass 2: alias matches (skip aliases that are canonical keys of dedicated entries or already claimed)
  for (const table of tables) {
    for (const [key, item] of Object.entries(table)) {
      if (seenKeys.has(key)) continue;
      const targetBlob = getDisambiguatedBlob(fullBlob, key);
      const aliases = item.aliases || [];
      const matchedAlias = aliases.some(rawAlias => {
        const normAlias = normalizeText(rawAlias);
        if (!normAlias) return false;
        if (allCanonicalKeys.has(normAlias) && normAlias !== normalizeText(key)) {
          return false;
        }
        if (key === 'sodium nitrite' && normAlias === 'e251') {
          return false;
        }
        return containsWholeTerm(targetBlob, normAlias);
      });
      if (matchedAlias) {
        seenKeys.add(key);
        hazards.push(buildHazardFromKb(key, item));
      }
    }
  }

  const blockers: NutrientBlocker[] = [];
  for (const blocker of KNOWLEDGE_BASE.nutrient_blockers) {
    const [first, second] = blocker.pair;
    const hasFirst = containsWholeTerm(fullBlob, first);
    const hasSecond = containsWholeTerm(fullBlob, second);
    if (hasFirst && hasSecond) {
      blockers.push(blocker);
    }
  }

  return { hazards, blockers };
}

/**
 * Classifies a food product into NOVA Processing Groups 1–4:
 * - Group 1: Unprocessed or minimally processed whole foods
 * - Group 2: Processed culinary ingredients (oils, butter, honey, salt, sugar, vinegar)
 * - Group 3: Processed foods (whole foods combined with simple culinary ingredients)
 * - Group 4: Ultra-processed industrial formulations (synthetic dyes, emulsifiers, sweeteners, HFCS, flavorings, isolates, refined seed oils)
 */
export function estimateNovaGroup(ingredients: string[], hazards: Hazard[]): 1 | 2 | 3 | 4 {
  const normalizedItems = (ingredients || []).map(normalizeText).filter(Boolean);
  const fullBlob = normalizedItems.join(' ');

  if (Array.isArray(hazards) && hazards.length > 0) {
    const hasUltraProcessedHazard = hazards.some(h => {
      const level = String(h.risk_level || '').toUpperCase();
      const name = normalizeText(h.name || '');
      if (level.includes('CRITICAL') || level.includes('HIGH') || level.includes('MODERATE') || level.includes('UNKNOWN')) {
        return true;
      }
      return NOVA_4_MARKERS.some(marker => containsWholeTerm(name, marker));
    });
    if (hasUltraProcessedHazard) {
      return 4;
    }
  }

  if (fullBlob && NOVA_4_MARKERS.some(marker => containsWholeTerm(fullBlob, marker))) {
    return 4;
  }

  if (normalizedItems.length === 0) {
    return 1;
  }

  // Group 2: standalone culinary extraction ingredients (1-2 items, all culinary)
  if (
    normalizedItems.length <= 2 &&
    normalizedItems.every(item => {
      const stripped = item.replace(/^(organic|pure|raw|unrefined|cold pressed|extra virgin|virgin|unsalted|salted|grass fed)\s+/g, '').trim();
      return NOVA_2_CULINARY_INGREDIENTS.has(item) || NOVA_2_CULINARY_INGREDIENTS.has(stripped);
    })
  ) {
    return 2;
  }

  // Group 3: whole foods combined with culinary processing ingredients / fermentation / curing
  const hasGroup3Marker = NOVA_3_PROCESSING_MARKERS.some(marker => containsWholeTerm(fullBlob, marker));
  if (hasGroup3Marker) {
    return 3;
  }

  return 1;
}

export function matchUserAllergies(ingredients: string[], allergiesCsv?: string): string[] {
  if (!allergiesCsv || !allergiesCsv.trim() || allergiesCsv.trim().toLowerCase() === 'none') {
    return [];
  }
  const fullBlob = (ingredients || []).map(normalizeText).join(' ');
  if (!fullBlob) return [];

  const declaredAllergens = allergiesCsv
    .split(/[,;\n]+/)
    .map(a => normalizeText(a))
    .filter(a => a && a !== 'none');

  const warnings: string[] = [];
  for (const allergen of declaredAllergens) {
    const singular = allergen.endsWith('s') && allergen.length > 4 ? allergen.slice(0, -1) : allergen;
    const escaped = singular.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\s)${escaped}s?(?:$|\\s)`, 'i');
    if (regex.test(fullBlob)) {
      warnings.push(`Contains declared allergen: ${titleCase(allergen)}`);
    }
  }
  return warnings;
}

export function matchRealRecalls(
  productName: string | undefined,
  ingredients: string[],
  recallFeed: RecallFeedItem[]
): Recall[] {
  if (!Array.isArray(recallFeed) || recallFeed.length === 0) return [];
  const normProduct = normalizeText(productName || '');
  const productTokens = normProduct
    .split(' ')
    .filter(tok => tok.length >= 4 && !RECALL_STOPWORDS.has(tok));

  // Require at least 2 meaningful product tokens (or a >= 7 char distinctive token) to prevent false positives on generic words
  if (productTokens.length === 0) return [];

  const matched: Recall[] = [];
  for (const item of recallFeed) {
    const haystack = normalizeText(`${item.brand_names || ''} ${item.description || ''} ${item.hazard || ''}`);
    if (!haystack) continue;

    const matchingTokens = productTokens.filter(tok => haystack.includes(tok));
    const isStrongMatch =
      (productTokens.length >= 2 && matchingTokens.length >= 2) ||
      (productTokens.length === 1 && productTokens[0].length >= 7 && matchingTokens.length === 1);

    if (isStrongMatch) {
      matched.push({
        reason: item.hazard || 'FDA Enforcement Recall',
        date: item.date || 'Recent',
        description: `${item.brand_names ? item.brand_names + ': ' : ''}${item.description} (${item.action_required})`,
        source: 'Official OpenFDA Enforcement Registry'
      });
    }
  }
  return matched;
}

function buildAvoidTermList(userProfile?: UserProfile): string[] {
  const combined = [userProfile?.allergies || '', userProfile?.dislikedFoods || '']
    .join(',')
    .split(/[,;\n]+/)
    .map(normalizeText)
    .filter(term => term && term !== 'none' && term !== 'n a' && term !== 'na');

  const expanded = new Set<string>();
  for (const term of combined) {
    expanded.add(term);
    if (term.endsWith('s') && term.length > 4) {
      expanded.add(term.slice(0, -1));
    }
    const synonyms = AVOID_SYNONYMS[term];
    if (synonyms) {
      synonyms.forEach(s => expanded.add(s));
    }
    for (const token of term.split(' ')) {
      if (token.length >= 4 && !RECALL_STOPWORDS.has(token)) {
        expanded.add(token);
        if (token.endsWith('s') && token.length > 4) {
          expanded.add(token.slice(0, -1));
        }
      }
    }
  }
  return Array.from(expanded);
}

function substitutionViolatesAvoidList(sub: Substitution, avoidTerms: string[]): boolean {
  if (avoidTerms.length === 0) return false;
  const subText = normalizeText(`${sub.name} ${sub.reason} ${sub.brand_example || ''}`);
  return avoidTerms.some(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s)${escaped}s?(?:$|\\s)`, 'i').test(subText);
  });
}

function pickSafeSubstitution(candidates: Substitution[], avoidTerms: string[]): Substitution | null {
  for (const candidate of candidates) {
    if (!substitutionViolatesAvoidList(candidate, avoidTerms)) {
      return candidate;
    }
  }
  return null;
}

export function buildDeterministicReport(params: {
  ingredients: string[];
  productName?: string;
  userProfile?: UserProfile;
  recallFeed?: RecallFeedItem[];
}): AnalysisReport {
  const ingredients = Array.isArray(params.ingredients) ? params.ingredients : [];
  const productName = params.productName?.trim() || 'Scanned Food Product';
  const { hazards, blockers } = matchKnowledgeBase(ingredients);
  const allergyWarnings = matchUserAllergies(ingredients, params.userProfile?.allergies);
  const drugInteractions = matchDrugInteractions(ingredients, params.userProfile?.medications);
  const recalls = matchRealRecalls(productName, ingredients, params.recallFeed || []);
  const novaGroup = estimateNovaGroup(ingredients, hazards);

  const fullBlob = ingredients.map(normalizeText).join(' ');
  const positives: PositiveAttribute[] = [];
  for (const wf of WHOLE_FOOD_BENEFITS) {
    if (wf.keywords.some(kw => fullBlob.includes(kw))) {
      positives.push({
        name: wf.name,
        benefit: wf.benefit,
        usda_category: wf.usda_category
      });
    }
  }

  let score = 95;
  const scoreBreakdown: ScoreBreakdownItem[] = [];

  for (const h of hazards) {
    const level = h.risk_level.toUpperCase();
    let delta = -6;
    if (level.includes('CRITICAL')) delta = -28;
    else if (level.includes('HIGH')) delta = -18;
    else if (level.includes('MODERATE') && !level.includes('LOW')) delta = -12;
    score += delta;
    scoreBreakdown.push({
      label: h.name,
      delta,
      reason: `${h.risk_level} risk: ${h.verdict}`,
      category: 'hazard'
    });
  }

  if (recalls.length > 0) {
    score -= 35;
    scoreBreakdown.push({
      label: `Active FDA Recall (${recalls.length})`,
      delta: -35,
      reason: recalls[0].reason,
      category: 'recall'
    });
  }

  if (allergyWarnings.length > 0) {
    score -= 25;
    scoreBreakdown.push({
      label: `Declared Allergen Alert (${allergyWarnings.length})`,
      delta: -25,
      reason: allergyWarnings.join('; '),
      category: 'allergen'
    });
  }

  for (const interaction of drugInteractions) {
    if (interaction.severity === 'High') {
      score -= 15;
      scoreBreakdown.push({
        label: `${interaction.medication} × ${interaction.ingredient}`,
        delta: -15,
        reason: `High-severity medication interaction: ${interaction.effect}`,
        category: 'interaction'
      });
    } else if (interaction.severity === 'Moderate') {
      score -= 8;
      scoreBreakdown.push({
        label: `${interaction.medication} × ${interaction.ingredient}`,
        delta: -8,
        reason: `Moderate-severity medication interaction: ${interaction.effect}`,
        category: 'interaction'
      });
    }
  }

  if (hazards.length === 0 && positives.length > 0) {
    const targetScore = Math.min(98, score + positives.length * 2);
    const bonus = targetScore - score;
    if (bonus > 0) {
      score = targetScore;
      scoreBreakdown.push({
        label: 'Whole-Food Quality Bonus',
        delta: bonus,
        reason: `Clean label with ${positives.length} whole-food benefit(s) and zero flagged synthetic additives.`,
        category: 'positive'
      });
    }
  }

  if (scoreBreakdown.length === 0) {
    scoreBreakdown.push({
      label: `NOVA Group ${novaGroup} Clean Baseline`,
      delta: 0,
      reason: 'No flagged chemical hazards, allergens, recalls, or medication conflicts detected.',
      category: 'processing'
    });
  }

  const overallScore = Math.max(5, Math.min(100, Math.round(score)));

  const avoidTerms = buildAvoidTermList(params.userProfile);
  const substitutions: Substitution[] = [];

  if (hazards.some(h => /red 40|red 3|yellow 5|yellow 6|blue 1|blue 2|green 3|citrus red|titanium dioxide|caramel color/i.test(h.name))) {
    const sub = pickSafeSubstitution(
      [
        {
          name: 'Dye-Free Organic Equivalent (Beet & Berry Colored)',
          reason: 'Eliminates petroleum-derived synthetic dyes and nanoparticle whiteners.'
        },
        {
          name: 'Turmeric & Annatto Naturally Colored Option',
          reason: 'Replaces synthetic petroleum dyes with botanical pigments.'
        },
        {
          name: 'Uncolored Clean-Label Equivalent',
          reason: 'Avoids all cosmetic dyes and synthetic coloring agents.'
        }
      ],
      avoidTerms
    );
    if (sub) substitutions.push(sub);
  }

  if (hazards.some(h => /seed oils|palm oil|partially hydrogenated|interesterified|bha|bht|tbhq|propyl gallate/i.test(h.name))) {
    const sub = pickSafeSubstitution(
      [
        {
          name: '100% Extra Virgin Olive Oil Option',
          reason: 'Replaces refined industrial seed oils and synthetic lipid preservatives with cold-pressed monounsaturated fat.'
        },
        {
          name: 'Cold-Pressed Avocado Oil Option',
          reason: 'Eliminates hexane-extracted Omega-6 seed oils and chemical antioxidants.'
        },
        {
          name: 'Grass-Fed Butter or Ghee Option',
          reason: 'Uses stable whole-food saturated/monounsaturated fat instead of industrial oils.'
        },
        {
          name: 'Cold-Pressed Virgin Coconut Oil Option',
          reason: 'Replaces chemically refined oils with heat-stable unrefined fat.'
        },
        {
          name: 'Oil-Free Whole-Food Equivalent',
          reason: 'Avoids industrial seed oils and synthetic fat preservatives altogether.'
        }
      ],
      avoidTerms
    );
    if (sub) substitutions.push(sub);
  }

  if (hazards.some(h => /high fructose corn syrup|corn syrup solids|maltodextrin|dextrose|invert sugar|acesulfame|aspartame|sucralose|saccharin|neotame|erythritol|sorbitol/i.test(h.name))) {
    const sub = pickSafeSubstitution(
      [
        {
          name: 'Pure Monk Fruit or Whole Fruit Sweetened Option',
          reason: 'Avoids rapid hepatic lipogenesis, artificial sweeteners, and high-glycemic starch spikes.'
        },
        {
          name: '100% Pure Maple Syrup Sweetened Option',
          reason: 'Replaces industrial corn syrups and synthetic sweeteners with minimally processed sweetness.'
        },
        {
          name: 'Raw Organic Honey Sweetened Option',
          reason: 'Replaces refined syrups and artificial sweeteners with natural unrefined sweetness.'
        },
        {
          name: 'Unsweetened Clean-Label Equivalent',
          reason: 'Eliminates industrial syrups, high-glycemic fillers, and synthetic sweeteners.'
        }
      ],
      avoidTerms
    );
    if (sub) substitutions.push(sub);
  }

  if (hazards.some(h => /sodium nitrite|sodium nitrate|sodium erythorbate/i.test(h.name))) {
    const sub = pickSafeSubstitution(
      [
        {
          name: 'Uncured Pasture-Raised Meat (No Added Nitrites/Nitrates)',
          reason: 'Avoids synthetic nitrite curing salts linked to N-nitrosamine formation.'
        }
      ],
      avoidTerms
    );
    if (sub) substitutions.push(sub);
  }

  if (hazards.some(h => /polysorbate|carboxymethylcellulose|carrageenan|datem|mono and diglycerides|stearoyl lactylate|xanthan gum|guar gum/i.test(h.name))) {
    const sub = pickSafeSubstitution(
      [
        {
          name: 'Short-Ingredient Clean-Label Equivalent (No Gums or Emulsifiers)',
          reason: 'Protects intestinal mucus barrier and gut microbiome diversity by removing synthetic emulsifiers.'
        }
      ],
      avoidTerms
    );
    if (sub) substitutions.push(sub);
  }

  const summaryParts: string[] = [];
  if (hazards.length === 0 && recalls.length === 0 && drugInteractions.length === 0) {
    summaryParts.push(
      `Clean label profile detected for ${productName} (NOVA Group ${novaGroup}) with zero flagged synthetic additives in the @food.chem.intel database.`
    );
  } else {
    const flags: string[] = [];
    if (hazards.length > 0) flags.push(`${hazards.length} chemical additive(s)`);
    if (drugInteractions.length > 0) flags.push(`${drugInteractions.length} medication-food interaction(s)`);
    if (recalls.length > 0) flags.push(`${recalls.length} active FDA recall match(es)`);
    summaryParts.push(
      `Flagged ${flags.join(', ')} in ${productName} (NOVA Group ${novaGroup}). Review regulatory citations below.`
    );
  }

  return {
    timestamp: Date.now(),
    product_name: productName,
    nova_group: novaGroup,
    score_breakdown: scoreBreakdown,
    ingredients_detected: ingredients,
    hazards,
    positives,
    blockers,
    substitutions,
    recalls,
    allergy_warnings: allergyWarnings,
    drug_interactions: drugInteractions,
    exercise_tip: 'A 10-minute post-meal brisk walk improves GLUT4 glucose disposal and reduces postprandial glycemic excursions.',
    summary: summaryParts.join(' '),
    overall_score: overallScore
  };
}

