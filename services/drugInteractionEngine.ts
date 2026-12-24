import { DrugInteraction } from '../types';

interface FoodTriggerRule {
  label: string;
  keywords: string[];
  severity: 'High' | 'Moderate' | 'Low';
  effect: string;
  advice: string;
}

interface MedicationClassRule {
  classId: string;
  drugs: string[];
  triggers: FoodTriggerRule[];
}

const SEVERITY_ORDER: Record<DrugInteraction['severity'], number> = {
  High: 0,
  Moderate: 1,
  Low: 2
};

function normalizeTokenText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/['’]/g, ' ')
    .replace(/[-_/()[\],.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCaseDrug(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map(w => (/^(hctz|maoi|ssri|nsaid)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

function containsWholePhrase(normalizedHaystack: string, phrase: string): boolean {
  const clean = normalizeTokenText(phrase);
  if (!clean) return false;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(normalizedHaystack);
}

/**
 * Deterministic, evidence-based food-medication interaction rules covering
 * 17 major clinical medication classes (brand & generic names).
 */
export const MEDICATION_INTERACTION_RULES: MedicationClassRule[] = [
  {
    classId: 'warfarin',
    drugs: ['warfarin', 'coumadin', 'jantoven'],
    triggers: [
      {
        label: 'Vitamin K-Rich Greens',
        keywords: [
          'spinach',
          'kale',
          'collard greens',
          'collards',
          'swiss chard',
          'turnip greens',
          'mustard greens',
          'broccoli',
          'brussels sprouts',
          'parsley',
          'vitamin k',
          'phylloquinone'
        ],
        severity: 'High',
        effect: 'High Vitamin K antagonizes warfarin anticoagulation, lowering INR and increasing clot risk.',
        advice: 'Keep daily Vitamin K intake strictly consistent and consult your anticoagulation clinic before changing intake.'
      },
      {
        label: 'Green Tea / Matcha',
        keywords: ['green tea', 'matcha', 'green tea extract'],
        severity: 'Moderate',
        effect: 'Green tea contains Vitamin K and catechins that can destabilize warfarin INR control.',
        advice: 'Avoid sudden large servings of green tea or concentrated green tea extracts while on warfarin.'
      },
      {
        label: 'Cranberry',
        keywords: ['cranberry', 'cranberry juice', 'cranberry extract', 'dried cranberries'],
        severity: 'Moderate',
        effect: 'Cranberry flavonoids can inhibit CYP2C9 metabolism of warfarin, elevating INR and bleeding risk.',
        advice: 'Limit concentrated cranberry juice or supplements and monitor INR closely if consumed.'
      },
      {
        label: 'Grapefruit',
        keywords: ['grapefruit', 'grapefruit juice', 'pomelo'],
        severity: 'Moderate',
        effect: 'Grapefruit furanocoumarins can slow hepatic clearance of warfarin, increasing bleeding risk.',
        advice: 'Avoid grapefruit products or check INR with your pharmacist.'
      }
    ]
  },
  {
    classId: 'statins',
    drugs: ['atorvastatin', 'lipitor', 'simvastatin', 'zocor', 'lovastatin', 'mevacor', 'altoprev', 'statin', 'statins'],
    triggers: [
      {
        label: 'Grapefruit / Seville Orange',
        keywords: ['grapefruit', 'grapefruit juice', 'pomelo', 'seville orange', 'bitter orange', 'bergamot'],
        severity: 'High',
        effect: 'Furanocoumarins inhibit intestinal CYP3A4, sharply raising statin plasma levels and increasing myopathy/rhabdomyolysis and liver injury risk.',
        advice: 'Avoid grapefruit, pomelo, and Seville orange products while taking CYP3A4-metabolized statins.'
      },
      {
        label: 'Red Yeast Rice',
        keywords: ['red yeast rice', 'monacolin k'],
        severity: 'High',
        effect: 'Red yeast rice contains monacolin K (chemically identical to lovastatin), causing additive statin toxicity.',
        advice: 'Do not combine red yeast rice products with prescription statins.'
      }
    ]
  },
  {
    classId: 'ace-inhibitors',
    drugs: [
      'lisinopril',
      'prinivil',
      'zestril',
      'enalapril',
      'vasotec',
      'ramipril',
      'altace',
      'benazepril',
      'lotensin',
      'captopril',
      'quinapril',
      'perindopril',
      'fosinopril'
    ],
    triggers: [
      {
        label: 'Licorice Root',
        keywords: ['licorice', 'licorice root', 'black licorice', 'licorice extract', 'glycyrrhiza'],
        severity: 'High',
        effect: 'Glycyrrhizin causes sodium retention and pseudoaldosteronism, blunting ACE inhibitor blood pressure control.',
        advice: 'Avoid real licorice root candies, teas, and extracts while taking blood pressure medications.'
      },
      {
        label: 'Potassium Salt Substitutes',
        keywords: ['potassium chloride', 'salt substitute', 'potassium salt', 'potassium citrate', 'potassium gluconate'],
        severity: 'High',
        effect: 'ACE inhibitors retain potassium; added potassium chloride salt substitutes can trigger dangerous hyperkalemia and cardiac arrhythmias.',
        advice: 'Avoid potassium-chloride salt substitutes unless explicitly approved by your physician with lab monitoring.'
      }
    ]
  },
  {
    classId: 'arbs',
    drugs: [
      'losartan',
      'cozaar',
      'valsartan',
      'diovan',
      'irbesartan',
      'avapro',
      'olmesartan',
      'benicar',
      'telmisartan',
      'micardis',
      'candesartan',
      'atacand'
    ],
    triggers: [
      {
        label: 'Licorice Root',
        keywords: ['licorice', 'licorice root', 'black licorice', 'licorice extract', 'glycyrrhiza'],
        severity: 'High',
        effect: 'Glycyrrhizin raises blood pressure and counteracts ARB antihypertensive therapy.',
        advice: 'Avoid real licorice root products and herbal blends containing glycyrrhiza.'
      },
      {
        label: 'Potassium Salt Substitutes',
        keywords: ['potassium chloride', 'salt substitute', 'potassium salt', 'potassium citrate', 'potassium gluconate'],
        severity: 'High',
        effect: 'ARBs decrease renal potassium excretion; potassium salt substitutes increase hyperkalemia risk.',
        advice: 'Avoid potassium-based salt substitutes and discuss potassium intake with your doctor.'
      }
    ]
  },
  {
    classId: 'calcium-channel-blockers',
    drugs: [
      'amlodipine',
      'norvasc',
      'nifedipine',
      'procardia',
      'adalat',
      'felodipine',
      'plendil',
      'diltiazem',
      'cardizem',
      'verapamil',
      'calan',
      'nicardipine',
      'isradipine'
    ],
    triggers: [
      {
        label: 'Grapefruit / Seville Orange',
        keywords: ['grapefruit', 'grapefruit juice', 'pomelo', 'seville orange', 'bitter orange'],
        severity: 'High',
        effect: 'CYP3A4 inhibition elevates calcium channel blocker levels, risking severe hypotension, dizziness, flushing, and ankle edema.',
        advice: 'Avoid grapefruit and Seville orange juices while taking this medication.'
      },
      {
        label: 'Licorice Root',
        keywords: ['licorice', 'licorice root', 'black licorice', 'glycyrrhiza'],
        severity: 'Moderate',
        effect: 'Glycyrrhizin promotes fluid retention and opposes blood pressure lowering.',
        advice: 'Avoid real licorice root products.'
      }
    ]
  },
  {
    classId: 'levothyroxine',
    drugs: ['levothyroxine', 'synthroid', 'levoxyl', 'tirosint', 'unithroid', 'armour thyroid', 'liothyronine', 'cytomel'],
    triggers: [
      {
        label: 'Soy Ingredients',
        keywords: ['soy', 'soybean', 'soy protein', 'soy protein isolate', 'soy milk', 'soy flour', 'tofu', 'edamame', 'soy lecithin'],
        severity: 'Moderate',
        effect: 'Soy proteins and isoflavones bind levothyroxine in the gut, reducing thyroid hormone absorption and raising TSH.',
        advice: 'Separate soy-containing foods from your thyroid medication by at least 4 hours.'
      },
      {
        label: 'Calcium-Fortified / Dairy Ingredients',
        keywords: ['calcium', 'calcium carbonate', 'calcium citrate', 'calcium phosphate', 'calcium fortified', 'milk', 'dairy', 'yogurt'],
        severity: 'Moderate',
        effect: 'Calcium cations chelate levothyroxine in the GI tract, reducing hormone bioavailability by 20–25%.',
        advice: 'Take levothyroxine on an empty stomach and wait at least 4 hours before calcium-fortified foods or dairy.'
      },
      {
        label: 'Iron-Fortified Ingredients',
        keywords: ['iron', 'ferrous sulfate', 'ferrous fumarate', 'reduced iron', 'ferric'],
        severity: 'Moderate',
        effect: 'Iron binds levothyroxine into insoluble complexes that impair intestinal absorption.',
        advice: 'Space iron-fortified foods or supplements at least 4 hours away from levothyroxine.'
      },
      {
        label: 'High-Fiber Bran / Walnuts',
        keywords: ['walnut', 'walnuts', 'wheat bran', 'oat bran', 'psyllium', 'chicory root fiber'],
        severity: 'Moderate',
        effect: 'Concentrated dietary fiber and walnuts adsorb levothyroxine in the gut, lowering absorption.',
        advice: 'Wait at least 1–4 hours after taking levothyroxine before eating high-bran or walnut-heavy meals.'
      }
    ]
  },
  {
    classId: 'metformin',
    drugs: ['metformin', 'glucophage', 'glumetza', 'fortamet', 'riomet'],
    triggers: [
      {
        label: 'Alcohol',
        keywords: ['alcohol', 'ethanol', 'wine', 'beer', 'vodka', 'rum', 'whiskey', 'bourbon', 'liqueur'],
        severity: 'High',
        effect: 'Alcohol impairs hepatic lactate clearance and gluconeogenesis, elevating risk of metformin-associated lactic acidosis and hypoglycemia.',
        advice: 'Avoid heavy alcohol intake and never consume alcohol on an empty stomach with metformin.'
      },
      {
        label: 'Sugar Alcohols (Polyols)',
        keywords: ['sorbitol', 'maltitol', 'mannitol', 'xylitol', 'erythritol', 'isomalt', 'lactitol', 'sugar alcohol'],
        severity: 'Moderate',
        effect: 'Osmotic sugar alcohols compound metformin gastrointestinal side effects including cramping, bloating, and diarrhea.',
        advice: 'Limit sugar-alcohol sweetened products if you experience GI discomfort on metformin.'
      },
      {
        label: 'Refined High-Fructose Sweeteners',
        keywords: ['high fructose corn syrup', 'hfcs', 'crystalline fructose', 'fructose syrup', 'agave syrup'],
        severity: 'Low',
        effect: 'Concentrated refined fructose drives hepatic insulin resistance and undermines glycemic control.',
        advice: 'Choose whole-food fiber-rich carbohydrates instead of refined fructose syrups.'
      }
    ]
  },
  {
    classId: 'maois',
    drugs: ['phenelzine', 'nardil', 'tranylcypromine', 'parnate', 'isocarboxazid', 'marplan', 'selegiline', 'emsam', 'maoi'],
    triggers: [
      {
        label: 'Aged Cheese / Tyramine',
        keywords: ['aged cheese', 'cheddar', 'parmesan', 'blue cheese', 'swiss cheese', 'gouda', 'brie', 'feta', 'tyramine'],
        severity: 'High',
        effect: 'High tyramine in aged cheeses triggers massive norepinephrine release when MAO is blocked, risking acute hypertensive crisis.',
        advice: 'Strictly avoid aged cheeses and high-tyramine foods while taking an MAOI and for 14 days after stopping.'
      },
      {
        label: 'Yeast Extract / Fermented Soy',
        keywords: ['yeast extract', 'autolyzed yeast extract', 'soy sauce', 'tamari', 'miso', 'teriyaki', 'marmite', 'vegemite', 'sauerkraut', 'kimchi'],
        severity: 'High',
        effect: 'Concentrated tyramine in yeast extracts and fermented soy products can precipitate life-threatening blood pressure spikes.',
        advice: 'Strictly avoid yeast extracts, soy sauce, miso, and fermented products on MAOI therapy.'
      },
      {
        label: 'Cured / Fermented Meats',
        keywords: ['salami', 'pepperoni', 'prosciutto', 'cured meat', 'cured pork', 'smoked sausage', 'chorizo', 'bologna', 'bacon'],
        severity: 'High',
        effect: 'Cured and aged meats accumulate high tyramine levels capable of inducing hypertensive crisis with MAOIs.',
        advice: 'Avoid cured, smoked, or aged meats; choose only freshly prepared meats.'
      }
    ]
  },
  {
    classId: 'ssris',
    drugs: [
      'sertraline',
      'zoloft',
      'fluoxetine',
      'prozac',
      'escitalopram',
      'lexapro',
      'citalopram',
      'celexa',
      'paroxetine',
      'paxil',
      'fluvoxamine',
      'luvox',
      'venlafaxine',
      'effexor',
      'duloxetine',
      'cymbalta',
      'ssri'
    ],
    triggers: [
      {
        label: "St. John's Wort",
        keywords: ['st john s wort', 'st johns wort', 'saint john s wort', 'hypericum'],
        severity: 'High',
        effect: 'Additive serotonergic stimulation carries a serious risk of serotonin syndrome (agitation, tachycardia, hyperthermia).',
        advice: "Do not combine St. John's Wort teas or supplements with SSRIs or SNRIs."
      },
      {
        label: 'Grapefruit',
        keywords: ['grapefruit', 'grapefruit juice', 'pomelo'],
        severity: 'Moderate',
        effect: 'Inhibits CYP3A4 metabolism of sertraline, citalopram, and fluvoxamine, raising blood levels and side-effect risk.',
        advice: 'Avoid grapefruit products or consult your prescriber about dose sensitivity.'
      },
      {
        label: 'High Caffeine / Stimulant Botanicals',
        keywords: ['caffeine', 'guarana', 'yerba mate', 'espresso', 'energy blend', 'green tea extract'],
        severity: 'Moderate',
        effect: 'High caffeine amplifies SSRI-related jitteriness, insomnia, anxiety, and is cleared more slowly with certain SSRIs.',
        advice: 'Moderate caffeine intake and avoid concentrated energy blends.'
      }
    ]
  },
  {
    classId: 'tetracycline-fluoroquinolone',
    drugs: [
      'tetracycline',
      'doxycycline',
      'minocycline',
      'ciprofloxacin',
      'cipro',
      'levofloxacin',
      'levaquin',
      'moxifloxacin',
      'ofloxacin'
    ],
    triggers: [
      {
        label: 'Dairy / Calcium-Fortified Ingredients',
        keywords: ['milk', 'dairy', 'yogurt', 'cheese', 'whey', 'casein', 'calcium', 'calcium carbonate', 'calcium citrate'],
        severity: 'High',
        effect: 'Divalent calcium cations chelate tetracycline and fluoroquinolone antibiotics in the GI tract, blocking 50–80% of antibiotic absorption.',
        advice: 'Separate dairy and calcium-fortified foods by at least 2 hours before or 4–6 hours after your antibiotic dose.'
      },
      {
        label: 'Iron / Magnesium / Zinc Fortification',
        keywords: ['iron', 'ferrous sulfate', 'reduced iron', 'magnesium', 'magnesium oxide', 'zinc', 'zinc oxide'],
        severity: 'High',
        effect: 'Polyvalent mineral cations bind the antibiotic molecule and markedly reduce systemic antibacterial levels.',
        advice: 'Take this antibiotic at least 2 hours before or 6 hours after mineral-fortified foods or supplements.'
      }
    ]
  },
  {
    classId: 'lithium',
    drugs: ['lithium', 'lithobid', 'eskalith'],
    triggers: [
      {
        label: 'High Caffeine',
        keywords: ['caffeine', 'coffee', 'espresso', 'guarana', 'energy blend', 'black tea', 'yerba mate'],
        severity: 'Moderate',
        effect: 'Caffeine increases renal lithium excretion; abrupt swings in caffeine intake can push serum lithium into toxic or subtherapeutic ranges.',
        advice: 'Keep daily caffeine intake steady and avoid sudden spikes or abrupt cessation without clinician guidance.'
      },
      {
        label: 'High Sodium / Salt Extremes',
        keywords: ['monosodium glutamate', 'msg', 'soy sauce', 'sea salt', 'salt', 'sodium', 'broth'],
        severity: 'Moderate',
        effect: 'Kidneys reabsorb lithium alongside sodium; abrupt sodium changes alter serum lithium levels and toxicity risk.',
        advice: 'Maintain consistent daily sodium and hydration levels and monitor lithium labs regularly.'
      }
    ]
  },
  {
    classId: 'doacs',
    drugs: ['apixaban', 'eliquis', 'rivaroxaban', 'xarelto', 'dabigatran', 'pradaxa', 'edoxaban', 'savaysa'],
    triggers: [
      {
        label: 'Grapefruit / Seville Orange',
        keywords: ['grapefruit', 'grapefruit juice', 'seville orange', 'pomelo'],
        severity: 'High',
        effect: 'Dual CYP3A4 and P-gp inhibition raises apixaban/rivaroxaban plasma exposure and elevates major bleeding risk.',
        advice: 'Avoid grapefruit and Seville orange products while on direct oral anticoagulants.'
      },
      {
        label: "St. John's Wort",
        keywords: ['st john s wort', 'st johns wort', 'hypericum'],
        severity: 'High',
        effect: 'Strong CYP3A4/P-gp induction rapidly lowers DOAC blood levels, risking stroke or venous thromboembolism.',
        advice: "Strictly avoid St. John's Wort while taking apixaban, rivaroxaban, or dabigatran."
      },
      {
        label: 'Turmeric / Curcumin',
        keywords: ['turmeric', 'curcumin', 'turmeric extract'],
        severity: 'Moderate',
        effect: 'Concentrated turmeric/curcumin exerts antiplatelet and CYP-modulating effects that may increase bruising or bleeding with DOACs.',
        advice: 'Avoid high-dose turmeric or curcumin supplements/shots alongside anticoagulants; culinary pinches are generally lower risk.'
      },
      {
        label: 'Ginger',
        keywords: ['ginger', 'ginger extract', 'ginger root'],
        severity: 'Moderate',
        effect: 'Concentrated gingerols inhibit platelet aggregation, modestly increasing bleeding tendency when paired with anticoagulants.',
        advice: 'Avoid concentrated ginger shots or supplements and report unusual bruising to your physician.'
      }
    ]
  },
  {
    classId: 'stimulants',
    drugs: [
      'adderall',
      'amphetamine',
      'dextroamphetamine',
      'vyvanse',
      'lisdexamfetamine',
      'ritalin',
      'concerta',
      'methylphenidate',
      'focalin',
      'dexmethylphenidate'
    ],
    triggers: [
      {
        label: 'Caffeine / Energy Stimulants',
        keywords: ['caffeine', 'coffee', 'espresso', 'guarana', 'yerba mate', 'taurine', 'green tea extract', 'energy blend'],
        severity: 'High',
        effect: 'Additive sympathomimetic CNS stimulation raises heart rate, blood pressure, anxiety, jitteriness, and palpitation risk.',
        advice: 'Avoid energy drinks and limit caffeine while taking prescription stimulants.'
      },
      {
        label: 'Citric Acid / Vitamin C (Ascorbic Acid)',
        keywords: ['citric acid', 'ascorbic acid', 'vitamin c', 'orange juice', 'lemon juice', 'lime juice', 'grapefruit juice'],
        severity: 'Moderate',
        effect: 'Acidifying agents (citric acid and Vitamin C) lower GI and urinary pH, reducing amphetamine absorption and speeding renal excretion.',
        advice: 'Avoid high-citric-acid drinks or Vitamin C within 1 hour before and after taking amphetamine stimulants.'
      }
    ]
  },
  {
    classId: 'beta-blockers',
    drugs: ['metoprolol', 'lopressor', 'toprol', 'propranolol', 'inderal', 'atenolol', 'tenormin', 'carvedilol', 'coreg', 'bisoprolol', 'nebivolol'],
    triggers: [
      {
        label: 'Licorice Root',
        keywords: ['licorice', 'licorice root', 'black licorice', 'glycyrrhiza'],
        severity: 'Moderate',
        effect: 'Glycyrrhizin induces sodium retention and raises blood pressure, counteracting beta-blocker efficacy.',
        advice: 'Avoid real licorice root products while on blood pressure therapy.'
      },
      {
        label: 'Citrus / Fruit Juices (OATP Inhibitors)',
        keywords: ['orange juice', 'grapefruit juice', 'apple juice'],
        severity: 'Moderate',
        effect: 'Fruit juice flavonoids inhibit OATP uptake transporters, lowering absorption of hydrophilic beta-blockers like atenolol.',
        advice: 'Separate fruit juices from your beta-blocker dose by at least 2 hours.'
      },
      {
        label: 'High Caffeine',
        keywords: ['caffeine', 'guarana', 'espresso'],
        severity: 'Low',
        effect: 'Caffeine transiently elevates heart rate and blood pressure, partially opposing beta-blocker rate control.',
        advice: 'Keep caffeine moderate and monitor resting heart rate.'
      }
    ]
  },
  {
    classId: 'diuretics',
    drugs: ['furosemide', 'lasix', 'hydrochlorothiazide', 'hctz', 'chlorthalidone', 'bumetanide', 'torsemide', 'spironolactone', 'aldactone'],
    triggers: [
      {
        label: 'Licorice Root',
        keywords: ['licorice', 'licorice root', 'black licorice', 'glycyrrhiza'],
        severity: 'High',
        effect: 'Glycyrrhizin amplifies potassium wasting with loop/thiazide diuretics, risking severe hypokalemia and cardiac arrhythmias.',
        advice: 'Avoid real licorice root candies, teas, and extracts.'
      },
      {
        label: 'Potassium Salt Substitutes',
        keywords: ['potassium chloride', 'salt substitute', 'potassium citrate'],
        severity: 'Moderate',
        effect: 'Potassium-chloride substitutes can cause dangerous hyperkalemia with potassium-sparing diuretics (spironolactone) or electrolyte shifts.',
        advice: 'Verify potassium salt substitute safety with your prescribing clinician.'
      }
    ]
  },
  {
    classId: 'nsaids-antiplatelets',
    drugs: ['ibuprofen', 'advil', 'motrin', 'naproxen', 'aleve', 'aspirin', 'celecoxib', 'celebrex', 'meloxicam', 'diclofenac', 'clopidogrel', 'plavix'],
    triggers: [
      {
        label: 'Alcohol',
        keywords: ['alcohol', 'ethanol', 'wine', 'beer', 'vodka', 'whiskey'],
        severity: 'High',
        effect: 'Alcohol synergistically damages gastric mucosa alongside NSAIDs/aspirin, significantly raising GI ulcer and bleeding risk.',
        advice: 'Avoid alcohol while using NSAIDs or antiplatelet medications.'
      },
      {
        label: 'Concentrated Antiplatelet Botanicals',
        keywords: ['turmeric extract', 'curcumin', 'ginger extract', 'ginkgo'],
        severity: 'Low',
        effect: 'High-dose botanical antiplatelets may modestly increase bruising when combined with daily aspirin or clopidogrel.',
        advice: 'Use caution with concentrated herbal extracts and watch for unusual bruising.'
      }
    ]
  },
  {
    classId: 'sulfonylureas-insulin',
    drugs: ['glipizide', 'glyburide', 'glimepiride', 'insulin', 'humalog', 'novolog', 'lantus', 'ozempic', 'semaglutide'],
    triggers: [
      {
        label: 'Alcohol',
        keywords: ['alcohol', 'ethanol', 'wine', 'beer', 'vodka', 'whiskey'],
        severity: 'High',
        effect: 'Alcohol blocks hepatic glucose release, creating a serious risk of severe delayed hypoglycemia with insulin or sulfonylureas.',
        advice: 'Avoid drinking alcohol on an empty stomach and monitor blood glucose closely.'
      },
      {
        label: 'High-Glycemic Refined Sugars',
        keywords: ['high fructose corn syrup', 'hfcs', 'corn syrup solids', 'dextrose', 'maltodextrin'],
        severity: 'Moderate',
        effect: 'Rapidly absorbed refined carbohydrates trigger sharp postprandial glucose excursions complicating medication dosing.',
        advice: 'Pair carbohydrates with fiber/protein and avoid concentrated refined sugars.'
      }
    ]
  }
];

function findMatchedIngredient(ingredients: string[], keywords: string[]): string | null {
  for (const rawIng of ingredients) {
    const normIng = normalizeTokenText(rawIng);
    if (!normIng) continue;
    for (const kw of keywords) {
      if (containsWholePhrase(normIng, kw)) {
        return rawIng.trim();
      }
    }
  }
  const fullBlob = ingredients.map(normalizeTokenText).filter(Boolean).join(' ');
  for (const kw of keywords) {
    if (containsWholePhrase(fullBlob, kw)) {
      return titleCaseDrug(kw);
    }
  }
  return null;
}

/**
 * Deterministically cross-checks detected product ingredients against a user's
 * comma/semicolon-separated medication list (brand & generic names, case-insensitive).
 */
export function matchDrugInteractions(ingredients: string[], medicationsCsv?: string): DrugInteraction[] {
  if (!medicationsCsv || !medicationsCsv.trim()) {
    return [];
  }
  const trimmed = medicationsCsv.trim().toLowerCase();
  if (trimmed === 'none' || trimmed === 'n/a' || trimmed === 'na' || trimmed === 'no') {
    return [];
  }
  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    return [];
  }

  const userMedEntries = medicationsCsv
    .split(/[,;\n/+]+/)
    .map(entry =>
      normalizeTokenText(
        entry.replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?)\b/gi, ' ')
      )
    )
    .filter(entry => entry && entry !== 'none' && entry !== 'n a' && entry !== 'na');

  if (userMedEntries.length === 0) {
    return [];
  }

  const results: DrugInteraction[] = [];
  const seenKeys = new Set<string>();

  for (const medEntry of userMedEntries) {
    for (const rule of MEDICATION_INTERACTION_RULES) {
      const matchedDrug = rule.drugs.find(drug => containsWholePhrase(medEntry, drug));
      if (!matchedDrug) continue;

      const medDisplay = titleCaseDrug(matchedDrug);

      for (const trigger of rule.triggers) {
        const matchedIngredient = findMatchedIngredient(ingredients, trigger.keywords);
        if (!matchedIngredient) continue;

        const dedupeKey = `${rule.classId}::${trigger.label.toLowerCase()}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        results.push({
          medication: medDisplay,
          ingredient: matchedIngredient,
          severity: trigger.severity,
          effect: trigger.effect,
          advice: trigger.advice
        });
      }
    }
  }

  return results.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
