import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  computePantryInsights,
  computeActiveStreakDays,
  computeTopRecurringHazards,
  scoreToPantryGrade,
} from '../services/insightsEngine';
import { HistoryEntry } from '../types';

const MS_PER_DAY = 86_400_000;

const makeEntry = (
  id: string,
  score: number,
  date: number,
  hazardNames: string[] = []
): HistoryEntry => ({
  id,
  date,
  report: {
    timestamp: date,
    product_name: `Product ${id}`,
    ingredients_detected: ['Water', ...hazardNames],
    hazards: hazardNames.map((name) => ({
      name,
      risk_level: 'MODERATE',
      health_impact: 'Sample impact',
      verdict: 'CAUTION',
    })),
    positives: [],
    blockers: [],
    substitutions: [],
    recalls: [],
    exercise_tip: 'Walk 10 minutes',
    summary: 'Summary text',
    overall_score: score,
  },
});

describe('Pantry Insights Engine & Vite Code-Splitting', () => {
  it('returns neutral empty insights when history is empty', () => {
    const insights = computePantryInsights([]);
    expect(insights).toEqual({
      totalScans: 0,
      averageScore: null,
      grade: null,
      cleanPicksCount: 0,
      avoidCount: 0,
      activeStreakDays: 0,
      topRecurringHazards: [],
    });
  });

  it('computes average score, letter grade, cleanPicksCount (>=80), and avoidCount (<50) for mixed scores', () => {
    const now = new Date(2026, 11, 24, 14, 0, 0).getTime();
    const history: HistoryEntry[] = [
      makeEntry('1', 92, now), // clean pick
      makeEntry('2', 80, now - MS_PER_DAY), // clean pick boundary
      makeEntry('3', 65, now - 2 * MS_PER_DAY), // middle
      makeEntry('4', 49, now - 3 * MS_PER_DAY), // avoid boundary
      makeEntry('5', 30, now - 4 * MS_PER_DAY), // avoid
    ];

    const insights = computePantryInsights(history, now);
    // (92 + 80 + 65 + 49 + 30) / 5 = 316 / 5 = 63.2 -> 63 -> Grade C
    expect(insights.totalScans).toBe(5);
    expect(insights.averageScore).toBe(63);
    expect(insights.grade).toBe('C');
    expect(insights.cleanPicksCount).toBe(2);
    expect(insights.avoidCount).toBe(2);
    expect(insights.activeStreakDays).toBe(5);
  });

  it('maps letter grade thresholds accurately across A/B/C/D/F boundaries', () => {
    expect(scoreToPantryGrade(100)).toBe('A');
    expect(scoreToPantryGrade(85)).toBe('A');
    expect(scoreToPantryGrade(84)).toBe('B');
    expect(scoreToPantryGrade(70)).toBe('B');
    expect(scoreToPantryGrade(69)).toBe('C');
    expect(scoreToPantryGrade(55)).toBe('C');
    expect(scoreToPantryGrade(54)).toBe('D');
    expect(scoreToPantryGrade(40)).toBe('D');
    expect(scoreToPantryGrade(39)).toBe('F');
    expect(scoreToPantryGrade(0)).toBe('F');
  });

  it('calculates multi-day scan streaks accurately including same-day duplicates, yesterday anchor, and gaps', () => {
    const now = new Date(2026, 11, 24, 15, 30, 0).getTime();

    // Multiple scans on same day + consecutive days ending today => 3-day streak
    const streakToday = [
      makeEntry('a', 85, now),
      makeEntry('b', 78, now - 2 * 60 * 60 * 1000), // same calendar day
      makeEntry('c', 72, now - MS_PER_DAY),
      makeEntry('d', 90, now - 2 * MS_PER_DAY),
    ];
    expect(computeActiveStreakDays(streakToday, now)).toBe(3);

    // Streak ending yesterday (no scan yet today) remains active
    const streakYesterday = [
      makeEntry('y1', 88, now - MS_PER_DAY),
      makeEntry('y2', 82, now - 2 * MS_PER_DAY),
    ];
    expect(computeActiveStreakDays(streakYesterday, now)).toBe(2);

    // Gap yesterday breaks older run even when today has a scan => 1
    const streakWithGap = [
      makeEntry('g1', 90, now),
      makeEntry('g2', 75, now - 2 * MS_PER_DAY),
      makeEntry('g3', 70, now - 3 * MS_PER_DAY),
    ];
    expect(computeActiveStreakDays(streakWithGap, now)).toBe(1);

    // Last scan 2+ days ago => streak expired (0)
    const expiredStreak = [
      makeEntry('e1', 80, now - 2 * MS_PER_DAY),
      makeEntry('e2', 85, now - 3 * MS_PER_DAY),
    ];
    expect(computeActiveStreakDays(expiredStreak, now)).toBe(0);
  });

  it('sorts topRecurringHazards descending, deduplicates within each scan, and caps at top 3', () => {
    const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
    const history: HistoryEntry[] = [
      makeEntry('1', 45, now, ['Red 40', 'red 40', 'High Fructose Corn Syrup', 'BHT']),
      makeEntry('2', 52, now, ['Red 40', 'Yellow 5', 'High Fructose Corn Syrup']),
      makeEntry('3', 40, now, ['Red 40', 'Yellow 5', 'TBHQ']),
      makeEntry('4', 55, now, ['Yellow 5', 'Red 40']),
      makeEntry('5', 60, now, ['High Fructose Corn Syrup', 'TBHQ']),
    ];

    const topHazards = computeTopRecurringHazards(history);
    expect(topHazards).toEqual([
      { name: 'Red 40', count: 4 },
      { name: 'High Fructose Corn Syrup', count: 3 },
      { name: 'Yellow 5', count: 3 },
    ]);

    const insights = computePantryInsights(history, now);
    expect(insights.topRecurringHazards).toHaveLength(3);
    expect(insights.topRecurringHazards[0]).toEqual({ name: 'Red 40', count: 4 });
  });

  it('configures manualChunks in vite.config.ts while preserving Supabase public defines without leaking secrets', () => {
    const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');

    expect(viteConfig).toContain('manualChunks');
    expect(viteConfig).toContain('vendor-react');
    expect(viteConfig).toContain('vendor-supabase');
    expect(viteConfig).toContain('vendor-icons');
    expect(viteConfig).toContain('vendor-utils');

    expect(viteConfig).toContain('__HEALTH_IN_CHECK_SUPABASE_URL__');
    expect(viteConfig).toContain('__HEALTH_IN_CHECK_SUPABASE_KEY__');
    expect(viteConfig).not.toContain('SUPABASE_SECRET_KEY');
    expect(viteConfig).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(viteConfig).not.toContain('GEMINI_API_KEY');
  });
});
