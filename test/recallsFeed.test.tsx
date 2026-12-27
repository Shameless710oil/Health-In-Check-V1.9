// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import recallsHandler, {
  clearServerRecallsCache,
  parseFDADailyRss,
  mergeAndSortRecalls,
} from '../api/recalls';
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

const SAMPLE_FDA_RSS_XML = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <title>Food and Drugs Administration--Recalls/Safety Alerts</title>
    <item>
      <title>Ballerina Farm Issues Voluntary Recall on Tomato Relish and Chunky Pear &amp; Apple Sauce Because of Possible Health Risk</title>
      <link>http://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/ballerina-farm-relish</link>
      <description>Ballerina Farm is voluntarily recalling all jars of Tomato Relish and Chunky Pear &amp;amp; Apple Sauce because they have the potential to be contaminated with Clostridium botulinum, a bacterium that can cause life-threatening illness.</description>
      <pubDate>Thu, 24 Dec 2026 19:23:00 EST</pubDate>
    </item>
    <item>
      <title>RAWR Recalls One Lot of Chicken Eats Frozen Raw Cat Food Because of Possible Salmonella Health Risk</title>
      <link>http://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/rawr-cat-food</link>
      <description>Like A Lion LLC DBA RAWR is recalling one lot of Chicken Eats frozen raw cat food because of Salmonella.</description>
      <pubDate>Tue, 22 Dec 2026 16:14:00 EST</pubDate>
    </item>
    <item>
      <title>Church Brothers Farms Recalls Limited Quantity of Little Gems Salad Kit Due to Undeclared Egg</title>
      <link>http://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/church-brothers-salad</link>
      <description>Church Brothers Farms is recalling Little Gems Salad Kit because it may contain undeclared egg.</description>
      <pubDate>Tue, 22 Dec 2026 16:24:00 EST</pubDate>
    </item>
    <item>
      <title>B. Braun Medical Inc. Issues Nationwide Recall of Certain B3 Low Volume Bloodlines Due to Potential Blood Leakage</title>
      <link>http://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/b-braun-bloodlines</link>
      <description>Medical device recall for B3 Low Volume Bloodlines.</description>
      <pubDate>Mon, 14 Dec 2026 13:11:00 EST</pubDate>
    </item>
    <item>
      <title>Gland Pharma Ltd. Issues Voluntary Nationwide Recall for Phytonadione Injectable Emulsion, USP 10 mg/mL, Single-Dose Ampul</title>
      <link>http://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/gland-pharma-ampul</link>
      <description>Injectable pharmaceutical recall.</description>
      <pubDate>Mon, 07 Dec 2026 00:00:00 EST</pubDate>
    </item>
  </channel>
