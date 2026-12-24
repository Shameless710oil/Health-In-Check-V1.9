import { HistoryEntry } from '../types';

export type PantryGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface RecurringHazard {
  name: string;
  count: number;
}

export interface PantryInsights {
  totalScans: number;
  averageScore: number | null;
  grade: PantryGrade | null;
  cleanPicksCount: number;
  avoidCount: number;
  activeStreakDays: number;
  topRecurringHazards: RecurringHazard[];
}

const MS_PER_DAY = 86_400_000;

/**
 * Maps a 0–100 pantry health score to a letter grade.
 * A >= 85, B >= 70, C >= 55, D >= 40, F < 40.
 */
export const scoreToPantryGrade = (score: number): PantryGrade => {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 55) return 'C';
  if (score >= 40) return 'D';
  return 'F';
};

/**
 * Converts a Unix timestamp (ms) into a DST-safe local calendar day integer.
 * Adjacent local calendar dates always differ by exactly 1.
 */
const toCalendarDayIndex = (timestampMs: number): number | null => {
  if (!Number.isFinite(timestampMs)) return null;
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY
  );
};

/**
 * Computes the number of consecutive calendar days with at least one scan,
 * anchored on today or yesterday. Returns 0 if no scan occurred today or yesterday.
 */
export const computeActiveStreakDays = (
  history: HistoryEntry[],
  nowMs: number = Date.now()
): number => {
  if (!Array.isArray(history) || history.length === 0) return 0;

  const todayIndex = toCalendarDayIndex(nowMs);
  if (todayIndex === null) return 0;

  const scannedDays = new Set<number>();
  for (const entry of history) {
    const rawDate =
      typeof entry?.date === 'number'
        ? entry.date
        : typeof entry?.report?.timestamp === 'number'
          ? entry.report.timestamp
          : NaN;
    const dayIndex = toCalendarDayIndex(rawDate);
    if (dayIndex !== null) {
      scannedDays.add(dayIndex);
    }
  }

  let cursor: number;
  if (scannedDays.has(todayIndex)) {
    cursor = todayIndex;
  } else if (scannedDays.has(todayIndex - 1)) {
    cursor = todayIndex - 1;
  } else {
    return 0;
  }

  let streak = 0;
  while (scannedDays.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }

  return streak;
};

/**
 * Aggregates the most frequently flagged additives across scan history.
 * Deduplicates repeat mentions within the same scan and merges case variants.
 */
export const computeTopRecurringHazards = (
  history: HistoryEntry[],
  limit: number = 3
): RecurringHazard[] => {
  if (!Array.isArray(history) || history.length === 0 || limit <= 0) return [];

  const counts = new Map<string, { name: string; count: number }>();

  for (const entry of history) {
    const hazards = entry?.report?.hazards;
    if (!Array.isArray(hazards) || hazards.length === 0) continue;

    const seenInEntry = new Set<string>();
    for (const hazard of hazards) {
      const displayName = typeof hazard?.name === 'string' ? hazard.name.trim() : '';
      if (!displayName) continue;

      const normalizedKey = displayName.toLowerCase();
      if (seenInEntry.has(normalizedKey)) continue;
      seenInEntry.add(normalizedKey);

      const existing = counts.get(normalizedKey);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(normalizedKey, { name: displayName, count: 1 });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
};

/**
 * Computes pantry-level health analytics, streaks, and recurring additive insights
 * from a user's scan history.
 */
export const computePantryInsights = (
  history: HistoryEntry[],
  nowMs: number = Date.now()
): PantryInsights => {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      totalScans: 0,
      averageScore: null,
      grade: null,
      cleanPicksCount: 0,
      avoidCount: 0,
      activeStreakDays: 0,
      topRecurringHazards: [],
    };
  }

  let scoreSum = 0;
  let validScores = 0;
  let cleanPicksCount = 0;
  let avoidCount = 0;

  for (const entry of history) {
    const rawScore = entry?.report?.overall_score;
    if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) continue;

    const clamped = Math.max(0, Math.min(100, rawScore));
    scoreSum += clamped;
    validScores += 1;

    if (clamped >= 80) {
      cleanPicksCount += 1;
    } else if (clamped < 50) {
      avoidCount += 1;
    }
  }

  const averageScore = validScores > 0 ? Math.round(scoreSum / validScores) : null;
  const grade = averageScore !== null ? scoreToPantryGrade(averageScore) : null;

  return {
    totalScans: history.length,
    averageScore,
    grade,
    cleanPicksCount,
    avoidCount,
    activeStreakDays: computeActiveStreakDays(history, nowMs),
    topRecurringHazards: computeTopRecurringHazards(history, 3),
  };
};
