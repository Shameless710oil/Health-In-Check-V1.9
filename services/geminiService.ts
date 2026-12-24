import { Type, Schema } from "@google/genai";
import {
  AnalysisReport,
  MealRecommendation,
  WorkoutRecommendation,
  UserProfile,
  DailyFoodLog,
  DayAnalysis,
  ParsedIngredients,
  ReportPeriod,
  PeriodReport,
  Hazard
} from "../types";
import { fetchRealRecalls } from "./recallService";
import { buildDeterministicReport } from "./deterministicAnalyzer";
import { getAccessToken } from "./authService";

export const TEXT_MODEL = "gemini-3-flash-preview";
export const PRO_MODEL = "gemini-3-flash-preview";

const logAgentAction = (step: string, data?: any) => {
  console.log(`%c[AGENT] %c${step}`, 'color: #22d3ee; font-weight: bold;', '', data || '');
};

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

type ClientActionType = 'SCAN' | 'SCAN_OCR' | 'SCAN_ANALYSIS' | 'GENERATE' | 'GENERATE_ANALYSIS';

/**
 * Calls the secure Vercel Serverless Function to interface with Gemini, with exponential backoff.
 */
const callAIEndpoint = async (
  model: string,
  contents: any,
  config?: any,
  maxRetries = 3,
  actionType: ClientActionType = 'GENERATE'
) => {
  let attempt = 0;
  const token = await getAccessToken();

  while (attempt < maxRetries) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch('/api/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          contents,
          config,
          actionType
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const err: any = new Error(errorData.error || `Request failed (${response.status})`);
        err.status = response.status;
        if (errorData.code) err.code = errorData.code;

        // Never retry auth, beta gate, manual cutoff, or daily quota denials
        if (
          errorData.code === 'AUTH_REQUIRED' ||
          errorData.code === 'BETA_ACCESS_REQUIRED' ||
          errorData.code === 'ACCESS_PAUSED' ||
          errorData.code === 'DAILY_LIMIT_REACHED' ||
          (response.status >= 400 && response.status < 500 && response.status !== 429)
        ) {
          err.noRetry = true;
          throw err;
        }

        throw err;
      }

      const data = await response.json();
      return { text: data.text };
    } catch (error: any) {
      attempt++;
      console.warn(`[API] Attempt ${attempt} failed:`, error.message);

      if (attempt >= maxRetries || error.name === 'AbortError' || error.noRetry) {
        console.error("Secure AI Endpoint Call Failed completely:", error);
        throw error;
      }

      const backoffMs = Math.pow(2, attempt - 1) * 1000;
      console.log(`[API] Retrying in ${backoffMs}ms...`);
      await wait(backoffMs);
    }
  }
  throw new Error("Max retries reached");
};

