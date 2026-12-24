// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Report from '../components/Report';
import ProductCompareModal from '../components/ProductCompareModal';
import RecallsTab from '../views/RecallsTab';
import { clearRecallCache } from '../services/recallService';
import { AnalysisReport, HistoryEntry, UserTier } from '../types';

const richReport: AnalysisReport = {
  product_name: 'Neon Crunch Cereal',
  nova_group: 4,
  overall_score: 42,
  summary: 'Ultra-processed cereal with synthetic dye and allergen risk.',
  ingredients_detected: ['Rolled Oats', 'Peanuts', 'Red 40', 'Sea Salt'],
  allergy_warnings: ['Contains declared allergen: Peanuts'],
  drug_interactions: [],
  recalls: [],
  hazards: [
    {
      name: 'Red 40',
      risk_level: 'High',
      function: 'Synthetic Azo Dye',
      health_impact: 'Linked to hyperactivity in sensitive children.',
      regulatory_status: 'EU warning label required',
      verdict: 'Avoid synthetic petroleum dyes.',
      citation_source: 'EFSA Scientific Panel',
      citation_url: 'https://pubmed.ncbi.nlm.nih.gov/17825405/'
    }
  ],
  positives: [
    {
      name: 'Whole Grain Fiber',
      benefit: 'Provides beta-glucan soluble fiber.',
      usda_category: 'Whole Grain'
    }
  ],
  blockers: [
    {
      pair: ['Phytic Acid', 'Iron'],
      type: 'Mineral Chelation',
      mechanism: 'Phytates bind non-heme iron in the digestive tract.',
      advice: 'Pair with vitamin C rich fruit to boost iron absorption.',
      citation_source: 'American Journal of Clinical Nutrition',
      citation_url: 'https://pubmed.ncbi.nlm.nih.gov/10799377/'
    }
  ],
  substitutions: [
    {
      name: 'Organic Dye-Free Oat Clusters',
      reason: 'Uses real berry powder instead of Red 40.',
      brand_example: 'Purely Elizabeth'
    },
    {
      name: 'Sprouted Rolled Oats',
      reason: 'Single whole-food ingredient with zero additives.'
    }
  ],
  score_breakdown: [
    {
      label: 'Red 40',
      delta: -18,
      reason: 'High-risk synthetic food coloring.',
      category: 'hazard'
    },
    {
      label: 'Declared Allergen: Peanuts',
      delta: -25,
      reason: 'Matches your allergy profile.',
      category: 'allergen'
    },
    {
      label: 'Whole Grain Fiber',
      delta: 2,
      reason: 'Beneficial soluble fiber content.',
      category: 'positive'
    }
  ],
  exercise_tip: 'Take a 10-minute brisk walk after eating to blunt glucose spikes.'
};