</rss>`;

describe('Live FDA Recalls Proxy, Daily RSS + Weekly OpenFDA Merge, Service & RecallsTab UI', () => {
  beforeEach(() => {
    clearServerRecallsCache();
    clearRecallCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('parseFDADailyRss filters out pet food, medical devices, and pharma while keeping human food recalls with clean https links', () => {
    const parsed = parseFDADailyRss(SAMPLE_FDA_RSS_XML);
    expect(parsed).toHaveLength(2);

    expect(parsed[0].brand_names).toBe('Ballerina Farm');
    expect(parsed[0].date).toBe('Dec 24, 2026');
    expect(parsed[0].hazard).toContain('Clostridium botulinum');
    expect(parsed[0].description).toContain('Chunky Pear & Apple Sauce');
    expect(parsed[0].risk_level).toBe('Critical');
    expect(parsed[0].source).toBe('fda-daily');
    expect(parsed[0].source_url).toBe(
      'https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/ballerina-farm-relish'
    );

    expect(parsed[1].brand_names).toBe('Church Brothers Farms');
    expect(parsed[1].hazard).toMatch(/undeclared egg/i);
    expect(parsed[1].risk_level).toBe('Critical');
  });

  it('GET /api/recalls merges Daily FDA RSS and Weekly OpenFDA newest-first and caches responses', async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes('rss-feeds/recalls/rss.xml')) {
        return {
          ok: true,
          text: async () => SAMPLE_FDA_RSS_XML,
        };
      }
      return {
        ok: true,
        json: async () => ({
          meta: { last_updated: '2026-12-16' },
          results: [
            {
              recall_number: 'H-0247-2027',
              report_date: '20261216',
              product_type: 'Food',
              recalling_firm: 'SK Food Group',
              reason_for_recall: 'Potential Listeria monocytogenes contamination',
              classification: 'Class I',
              product_description: 'Sausage Egg and Cheddar Cheese Biscuit Sandwich',
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    const res1 = createMockRes();
    await recallsHandler({ method: 'GET', query: { limit: '10' } }, res1);
    expect(res1.statusCode).toBe(200);
    expect(res1.body.source).toBe('fda-daily+openfda');
    expect(res1.body.recalls).toHaveLength(3);
    // Daily Dec 24/22 alerts sort ahead of Weekly Dec 16 enforcement report
    expect(res1.body.recalls[0].brand_names).toBe('Ballerina Farm');
    expect(res1.body.recalls[0].source).toBe('fda-daily');
    expect(res1.body.recalls[1].brand_names).toBe('Church Brothers Farms');
    expect(res1.body.recalls[2].brand_names).toBe('SK Food Group');
    expect(res1.body.recalls[2].source).toBe('openfda');
    expect(res1.body.recalls[2].date).toBe('Dec 16, 2026');
    expect(res1.body.lastUpdated).toBe('2026-12-24');
    expect(res1.headers['Cache-Control']).toContain('s-maxage=900');

    // Second request within TTL hits in-memory cache without calling either upstream again
    const callsAfterFirst = mockFetch.mock.calls.length;
    const res2 = createMockRes();
    await recallsHandler({ method: 'GET', query: { limit: '10' } }, res2);
    expect(res2.statusCode).toBe(200);
    expect(res2.body.cached).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(callsAfterFirst);
  });

  it('GET /api/recalls still succeeds with OpenFDA weekly data if FDA Daily RSS is unreachable', async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes('rss-feeds/recalls/rss.xml')) {
        throw new Error('RSS timeout');
      }
      return {
        ok: true,
        json: async () => ({
          meta: { last_updated: '2026-12-16' },
          results: [
            {
              recall_number: 'H-0247-2027',
              report_date: '20261216',
              product_type: 'Food',
              recalling_firm: 'SK Food Group',
              reason_for_recall: 'Potential Listeria monocytogenes contamination',
              classification: 'Class I',
              product_description: 'Sausage Egg and Cheddar Cheese Biscuit Sandwich',
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = createMockRes();
    await recallsHandler({ method: 'GET', query: { limit: '5' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.source).toBe('openfda');
    expect(res.body.recalls).toHaveLength(1);
    expect(res.body.recalls[0].brand_names).toBe('SK Food Group');
  });

  it('mergeAndSortRecalls deduplicates overlapping recalls across daily RSS and weekly OpenFDA and keeps official FDA link', () => {
    const merged = mergeAndSortRecalls(
      [
        {
          id: 'FDA-DAILY-20261222-church-brothers',
          date: 'Dec 22, 2026',
          product_type: 'Food · Daily Alert',
          brand_names: 'Church Brothers Farms',
          hazard: 'Undeclared egg',
          risk_level: 'Critical',
          description: 'Little Gems Salad Kit Champagne due to undeclared egg.',
          action_required: 'DO NOT CONSUME.',
          source: 'fda-daily',
          source_url: 'https://www.fda.gov/safety/recalls/church-brothers',
        },
      ],
      [
        {
          id: 'H-0301-2027',
          date: 'Dec 23, 2026',
          product_type: 'Food',
          brand_names: 'Church Brothers Farms, LLC',
          hazard: 'Undeclared egg allergen in salad kit',
          risk_level: 'Critical',
          description: 'Little Gems Salad Kit Champagne dressing packet contains undeclared egg.',
          action_required: 'DO NOT CONSUME.',
          source: 'openfda',
        },
      ],
      10
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].source_url).toBe('https://www.fda.gov/safety/recalls/church-brothers');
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

  it('RecallsTab renders live daily & weekly recall cards with Official FDA Notice links and shows Retry on failure', async () => {
    // First simulate failure -> Retry button must appear instead of blank screen
    const failingFetch = vi.fn().mockRejectedValue(new Error('network error'));
    vi.stubGlobal('fetch', failingFetch);

    render(<RecallsTab />);
    expect(await screen.findByText(/recalls temporarily unavailable/i)).toBeInTheDocument();

    // Now simulate recovery with both a daily alert and a weekly enforcement recall
    const workingFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        recalls: [
          {
            id: 'FDA-DAILY-20261224-ballerina',
            date: 'Dec 24, 2026',
            product_type: 'Food · Daily Alert',
            brand_names: 'Ballerina Farm',
            hazard: 'Potential Clostridium botulinum contamination',
            risk_level: 'Critical',
            description: 'Tomato Relish and Chunky Pear & Apple Sauce',
            action_required: 'DO NOT CONSUME.',
            source: 'fda-daily',
            source_url: 'https://www.fda.gov/safety/recalls/ballerina-farm',
          },
          {
            id: 'H-0247-2027',
            date: 'Dec 16, 2026',
            product_type: 'Food',
            brand_names: 'SK Food Group',
            hazard: 'Potential Listeria monocytogenes contamination',
            risk_level: 'Critical',
            description: 'Sausage Egg and Cheddar Cheese Biscuit Sandwich',
            action_required: 'DO NOT CONSUME.',
            source: 'openfda',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', workingFetch);

    fireEvent.click(screen.getByRole('button', { name: /retry recall feed/i }));
    await waitFor(() => {
      expect(screen.getByText('Ballerina Farm')).toBeInTheDocument();
      expect(screen.getByText('SK Food Group')).toBeInTheDocument();
    });
    expect(screen.getByText('Daily Alert')).toBeInTheDocument();
    const noticeLink = screen.getByRole('link', { name: /official fda notice/i });
    expect(noticeLink).toHaveAttribute('href', 'https://www.fda.gov/safety/recalls/ballerina-farm');
  });
});