// --- AGENT 1: OCR & Ingredient Extraction ---
export const runOCRAgent = async (imageBase64: string, localQrData: string | null): Promise<{ ingredients: string[], qrData?: string, productName?: string, usedOcr?: boolean }> => {
  if (localQrData) {
    try {
      const parsed = JSON.parse(localQrData);
      if (parsed && Array.isArray(parsed.ingredients)) {
        logAgentAction("Using Structured Ingredient Payload", {
          productName: parsed.productName,
          count: parsed.ingredients.length
        });
        return {
          productName: parsed.productName,
          ingredients: parsed.ingredients,
          qrData: undefined,
          usedOcr: false
        };
      }
    } catch {
      // Non-JSON QR string; proceed with image OCR
    }
  }

  logAgentAction("Starting Visual Cortex OCR", { hasQr: !!localQrData });
  const prompt = `
    STRICT LITERAL OCR ONLY:
    1. Read ONLY the exact ingredient words physically printed and legible in the "Ingredients:" section of this food package image.
    2. NEVER guess, infer, or assume typical ingredients from the product name, brand name, or front-of-package graphics.
    3. If no printed "Ingredients:" list is clearly visible and legible in the image, you MUST return an empty array: "ingredients": [].
    4. Identify the printed product name only if visible on the package (otherwise null), and decode any QR data if present (otherwise null).
  `;

  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      productName: { type: Type.STRING, nullable: true },
      qrData: { type: Type.STRING, nullable: true },
      ingredients: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ["ingredients"]
  };

  const response = await callAIEndpoint(
    TEXT_MODEL,
    {
      parts: [
        { inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
        { text: prompt }
      ]
    },
    { responseMimeType: "application/json", responseSchema: schema, temperature: 0.1 },
    3,
    'SCAN_OCR'
  );

  const result = JSON.parse(response.text || "{}");
  const cleanedIngredients = Array.isArray(result.ingredients)
    ? result.ingredients
        .map((item: unknown) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
        .filter((item: string) => item.length > 0)
    : [];

  if (cleanedIngredients.length === 0) {
    throw new Error(
      "No readable 'Ingredients:' list was found in this photo. Please point your camera directly at the printed Ingredients list on the label."
    );
  }

  logAgentAction("OCR Extraction Complete", { count: cleanedIngredients.length });
  return {
    productName: typeof result.productName === 'string' && result.productName.trim() ? result.productName.trim() : undefined,
    ingredients: cleanedIngredients,
    qrData: typeof result.qrData === 'string' && result.qrData.trim() ? result.qrData.trim() : undefined,
    usedOcr: true
  };
};

function normalizeGroundingText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[-_/()[\],.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHazardGroundedInIngredients(hazardName: string, extractedIngredients: string[]): boolean {
  const normalizedIngredients = (extractedIngredients || [])
    .map(normalizeGroundingText)
    .filter(Boolean)
    .join(' ');
  if (!normalizedIngredients) return false;

  const normalizedName = normalizeGroundingText(hazardName);
  if (!normalizedName) return false;

  const escapedName = normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:^|\\s)${escapedName}(?:$|\\s)`, 'i').test(normalizedIngredients)) {
    return true;
  }

  const tokens = normalizedName.split(' ').filter(tok => tok.length >= 4);
  return tokens.some(tok => normalizedIngredients.includes(tok));
}

const TRUSTED_CITATION_HOSTS = [
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'pmc.ncbi.nlm.nih.gov',
  'fda.gov',
  'www.fda.gov',
  'efsa.europa.eu',
  'www.efsa.europa.eu',
  'nih.gov',
  'www.nih.gov',
  'who.int',
  'www.who.int',
  'iarc.who.int',
  'cdc.gov',
  'www.cdc.gov',
  'usda.gov',
  'www.usda.gov',
  'ewg.org',
  'www.ewg.org'
];

export function resolveTrustedCitationUrl(hazardName: string, candidateUrl?: string): string {
  const cleaned = String(candidateUrl || '').trim();
  if (cleaned) {
    try {
      const parsed = new URL(cleaned);
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        TRUSTED_CITATION_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to deterministic NIH PubMed link
    }
  }
  const term = `${String(hazardName || 'food additive').trim()} food additive health`;
  return `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(term)}`;
}

function mergeHazardsWithDeterministic(
  aiHazards: Hazard[] | undefined,
  detHazards: Hazard[],
  extractedIngredients: string[]
): Hazard[] {
  const merged: Hazard[] = [];
  const detMap = new Map<string, Hazard>();
  for (const dh of detHazards) {
    detMap.set(dh.name.toLowerCase(), dh);
  }

  const seen = new Set<string>();
  for (const raw of aiHazards || []) {
    if (!raw || !raw.name) continue;
    const key = raw.name.toLowerCase();
    const matchedDet = detMap.get(key) || detHazards.find(d => key.includes(d.name.toLowerCase()) || d.name.toLowerCase().includes(key));
    if (matchedDet) {
      const detKey = matchedDet.name.toLowerCase();
      if (seen.has(detKey)) continue;
      seen.add(detKey);
      merged.push({
        name: matchedDet.name,
        risk_level: matchedDet.risk_level || raw.risk_level,
        function: matchedDet.function || raw.function || 'Food Additive',
        health_impact: raw.health_impact || matchedDet.health_impact,
        regulatory_status: matchedDet.regulatory_status || raw.regulatory_status,
        verdict: matchedDet.verdict || raw.verdict,
        citation_source: matchedDet.citation_source || raw.citation_source || 'NIH PubMed Toxicology Literature',
        citation_url: resolveTrustedCitationUrl(matchedDet.name, matchedDet.citation_url || raw.citation_url)
      });
    } else if (isHazardGroundedInIngredients(raw.name, extractedIngredients)) {
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({
        ...raw,
        function: raw.function || 'Food Additive / Processing Ingredient',
        regulatory_status: raw.regulatory_status || '🇺🇸 USA: Legal | Review scientific evidence',
        citation_source: raw.citation_source || 'NIH PubMed Toxicology Literature',
        citation_url: resolveTrustedCitationUrl(raw.name, raw.citation_url)
      });
    }
  }

  for (const dh of detHazards) {
    if (!seen.has(dh.name.toLowerCase())) {
      merged.push({
        ...dh,
        citation_source: dh.citation_source || 'NIH PubMed Toxicology Literature',
        citation_url: resolveTrustedCitationUrl(dh.name, dh.citation_url)
      });
    }
  }

  return merged;
}

// --- AGENT 2: Hybrid Deterministic + AI Toxicology Analysis Agent ---
export const runAnalysisAgent = async (
  ingredients: string[],
  qrData?: string,
  userProfile?: UserProfile,
  productName?: string,
  actionType: ClientActionType = 'SCAN'
): Promise<AnalysisReport> => {
  logAgentAction("Starting Deep Toxicology Analysis", { ingredients });

  // Step 1: Live OpenFDA Recall Feed + Deterministic Pre-Analysis (@food.chem.intel Knowledge Base)
  const liveRecalls = await fetchRealRecalls(20).catch(() => []);
  const deterministicReport = buildDeterministicReport({
    ingredients,
    productName,
    userProfile,
    recallFeed: liveRecalls
  });

  const prompt = `
    You are the @food.chem.intel // Health-In-Check Watchdog Engine.
    
    Orchestrate an evidence-based, easy-to-read food toxicology and nutrition report for these ingredients: ${JSON.stringify(ingredients)}.
    Context:
    - Product: ${productName || "Scanned Food Product"}
    - User Profile Goals: ${userProfile?.goal || "General Health"}
    - User Allergies: ${userProfile?.allergies || "None"}
    - User Medications: ${userProfile?.medications || "None"}
    - User Disliked Foods (NEVER suggest in substitutions): ${userProfile?.dislikedFoods || "None"}
    - Verified @food.chem.intel Database Matches: ${JSON.stringify(deterministicReport.hazards)}
    - Verified Live OpenFDA Recall Matches: ${JSON.stringify(deterministicReport.recalls)}

    Scoring Rubric (overall_score: integer 5 to 100):
    - Start at 100 for a clean, whole, minimally processed food.
    - Deduct 20-30 pts per Critical hazard (banned-abroad additives, synthetic petroleum dyes like Red 40/Yellow 5/6, BHA/BHT/TBHQ, Potassium Bromate, BVO, Titanium Dioxide).
    - Deduct 12-18 pts per High-concern ingredient (High Fructose Corn Syrup, partially hydrogenated/trans fats, artificial sweeteners, sodium nitrite/nitrate, ultra-processed refined starches).
    - Deduct 5-10 pts per Moderate-concern processing marker (refined seed oils like soybean/canola/corn oil, added sugar near the top of the list, carrageenan, synthetic emulsifiers/gums, vague "natural/artificial flavors", maltodextrin).
    - Deduct 35 pts if an active verified FDA recall applies; deduct 25 pts if it contains a declared user allergy; deduct 15 pts for a Moderate/High medication interaction.
    - Clamp final overall_score between 5 and 100.

    Rules:
    1. Use the Verified @food.chem.intel Database Matches as ground truth for hazards and regulatory status.
    2. Never fabricate or simulate FDA recalls — only report verified recalls from the provided OpenFDA list.
    3. Identify any additional concerning additives, refined sugars/oils, allergy warnings, drug-food interactions, nutrient blockers, genuine whole-food positives, and practical clean-label brand/food substitutions (strictly excluding user allergies and disliked foods).
    4. Write a clear, plain-English 2-3 sentence "summary" explaining WHY it received this score (naming the key ingredients that raised or lowered the score).
    5. ONLY report ingredients and hazards strictly present in the provided ingredients list. NEVER invent unprinted ingredients.
  `;

  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      product_name: { type: Type.STRING },
      ingredients_detected: { type: Type.ARRAY, items: { type: Type.STRING } },
      allergy_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      drug_interactions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            medication: { type: Type.STRING },
            ingredient: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ["High", "Moderate", "Low"] },
            effect: { type: Type.STRING },
            advice: { type: Type.STRING }
          }
        }
      },
      recalls: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            reason: { type: Type.STRING },
            date: { type: Type.STRING },
            description: { type: Type.STRING },
            source: { type: Type.STRING }
          }
        }
      },
      hazards: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            risk_level: { type: Type.STRING },
            function: { type: Type.STRING },
            regulatory_status: { type: Type.STRING },
            health_impact: { type: Type.STRING },
            verdict: { type: Type.STRING },
            citation_source: { type: Type.STRING },
            citation_url: { type: Type.STRING }
          }
        }
      },
      positives: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, benefit: { type: Type.STRING } } } },
      blockers: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { type: { type: Type.STRING }, mechanism: { type: Type.STRING } } } },
      substitutions: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, reason: { type: Type.STRING } } } },
      exercise_tip: { type: Type.STRING },
      summary: { type: Type.STRING },
      overall_score: { type: Type.INTEGER }
    },
    required: ["product_name", "hazards", "positives", "summary", "overall_score", "recalls"]
  };

  try {
    const response = await callAIEndpoint(
      PRO_MODEL,
      { text: prompt },
      { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
      1,
      actionType
    );

    const aiReport = JSON.parse(response.text || "{}");
    const mergedHazards = mergeHazardsWithDeterministic(aiReport.hazards, deterministicReport.hazards, ingredients);
    const mergedAllergies = Array.from(
      new Set([...(deterministicReport.allergy_warnings || []), ...(aiReport.allergy_warnings || [])])
    );

    const mergedDrugInteractions = (() => {
      const combined = [
        ...(deterministicReport.drug_interactions || []),
        ...(aiReport.drug_interactions || [])
      ];
      const seen = new Set<string>();
      return combined.filter((item) => {
        if (!item?.medication || !item?.ingredient) return false;
        const key = `${item.medication.toLowerCase()}::${item.ingredient.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    })();

    const finalReport: AnalysisReport = {
      timestamp: Date.now(),
      product_name: aiReport.product_name || deterministicReport.product_name,
      ingredients_detected: ingredients,
      hazards: mergedHazards,
      positives: aiReport.positives?.length ? aiReport.positives : deterministicReport.positives,
      blockers: deterministicReport.blockers.length ? deterministicReport.blockers : (aiReport.blockers || []),
      substitutions: aiReport.substitutions?.length ? aiReport.substitutions : deterministicReport.substitutions,
      // Strictly keep only verified real OpenFDA recalls — never AI-hallucinated recalls
      recalls: deterministicReport.recalls,
      allergy_warnings: mergedAllergies,
      drug_interactions: mergedDrugInteractions,
      nova_group: deterministicReport.nova_group,
      score_breakdown: deterministicReport.score_breakdown,
      exercise_tip: aiReport.exercise_tip || deterministicReport.exercise_tip,
      summary: aiReport.summary || deterministicReport.summary,
      overall_score: typeof aiReport.overall_score === 'number' ? aiReport.overall_score : deterministicReport.overall_score
    };

    logAgentAction("Toxicology Report Synthesized", { score: finalReport.overall_score });
    return finalReport;
  } catch (error: any) {
    if (
      error?.code === 'AUTH_REQUIRED' ||
      error?.code === 'BETA_ACCESS_REQUIRED' ||
      error?.code === 'ACCESS_PAUSED' ||
      error?.code === 'DAILY_LIMIT_REACHED'
    ) {
      throw error;
    }
    logAgentAction("AI Endpoint Unavailable — Returning Verified Deterministic Report", error);
    return deterministicReport;
  }
};