describe('Track 3: Interactive Report Scorecard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders NOVA badge, color-coded ingredient pills + legend, expandable score breakdown, swaps + copy button, nutrient blockers, metabolic tip, compare button, and hazard RESEARCH links', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    });
    const onCompareClick = vi.fn();

    render(<Report report={richReport} onCompareClick={onCompareClick} />);

    // 1. NOVA Ultra-Processed badge
    expect(screen.getByText(/NOVA 4 · Ultra-Processed/i)).toBeInTheDocument();

    // 2. Color-coded ingredient pills + 1-line color legend
    const ingredientsHeading = screen.getByText(/Ingredients Read From Label \(4\)/i);
    const ingredientsCard = ingredientsHeading.closest('div')!;
    expect(within(ingredientsCard).getByText('Flagged')).toBeInTheDocument();
    expect(within(ingredientsCard).getByText('Clean / Whole')).toBeInTheDocument();
    expect(within(ingredientsCard).getByText('Neutral')).toBeInTheDocument();

    const peanutPill = within(ingredientsCard).getByText('Peanuts').closest('span[data-ingredient-status]')!;
    expect(peanutPill).toHaveAttribute('data-ingredient-status', 'allergy');
    expect(within(peanutPill as HTMLElement).getByText('!')).toBeInTheDocument();

    const red40Pill = within(ingredientsCard).getByText('Red 40').closest('span[data-ingredient-status]')!;
    expect(red40Pill).toHaveAttribute('data-ingredient-status', 'hazard-high');

    const oatsPill = within(ingredientsCard).getByText('Rolled Oats').closest('span[data-ingredient-status]')!;
    expect(oatsPill).toHaveAttribute('data-ingredient-status', 'positive');

    const saltPill = within(ingredientsCard).getByText('Sea Salt').closest('span[data-ingredient-status]')!;
    expect(saltPill).toHaveAttribute('data-ingredient-status', 'neutral');

    // 3. Expandable "How This Score Was Calculated" card
    const breakdownToggle = screen.getByRole('button', { name: /How This Score Was Calculated/i });
    expect(breakdownToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(breakdownToggle);
    expect(breakdownToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Starting Score/i)).toBeInTheDocument();
    expect(screen.getByText('-18')).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.getByText(/High-risk synthetic food coloring/i)).toBeInTheDocument();

    // 4. Clean-Label Swaps + Copy Swap List button
    expect(screen.getByText(/Clean-Label Swaps/i)).toBeInTheDocument();
    expect(screen.getByText(/Organic Dye-Free Oat Clusters/i)).toBeInTheDocument();
    const copyBtn = screen.getByRole('button', { name: /Copy Swap List/i });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        'Organic Dye-Free Oat Clusters (e.g., Purely Elizabeth)\nSprouted Rolled Oats'
      );
      expect(screen.getByRole('button', { name: /Copied!/i })).toBeInTheDocument();
    });

    // 5. Nutrient Blockers card with pair, mechanism, advice, and clickable research link
    expect(screen.getByText(/Nutrient Blockers/i)).toBeInTheDocument();
    expect(screen.getByText(/Phytic Acid \+ Iron/i)).toBeInTheDocument();
    expect(screen.getByText(/Phytates bind non-heme iron/i)).toBeInTheDocument();
    expect(screen.getByText(/Pair with vitamin C rich fruit/i)).toBeInTheDocument();

    // 6. Clickable RESEARCH links & Source authority on hazard and blocker cards
    expect(screen.getByText(/Source: EFSA Scientific Panel/i)).toBeInTheDocument();
    const researchLinks = screen.getAllByRole('link', { name: /RESEARCH/i });
    expect(researchLinks.length).toBeGreaterThanOrEqual(2);
    expect(researchLinks[0]).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/17825405/');
    expect(researchLinks[1]).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/10799377/');

    // 7. Post-Meal Metabolic Tip
    expect(screen.getByText(/Post-Meal Metabolic Tip/i)).toBeInTheDocument();
    expect(screen.getByText(/10-minute brisk walk/i)).toBeInTheDocument();

    // 8. Share button & Compare With Another Scan CTA
    expect(screen.getByRole('button', { name: /Share @food\.chem\.intel Story Card/i })).toBeInTheDocument();
    const compareBtn = screen.getByRole('button', { name: /Compare With Another Scan/i });
    fireEvent.click(compareBtn);
    expect(onCompareClick).toHaveBeenCalledTimes(1);
  });

  it('auto-summarizes score breakdown when report.score_breakdown is omitted and renders NOVA 1 badge', () => {
    const cleanReport: AnalysisReport = {
      ...richReport,
      nova_group: 1,
      overall_score: 97,
      hazards: [],
      allergy_warnings: [],
      score_breakdown: undefined,
      substitutions: [],
      blockers: []
    };

    render(<Report report={cleanReport} />);
    expect(screen.getByText(/NOVA 1 · Whole Food/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compare With Another Scan/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /How This Score Was Calculated/i }));
    expect(screen.getByText('+2')).toBeInTheDocument();
  });
});

