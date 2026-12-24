import { describe, it, expect } from 'vitest';
import { KNOWLEDGE_BASE } from '../constants';
import { UserProfile, UserTier } from '../types';
import {
  matchKnowledgeBase,
  estimateNovaGroup,
  buildDeterministicReport
} from '../services/deterministicAnalyzer';
import {
  matchDrugInteractions,
  MEDICATION_INTERACTION_RULES
} from '../services/drugInteractionEngine';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    email: 'tester@example.com',
    username: 'tester',
    tier: UserTier.PASS,
    age: 34,
    weight: 165,
    height: `5'10"`,
    allergies: 'None',
    medications: 'None',
    dislikedFoods: '',
    activityLevel: 'Moderately Active',
    goal: 'General Health',
    ...overrides
  };
}

describe('Track 2: 60+ Additive Toxicology Engine, Drug Interactions, NOVA 1-4 & Score Breakdown', () => {
  describe('Expanded KNOWLEDGE_BASE integrity & coverage', () => {
    it('contains 60+ total entries across hazardous_additives and deceptive_ingredients, every entry fully cited with https:// URLs and regulatory status', () => {
      const hazardousEntries = Object.entries(KNOWLEDGE_BASE.hazardous_additives);
      const deceptiveEntries = Object.entries(KNOWLEDGE_BASE.deceptive_ingredients);
      const allEntries = [...hazardousEntries, ...deceptiveEntries];

      expect(allEntries.length).toBeGreaterThanOrEqual(60);

      for (const [key, item] of allEntries) {
        expect(item.risk_level?.trim(), `${key} missing risk_level`).toBeTruthy();
        expect((item.function || item.origin)?.trim(), `${key} missing function/origin`).toBeTruthy();
        expect(item.health_impact?.trim(), `${key} missing health_impact`).toBeTruthy();
        expect(item.regulatory_status?.trim(), `${key} missing regulatory_status`).toBeTruthy();
        expect(item.verdict?.trim(), `${key} missing verdict`).toBeTruthy();
        expect(item.citation_source?.trim(), `${key} missing citation_source`).toBeTruthy();
        expect(item.citation_url, `${key} must have a valid https:// citation_url`).toMatch(/^https:\/\/.+/);
      }
    });

    it('detects newly added major grocery additives via canonical names and OCR/E-number aliases without double-counting', () => {
      const { hazards } = matchKnowledgeBase([
        'FD&C Red No. 3 (Erythrosine)',
        'FD&C Blue No. 2',
        'Fast Green FCF',
        'Sodium Benzoate',
        'Potassium Sorbate',
        'Calcium Propionate',
        'Sodium Nitrate',
        'Polysorbate 60',
        'Cellulose Gum (E466)',
        'DATEM',
        'Mono- and Diglycerides',
        'Propylene Glycol',
        'Aspartame',
        'Sucralose',
        'Erythritol',
        'Maltitol',
        'Sodium Metabisulfite',
        'Phosphoric Acid',
        'MSG',
        'Autolyzed Yeast Extract',
        'Artificial Flavors',
        'Partially Hydrogenated Soybean Oil',
        'Palm Oil',
        'Dextrose',
        'Corn Syrup Solids',
        'Sodium Acid Pyrophosphate',
        'Sodium Tripolyphosphate',
        'Xanthan Gum',
        'Guar Gum',
        'Sodium Stearoyl Lactylate'
      ]);

      const names = hazards.map(h => h.name.toLowerCase());
      expect(names).toEqual(
        expect.arrayContaining([
          'red 3',
          'blue 2',
          'green 3',
          'sodium benzoate',
          'potassium sorbate',
          'calcium propionate',
          'sodium nitrate',
          'polysorbate 60',
          'carboxymethylcellulose',
          'datem',
          'mono and diglycerides',
          'propylene glycol',
          'aspartame',
          'sucralose',
          'erythritol',
          'sorbitol',
          'sulfites',
          'phosphoric acid',
          'monosodium glutamate',
          'autolyzed yeast extract',
          'artificial flavors',
          'partially hydrogenated oil',
          'refined palm oil',
          'dextrose',
          'corn syrup solids',
          'sodium acid pyrophosphate',
          'sodium tripolyphosphate',
          'xanthan gum',
          'guar gum',
          'sodium stearoyl lactylate'
        ])
      );

      // Verify disambiguation: Sodium Nitrate should not double-fire Sodium Nitrite,
      // and Partially Hydrogenated Soybean Oil should not double-fire Refined Seed Oils.
      expect(names).not.toContain('sodium nitrite');
      expect(names).not.toContain('refined seed oils');
    });
  });

  describe('Deterministic Medication-Food Interaction Engine', () => {
    it('covers at least 15 distinct clinical medication classes', () => {
      expect(MEDICATION_INTERACTION_RULES.length).toBeGreaterThanOrEqual(15);
    });

    it('catches Warfarin + Spinach, Lisinopril + Licorice, Atorvastatin + Grapefruit, Levothyroxine + Soy, and Adderall + Caffeine/Citric Acid', () => {
      const warfarin = matchDrugInteractions(['Organic Spinach', 'Olive Oil', 'Garlic'], 'Warfarin 5mg');
      expect(warfarin).toHaveLength(1);
      expect(warfarin[0].medication).toBe('Warfarin');
      expect(warfarin[0].severity).toBe('High');
      expect(warfarin[0].ingredient).toMatch(/spinach/i);

      const lisinopril = matchDrugInteractions(['Cane Sugar', 'Black Licorice Root Extract'], 'lisinopril 10mg');
      expect(lisinopril).toHaveLength(1);
      expect(lisinopril[0].medication).toBe('Lisinopril');
      expect(lisinopril[0].severity).toBe('High');
      expect(lisinopril[0].ingredient).toMatch(/licorice/i);

      const statin = matchDrugInteractions(['Water', 'Ruby Red Grapefruit Juice'], 'Atorvastatin');
      expect(statin).toHaveLength(1);
      expect(statin[0].medication).toBe('Atorvastatin');
      expect(statin[0].severity).toBe('High');
      expect(statin[0].ingredient).toMatch(/grapefruit/i);

      const thyroid = matchDrugInteractions(['Water', 'Soy Protein Isolate', 'Sea Salt'], 'Levothyroxine');
      expect(thyroid).toHaveLength(1);
      expect(thyroid[0].medication).toBe('Levothyroxine');
      expect(thyroid[0].severity).toBe('Moderate');
      expect(thyroid[0].ingredient).toMatch(/soy/i);

      const adderall = matchDrugInteractions(['Carbonated Water', 'Citric Acid', 'Caffeine', 'Natural Flavors'], 'Adderall XR 20mg');
      expect(adderall).toHaveLength(2);
      expect(adderall[0].severity).toBe('High');
      expect(adderall[0].ingredient).toMatch(/caffeine/i);
      expect(adderall[1].severity).toBe('Moderate');
      expect(adderall[1].ingredient).toMatch(/citric acid/i);
    });

    it('matches brand names and additional clinical classes (Coumadin, Lipitor, Synthroid, Phenelzine, Sertraline, Cipro, Eliquis, Metformin)', () => {
      expect(matchDrugInteractions(['Kale', 'Lemon'], 'Coumadin')[0]?.severity).toBe('High');
      expect(matchDrugInteractions(['Grapefruit Extract'], 'Lipitor')[0]?.severity).toBe('High');
      expect(matchDrugInteractions(['Aged Cheddar Cheese', 'Autolyzed Yeast Extract'], 'Phenelzine').length).toBeGreaterThanOrEqual(2);
      expect(matchDrugInteractions(["St. John's Wort Extract"], 'Sertraline')[0]?.severity).toBe('High');
      expect(matchDrugInteractions(['Whole Milk', 'Calcium Carbonate'], 'Ciprofloxacin')[0]?.severity).toBe('High');
      expect(matchDrugInteractions(['Grapefruit Juice', 'Turmeric Extract'], 'Eliquis').length).toBe(2);
      expect(matchDrugInteractions(['Sorbitol', 'Maltitol'], 'Metformin')[0]?.severity).toBe('Moderate');
    });

    it('returns an empty array when medications is None, blank, or undefined', () => {
      expect(matchDrugInteractions(['Spinach', 'Grapefruit', 'Caffeine'], 'None')).toEqual([]);
      expect(matchDrugInteractions(['Spinach', 'Grapefruit', 'Caffeine'], '   ')).toEqual([]);
      expect(matchDrugInteractions(['Spinach', 'Grapefruit', 'Caffeine'], undefined)).toEqual([]);
    });
  });

  describe('NOVA 1-4 Processing Classification', () => {
    it('classifies whole oats and blueberries as NOVA Group 1', () => {
      const ingredients = ['Organic Rolled Oats', 'Wild Blueberries'];
      const { hazards } = matchKnowledgeBase(ingredients);
      expect(estimateNovaGroup(ingredients, hazards)).toBe(1);
    });

    it('classifies pure culinary ingredients as NOVA Group 2 and simple processed foods as NOVA Group 3', () => {
      expect(estimateNovaGroup(['Extra Virgin Olive Oil'], [])).toBe(2);
      expect(estimateNovaGroup(['Raw Honey'], [])).toBe(2);
      expect(estimateNovaGroup(['Whole Wheat Flour', 'Water', 'Sea Salt', 'Yeast'], [])).toBe(3);
      expect(estimateNovaGroup(['Sardines', 'Extra Virgin Olive Oil', 'Sea Salt'], [])).toBe(3);
    });

    it('classifies neon chips / HFCS / Red 40 ultra-processed products as NOVA Group 4', () => {
      const ingredients = ['Enriched Corn Meal', 'Soybean Oil', 'Maltodextrin', 'High Fructose Corn Syrup', 'Red 40'];
      const { hazards } = matchKnowledgeBase(ingredients);
      expect(estimateNovaGroup(ingredients, hazards)).toBe(4);
    });
  });

  describe('Integrated buildDeterministicReport upgrades', () => {
    it('populates nova_group, score_breakdown, and drug_interactions and deducts 15 pts (High) / 8 pts (Moderate)', () => {
      const baseReport = buildDeterministicReport({
        productName: 'Grapefruit Spinach Smoothie',
        ingredients: ['Organic Spinach', 'Grapefruit Juice', 'Filtered Water'],
        userProfile: makeProfile({ medications: 'None' })
      });

      const medReport = buildDeterministicReport({
        productName: 'Grapefruit Spinach Smoothie',
        ingredients: ['Organic Spinach', 'Grapefruit Juice', 'Filtered Water'],
        userProfile: makeProfile({ medications: 'Warfarin, Atorvastatin' })
      });

      expect(baseReport.nova_group).toBe(1);
      expect(baseReport.drug_interactions).toEqual([]);
      expect(baseReport.score_breakdown?.some(item => item.category === 'positive' && item.delta > 0)).toBe(true);

      // Warfarin+Spinach (High: -15), Warfarin+Grapefruit (Moderate: -8), Atorvastatin+Grapefruit (High: -15) = -38 pts
      expect(medReport.drug_interactions?.length).toBe(3);
      const interactionItems = (medReport.score_breakdown || []).filter(item => item.category === 'interaction');
      expect(interactionItems).toHaveLength(3);
      expect(interactionItems.filter(i => i.delta === -15)).toHaveLength(2);
      expect(interactionItems.filter(i => i.delta === -8)).toHaveLength(1);
      expect(medReport.overall_score).toBeLessThan(baseReport.overall_score - 30);
    });

    it('respects userProfile.dislikedFoods and allergies in deterministic substitutions', () => {
      const report = buildDeterministicReport({
        productName: 'Ultra Neon Snack Bar',
        ingredients: ['Soybean Oil', 'High Fructose Corn Syrup', 'Red 40', 'TBHQ'],
        userProfile: makeProfile({
          allergies: 'dairy',
          dislikedFoods: 'olive oil, avocado, beet, monk fruit, honey'
        })
      });

      expect(report.nova_group).toBe(4);
      expect(report.substitutions.length).toBeGreaterThanOrEqual(2);

      const combinedSubText = report.substitutions.map(s => `${s.name} ${s.reason}`.toLowerCase()).join(' ');
      expect(combinedSubText).not.toMatch(/\bolive\b/);
      expect(combinedSubText).not.toMatch(/\bavocado\b/);
      expect(combinedSubText).not.toMatch(/\bbutter\b|\bghee\b|\bdairy\b|\bmilk\b/);
      expect(combinedSubText).not.toMatch(/\bbeet\b/);
      expect(combinedSubText).not.toMatch(/\bmonk fruit\b/);
      expect(combinedSubText).not.toMatch(/\bhoney\b/);
    });
  });
});