export const runMealAgent = async (profile: UserProfile): Promise<MealRecommendation> => {
  logAgentAction("Generating Nutritional Recommendation");
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      description: { type: Type.STRING },
      ingredients: { type: Type.ARRAY, items: { type: Type.STRING } },
      calories_approx: { type: Type.INTEGER },
      benefits: { type: Type.STRING }
    },
    required: ["name", "description", "ingredients", "calories_approx", "benefits"]
  };

  const prompt = `
    Suggest a clean-label, whole-food healthy meal for a Health-In-Check user.
    - User Goal: ${profile.goal || 'General Health'}
    - Activity Level: ${profile.activityLevel || 'Moderately Active'}
    - Allergies to STRICTLY EXCLUDE: ${profile.allergies || 'None'}
    - Disliked Foods to STRICTLY EXCLUDE (never include these or close derivatives): ${profile.dislikedFoods || 'None'}
    - Medications to keep in mind for food interactions: ${profile.medications || 'None'}

    Return JSON with:
    - name: appetizing meal name
    - description: 1-2 sentence description
    - ingredients: array of specific ingredients (none from allergies or disliked foods)
    - calories_approx: integer estimate
    - benefits: 1-2 sentence explanation of why this meal fits their goal
  `;

  const response = await callAIEndpoint(
    TEXT_MODEL,
    { text: prompt },
    { responseMimeType: "application/json", responseSchema: schema }
  );
  const parsed = JSON.parse(response.text || "{}");
  return {
    name: String(parsed.name || 'Balanced Whole-Food Bowl'),
    description: String(parsed.description || 'A nutrient-dense meal tailored to your preferences.'),
    ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients.map((i: unknown) => String(i)) : [],
    calories_approx: Number.isFinite(Number(parsed.calories_approx)) ? Math.round(Number(parsed.calories_approx)) : 450,
    benefits: String(parsed.benefits || 'Balanced macronutrients and whole-food micronutrients.')
  };
};