describe('Track 3: ProductCompareModal', () => {
  const historyEntries: HistoryEntry[] = [
    {
      id: 'scan-1',
      date: new Date('2026-12-20T12:00:00Z').getTime(),
      report: {
        product_name: 'Clean Oat Granola',
        nova_group: 1,
        overall_score: 92,
        ingredients_detected: ['Oats', 'Honey'],
        hazards: [],
        positives: [{ name: 'Whole Grain Fiber', benefit: 'Great fiber' }],
        blockers: [],
        substitutions: [],
        recalls: [],
        allergy_warnings: [],
        drug_interactions: [],
        exercise_tip: '',
        summary: 'Clean whole food granola.'
      }
    },
    {
      id: 'scan-2',
      date: new Date('2026-12-19T12:00:00Z').getTime(),
      report: {
        product_name: 'Neon Sugar Loops',
        nova_group: 4,
        overall_score: 58,
        ingredients_detected: ['Corn', 'Red 40', 'BHT', 'HFCS'],
        hazards: [
          { name: 'Red 40', risk_level: 'High', health_impact: 'Hyperactivity', verdict: 'Avoid' },
          { name: 'BHT', risk_level: 'Moderate', health_impact: 'Endocrine', verdict: 'Limit' },
          { name: 'HFCS', risk_level: 'High', health_impact: 'Metabolic', verdict: 'Avoid' }
        ],
        positives: [],
        blockers: [],
        substitutions: [],
        recalls: [],
        allergy_warnings: ['Contains declared allergen: Corn'],
        drug_interactions: [],
        exercise_tip: '',
        summary: 'Ultra-processed cereal.'
      }
    },
    {
      id: 'scan-3',
      date: new Date('2026-12-18T12:00:00Z').getTime(),
      report: {
        product_name: 'Plain Rolled Oats',
        nova_group: 1,
        overall_score: 92,
        ingredients_detected: ['Oats'],
        hazards: [],
        positives: [],
        blockers: [],
        substitutions: [],
        recalls: [],
        allergy_warnings: [],
        drug_interactions: [],
        exercise_tip: '',
        summary: 'Single ingredient oats.'
      }
    }
  ];

  it('renders side-by-side comparison, highlights Cleaner Pick, shows unique hazards, and updates verdict on dropdown change', () => {
    const onClose = vi.fn();
    render(
      <ProductCompareModal
        isOpen={true}
        history={historyEntries}
        onClose={onClose}
      />
    );

    const leftCard = screen.getByTestId('compare-card-product-a');
    const rightCard = screen.getByTestId('compare-card-product-b');

    // Clean Oat Granola (92) beats Neon Sugar Loops (58) by 34 points with 3 fewer flagged additives
    expect(within(leftCard).getByText('Cleaner Pick')).toBeInTheDocument();
    expect(within(rightCard).queryByText('Cleaner Pick')).not.toBeInTheDocument();
    expect(within(leftCard).getByText(/NOVA 1 · Whole Food/i)).toBeInTheDocument();
    expect(within(rightCard).getByText(/NOVA 4 · Ultra-Processed/i)).toBeInTheDocument();
    expect(within(rightCard).getByText('Red 40')).toBeInTheDocument();
    expect(within(rightCard).getByText('BHT')).toBeInTheDocument();
    expect(within(rightCard).getByText(/1 allergy · 0 drug/i)).toBeInTheDocument();

    const verdict = screen.getByTestId('compare-verdict');
    expect(verdict).toHaveTextContent(
      /Clean Oat Granola scores 34 points higher with 3 fewer flagged additives\./i
    );

    // Switch Product B to Plain Rolled Oats (92) -> should show Tie
    const selectB = screen.getByLabelText('Product B');
    fireEvent.change(selectB, { target: { value: 'scan-3' } });
    expect(within(leftCard).getByText('Tie')).toBeInTheDocument();
    expect(within(rightCard).getByText('Tie')).toBeInTheDocument();
    expect(screen.getByTestId('compare-verdict')).toHaveTextContent(/tie at 92\/100/i);

    fireEvent.click(screen.getByRole('button', { name: /Close comparison/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Track 3: Allergy-Aware & Filterable RecallsTab', () => {
  beforeEach(() => {
    clearRecallCache();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('filters by search text & risk level and highlights recalls matching user declared allergies', async () => {
    localStorage.setItem(
      'fci_auth_user',
      JSON.stringify({
        username: 'Maya Lin',
        email: 'maya@example.com',
        tier: UserTier.FREE,
        age: 29,
        weight: 135,
        height: "5'5\"",
        goal: 'General Health',
        activityLevel: 'Moderately Active',
        allergies: 'Peanuts, Dairy',
        medications: 'None'
      })
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        recalls: [
          {
            id: 'R-001',
            date: 'Dec 20, 2026',
            product_type: 'Food',
            brand_names: 'Sunrise Bakery',
            hazard: 'Undeclared Peanuts and Milk',
            risk_level: 'Critical',
            description: 'Chocolate Chip Cookies packaged without peanut warning.',
            action_required: 'Do not consume if allergic.'
          },
          {
            id: 'R-002',
            date: 'Dec 18, 2026',
            product_type: 'Food',
            brand_names: 'Valley Greens',
            hazard: 'Potential Salmonella contamination',
            risk_level: 'High',
            description: 'Fresh Organic Spinach 10oz Bag.',
            action_required: 'Discard immediately.'
          },
          {
            id: 'R-003',
            date: 'Dec 15, 2026',
            product_type: 'Food',
            brand_names: 'Canyon Spice Co',
            hazard: 'Mislabeling of net weight',
            risk_level: 'Moderate',
            description: 'Smoked Paprika Seasoning Jar.',
            action_required: 'Return for replacement.'
          }
        ]
      })
    });
    vi.stubGlobal('fetch', mockFetch);

    render(<RecallsTab />);

    // Wait for recalls and allergy profile alert banner
    expect(await screen.findByText('Sunrise Bakery')).toBeInTheDocument();
    expect(await screen.findByText(/Allergy Profile Alert: 1 live FDA recall matches your profile/i)).toBeInTheDocument();
    expect(screen.getByText(/Matches Your Allergy Profile/i)).toBeInTheDocument();

    // Filter by Risk Level: High
    fireEvent.click(screen.getByRole('button', { name: /^High$/i }));
    expect(screen.getByText('Valley Greens')).toBeInTheDocument();
    expect(screen.queryByText('Sunrise Bakery')).not.toBeInTheDocument();
    expect(screen.queryByText('Canyon Spice Co')).not.toBeInTheDocument();

    // Reset to All and filter by search text (hazard/brand)
    fireEvent.click(screen.getByRole('button', { name: /^All$/i }));
    const searchInput = screen.getByLabelText(/Search recalls/i);
    fireEvent.change(searchInput, { target: { value: 'paprika' } });
    expect(screen.getByText('Canyon Spice Co')).toBeInTheDocument();
    expect(screen.queryByText('Sunrise Bakery')).not.toBeInTheDocument();
    expect(screen.queryByText('Valley Greens')).not.toBeInTheDocument();

    // Clear search -> all 3 back
    fireEvent.click(screen.getByRole('button', { name: /Clear search/i }));
    expect(screen.getByText('Sunrise Bakery')).toBeInTheDocument();
    expect(screen.getByText('Valley Greens')).toBeInTheDocument();
    expect(screen.getByText('Canyon Spice Co')).toBeInTheDocument();
  });
});
