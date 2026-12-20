// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import recallsHandler, { clearServerRecallsCache } from '../api/recalls';
import { fetchRealRecalls, clearRecallCache } from '../services/recallService';
import RecallsTab from '../views/RecallsTab';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
}

describe('Live FDA Recalls Proxy, Service & RecallsTab UI', () => {
  beforeEach(() => {
    clearServerRecallsCache();
    clearRecallCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('GET /api/recalls fetches OpenFDA sorted food recalls, normalizes items, and caches responses', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: { last_updated: '2026-12-09' },
        results: [
          {
            recall_number: 'H-0247-2027',
            report_date: '20261209',
            product_type: 'Food',
            recalling_firm: 'SK Food Group',
            reason_for_recall: 'Potential Listeria monocytogenes contamination',
            classification: 'Class I',
            product_description: 'Sausage Egg and Cheddar Cheese Biscuit Sandwich',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res1 = createMockRes();
    await recallsHandler({ method: 'GET', query: { limit: '5' } }, res1);
    expect(res1.statusCode).toBe(200);
    expect(res1.body.recalls).toHaveLength(1);
    expect(res1.body.recalls[0].brand_names).toBe('SK Food Group');
    expect(res1.body.recalls[0].risk_level).toBe('Critical');
    expect(res1.body.recalls[0].date).toBe('Dec 9, 2026');
    expect(res1.headers['Cache-Control']).toContain('s-maxage=1800');

    // Second request within TTL hits in-memory cache without calling OpenFDA again
    const res2 = createMockRes();
    await recallsHandler({ method: 'GET', query: { limit: '5' } }, res2);
    expect(res2.statusCode).toBe(200);
    expect(res2.body.cached).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('fetchRealRecalls uses same-origin /api/recalls proxy first', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        recalls: [
          {
            id: 'H-0239-2027',
            date: 'Dec 9, 2026',
            product_type: 'Food',
            brand_names: 'The H.T. Hackney Company',
            hazard: 'Foreign object: potential metal shavings',
            risk_level: 'High',
            description: 'Peanut Butter Cookie Dough Bites',
            action_required: 'Discard product or return to store.',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const recalls = await fetchRealRecalls(5);
    expect(recalls).toHaveLength(1);
    expect(recalls[0].brand_names).toBe('The H.T. Hackney Company');
    expect(mockFetch).toHaveBeenCalledWith('/api/recalls?limit=5', expect.any(Object));
  });

  it('RecallsTab renders live recall cards and shows a Retry state when the feed fails', async () => {
    // First simulate failure -> Retry button must appear instead of blank screen
    const failingFetch = vi.fn().mockRejectedValue(new Error('network error'));
    vi.stubGlobal('fetch', failingFetch);

    render(<RecallsTab />);
    expect(await screen.findByText(/recalls temporarily unavailable/i)).toBeInTheDocument();

    // Now simulate recovery and click Retry
    const workingFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        recalls: [
          {
            id: 'H-0247-2027',
            date: 'Dec 9, 2026',
            product_type: 'Food',
            brand_names: 'SK Food Group',
            hazard: 'Potential Listeria monocytogenes contamination',
            risk_level: 'Critical',
            description: 'Sausage Egg and Cheddar Cheese Biscuit Sandwich',
            action_required: 'DO NOT CONSUME.',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', workingFetch);

    fireEvent.click(screen.getByRole('button', { name: /retry recall feed/i }));
    await waitFor(() => {
      expect(screen.getByText('SK Food Group')).toBeInTheDocument();
    });
    expect(screen.getByText(/critical risk/i)).toBeInTheDocument();
  });
});