export const runFitnessAgent = async (profile: UserProfile): Promise<WorkoutRecommendation> => {
  logAgentAction("Design Workout Routine");
  const prompt = `
    Suggest a workout for a user with the goal: "${profile.goal}".
    Activity Level: ${profile.activityLevel}.
    
    Format as JSON. 
    For each exercise, provide:
    1. Name
    2. Reps/Duration
    3. Focus Area (e.g. Chest, Legs, Cardio)
    4. Instructions: An array of 3-4 short, simple strings explaining how to do the exercise for a beginner.
  `;
  
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      duration: { type: Type.STRING },
      difficulty: { type: Type.STRING },
      motivation: { type: Type.STRING },
      exercises: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            reps: { type: Type.STRING },
            focus_area: { type: Type.STRING },
            instructions: { type: Type.ARRAY, items: { type: Type.STRING } }
          }
        }
      }
    },
    required: ["title", "duration", "exercises"]
  };

  const response = await callAIEndpoint(
    TEXT_MODEL,
    { text: prompt },
    { responseMimeType: "application/json", responseSchema: schema }
  );
  return JSON.parse(response.text || "{}");
};

export function normalizeDayAnalysis(raw: any): DayAnalysis {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawMacros = source.macro_breakdown && typeof source.macro_breakdown === 'object' ? source.macro_breakdown : {};

  const normalizeText = (val: unknown): string => {
    if (typeof val === 'string') return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    return '';
  };

  const nutrients_received: { name: string; amount: string }[] = Array.isArray(source.nutrients_received)
    ? source.nutrients_received
        .map((item: any) => {
          if (typeof item === 'string') {
            const clean = item.trim();
            return clean ? { name: clean, amount: '' } : null;
          }
          if (item && typeof item === 'object') {
            const name = normalizeText(item.name || item.nutrient || item.title || item.label);
            const amount = normalizeText(item.amount || item.value || item.quantity || item.level || item.dosage);
            return name ? { name, amount } : null;
          }
          return null;
        })
        .filter((x): x is { name: string; amount: string } => Boolean(x))
    : [];

  const nutrients_missing: { name: string; importance: string }[] = Array.isArray(source.nutrients_missing)
    ? source.nutrients_missing
        .map((item: any) => {
          if (typeof item === 'string') {
            const clean = item.trim();
            return clean ? { name: clean, importance: '' } : null;
          }
          if (item && typeof item === 'object') {
            const name = normalizeText(item.name || item.nutrient || item.title || item.label);
            const importance = normalizeText(item.importance || item.reason || item.impact || item.description);
            return name ? { name, importance } : null;
          }
          return null;
        })
        .filter((x): x is { name: string; importance: string } => Boolean(x))
    : [];

  let recommendations: { nutrient: string; food_to_eat: string; reason: string }[] = Array.isArray(source.recommendations)
    ? source.recommendations
        .map((item: any, idx: number) => {
          const fallbackNutrient = nutrients_missing[idx]?.name || '';
          if (typeof item === 'string') {
            const clean = item.trim();
            if (!clean) return null;
            return {
              nutrient: fallbackNutrient || 'Nutrient Gap',
              food_to_eat: clean,
              reason: nutrients_missing[idx]?.importance || ''
            };
          }
          if (item && typeof item === 'object') {
            const nutrient = normalizeText(item.nutrient || item.name || item.deficiency || item.missing) || fallbackNutrient;
            const food_to_eat = normalizeText(
              item.food_to_eat || item.food || item.foods || item.suggestion || item.recommendation || item.eat
            );
            const reason = normalizeText(item.reason || item.importance || item.benefit || item.impact || item.why);
            if (!nutrient && !food_to_eat && !reason) return null;
            return {
              nutrient: nutrient || 'Nutrient Gap',
              food_to_eat: food_to_eat || 'Whole foods rich in this nutrient',
              reason
            };
          }
          return null;
        })
        .filter((x): x is { nutrient: string; food_to_eat: string; reason: string } => Boolean(x))
    : [];

  // If the AI listed missing nutrients without structured recommendations, synthesize clear cards from nutrients_missing
  if (recommendations.length === 0 && nutrients_missing.length > 0) {
    recommendations = nutrients_missing.map((m) => ({
      nutrient: m.name,
      food_to_eat: `Foods rich in ${m.name}`,
      reason: m.importance || `Your logged meals appear low in ${m.name} today.`
    }));
  }

  const rawScore = Number(source.overall_quality_score);
  const overall_quality_score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
  const rawCalories = Number(source.calories_total_approx);
  const calories_total_approx = Number.isFinite(rawCalories) ? Math.max(0, Math.round(rawCalories)) : 0;

  return {
    calories_total_approx,
    macro_breakdown: {
      protein: normalizeText(rawMacros.protein) || '0g',
      carbs: normalizeText(rawMacros.carbs) || '0g',
      fats: normalizeText(rawMacros.fats || rawMacros.fat) || '0g'
    },
    nutrients_received,
    nutrients_missing,
    recommendations,
    overall_quality_score,
    summary: normalizeText(source.summary) || 'Daily nutrition analysis complete.'
  };
}

export const runMealPhotoAgent = async (
  imageBase64: string,
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack'
): Promise<{ meal_description: string; detected_items: string[] }> => {
  logAgentAction("Analyzing Meal Photo", { mealType });

  const prompt = `
    You are a nutrition logging assistant for Health-In-Check.
    Look at this photo of the user's ${mealType} meal or snack.
    1. Identify every visible food and drink item on the plate, bowl, cup, or packaging.
    2. Estimate practical everyday portion sizes (e.g., "2 scrambled eggs, 1 slice whole wheat toast with butter, 1 cup black coffee").
    3. Write a concise, natural, comma-separated meal_description suitable for a food log entry.
    4. If no food or beverage is clearly visible in the photo, return an empty detected_items array and explain briefly in meal_description.
  `;

  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      meal_description: { type: Type.STRING },
      detected_items: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ["meal_description", "detected_items"]
  };

  const response = await callAIEndpoint(
    TEXT_MODEL,
    {
      parts: [
        { inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
        { text: prompt }
      ]
    },
    { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
    3,
    'SCAN'
  );

  const parsed = JSON.parse(response.text || "{}");
  const detected_items = Array.isArray(parsed.detected_items)
    ? parsed.detected_items.map((i: unknown) => String(i || '').trim()).filter(Boolean)
    : [];
  const meal_description = String(parsed.meal_description || '').trim() || detected_items.join(', ');

  if (!meal_description || detected_items.length === 0) {
    throw new Error("Couldn't clearly identify food in that photo. Try a closer, well-lit shot of your meal.");
  }

  return { meal_description, detected_items };
};

export const runIngredientParserAgent = async (log: DailyFoodLog): Promise<ParsedIngredients> => {
  logAgentAction("Parsing Log Ingredients");
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      breakfast: { type: Type.ARRAY, items: { type: Type.STRING } },
      lunch: { type: Type.ARRAY, items: { type: Type.STRING } },
      dinner: { type: Type.ARRAY, items: { type: Type.STRING } },
      snack: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ["breakfast", "lunch", "dinner", "snack"]
  };

  const response = await callAIEndpoint(
    TEXT_MODEL,
    {
      text: `Extract individual food items and ingredients from this daily food log: ${JSON.stringify({
        breakfast: log.breakfast,
        lunch: log.lunch,
        dinner: log.dinner,
        snack: log.snack
      })}. Return arrays of strings for breakfast, lunch, dinner, and snack (empty array if nothing logged).`
    },
    { responseMimeType: "application/json", responseSchema: schema }
  );
  const parsed = JSON.parse(response.text || "{}");
  return {
    breakfast: Array.isArray(parsed.breakfast) ? parsed.breakfast : [],
    lunch: Array.isArray(parsed.lunch) ? parsed.lunch : [],
    dinner: Array.isArray(parsed.dinner) ? parsed.dinner : [],
    snack: Array.isArray(parsed.snack) ? parsed.snack : []
  };
};

export const runNutrientLogAgent = async (log: DailyFoodLog, profile: UserProfile): Promise<DayAnalysis> => {
  logAgentAction("Conducting Intake Synthesis");
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      calories_total_approx: { type: Type.INTEGER },
      macro_breakdown: {
        type: Type.OBJECT,
        properties: {
          protein: { type: Type.STRING },
          carbs: { type: Type.STRING },
          fats: { type: Type.STRING }
        },
        required: ["protein", "carbs", "fats"]
      },
      nutrients_received: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            amount: { type: Type.STRING }
          },
          required: ["name", "amount"]
        }
      },
      nutrients_missing: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            importance: { type: Type.STRING }
          },
          required: ["name", "importance"]
        }
      },
      recommendations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            nutrient: { type: Type.STRING },
            food_to_eat: { type: Type.STRING },
            reason: { type: Type.STRING }
          },
          required: ["nutrient", "food_to_eat", "reason"]
        }
      },
      overall_quality_score: { type: Type.INTEGER },
      summary: { type: Type.STRING }
    },
    required: [
      "calories_total_approx",
      "macro_breakdown",
      "nutrients_received",
      "nutrients_missing",
      "recommendations",
      "overall_quality_score",
      "summary"
    ]
  };

  const prompt = `
    You are a nutrition analyst for Health-In-Check.
    Analyze the user's logged food and water intake for the day:
    Meals: ${JSON.stringify({
      breakfast: log.breakfast,
      lunch: log.lunch,
      dinner: log.dinner,
      snack: log.snack,
      waterCups: log.waterIntake,
      parsedIngredients: log.parsedIngredients
    })}
    User Goal: ${profile.goal || 'General Health'}
    Activity Level: ${profile.activityLevel || 'Moderately Active'}
    Allergies to STRICTLY AVOID in food suggestions: ${profile.allergies || 'None'}
    Disliked Foods to NEVER suggest in food_to_eat: ${profile.dislikedFoods || 'None'}
    Medications: ${profile.medications || 'None'}

    Instructions:
    - calories_total_approx: integer estimate of total calories logged.
    - macro_breakdown: strings with units (e.g. "65g", "180g", "45g").
    - nutrients_received: 5 to 8 key vitamins, minerals, or fiber/protein received from the logged foods, each with a plain-English name (e.g. "Vitamin C", "Iron", "Fiber") and practical amount/level (e.g. "~60 mg" or "Good").
    - nutrients_missing: 2 to 5 specific nutrients that appear low or missing from today's intake, with exact nutrient name and concise importance.
    - recommendations: For EACH missing nutrient, specify the exact nutrient name (e.g. "Magnesium", "Fiber", "Vitamin D"), a concrete allergy-safe and dislike-free food_to_eat (e.g. "Spinach or pumpkin seeds"), and a clear 1-sentence reason.
    - overall_quality_score: integer 0-100.
    - summary: friendly, practical 2-sentence summary in plain English.
  `;

  const response = await callAIEndpoint(
    PRO_MODEL,
    { text: prompt },
    { responseMimeType: "application/json", responseSchema: schema },
    3,
    'GENERATE_ANALYSIS'
  );
  const raw = JSON.parse(response.text || "{}");
  return normalizeDayAnalysis(raw);
};

export const runPeriodSummaryAgent = async (logs: DailyFoodLog[], periodType: ReportPeriod, profile: UserProfile): Promise<PeriodReport> => {
  logAgentAction(`Generating ${periodType} Summary`, { logsCount: logs.length });
  
  const prompt = `
    You are the Lead Nutrition Auditor for Health-In-Check.
    Analyze the user's food logs for the past ${periodType}.
    
    User Goal: ${profile.goal}
    Activity Level: ${profile.activityLevel}
    Allergies to STRICTLY AVOID: ${profile.allergies || 'None'}
    Disliked Foods to NEVER suggest: ${profile.dislikedFoods || 'None'}
    
    Logs Provided: ${JSON.stringify(logs)}
    
    Output a detailed JSON report. 
    CRITICAL: You must identify:
    1. Deficiencies: What nutrients are missing consistently? Suggest specific allergy-safe foods that exclude any disliked foods.
    2. Excessive Intake: What is the user eating too much of (sugar, sodium, processed fats)?
    3. Key Trends: Patterns in eating habits.
    4. Score: 0-100 health score for the period.
  `;
  
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      periodType: { type: Type.STRING, enum: [ReportPeriod.WEEK, ReportPeriod.MONTH, ReportPeriod.YEAR] },
      dateRange: { type: Type.STRING },
      score: { type: Type.INTEGER },
      summary: { type: Type.STRING },
      deficiencies: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            nutrient: { type: Type.STRING },
            impact: { type: Type.STRING },
            suggested_foods: { type: Type.ARRAY, items: { type: Type.STRING } }
          }
        }
      },
      excessive_intake: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            item: { type: Type.STRING },
            risk: { type: Type.STRING },
            advice: { type: Type.STRING }
          }
        }
      },
      key_trends: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ["periodType", "score", "summary", "deficiencies", "excessive_intake"]
  };

  try {
    const response = await callAIEndpoint(
      PRO_MODEL,
      { text: prompt },
      { responseMimeType: "application/json", responseSchema: schema }
    );
    return JSON.parse(response.text || "{}");
  } catch (error) {
    logAgentAction("Period Summary Agent Failed", error);
    throw error;
  }
};
