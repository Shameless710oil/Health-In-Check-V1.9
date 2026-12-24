// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  getUserProfile,
  saveUserProfile,
  getHistory,
  saveReport,
  getFoodLog,
  saveFoodLog,
  getLogsForPeriod,
  clearLocalUserData,
  isStrictCloudPrivacyMode,
  scrubSignedOutLocalData,
  rowToUserProfile,
} from '../services/storageService';
import { UserTier } from '../types';

describe('Storage Service Local Vault, Period Queries & Data Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists profile fields locally including allergies, medications, and username', async () => {
    const current = await getUserProfile();
    await saveUserProfile({
      ...current,
      username: 'Jordan Rivera',
      age: 34,
      weight: 175,
      allergies: 'Peanuts, Shellfish',
      medications: 'Lisinopril',
      tier: UserTier.FREE,
    });

    const loaded = await getUserProfile();
    expect(loaded.username).toBe('Jordan Rivera');
    expect(loaded.age).toBe(34);
    expect(loaded.allergies).toBe('Peanuts, Shellfish');
    expect(loaded.medications).toBe('Lisinopril');
  });

  it('maps snake_case Supabase profile rows cleanly via rowToUserProfile', () => {
    const mapped = rowToUserProfile({
      email: 'beta@example.com',
      username: 'Maya',
      tier: 'PASS',
      tier_expires_at: '2027-01-15T00:00:00.000Z',
      activity_level: 'Very Active',
      goal: 'Weight Loss',
      age: 29,
      weight: 140,
      height: "5'6",
      allergies: 'Peanuts',
      medications: 'None',
    });

    expect(mapped.username).toBe('Maya');
    expect(mapped.tier).toBe(UserTier.PASS);
    expect(mapped.activityLevel).toBe('Very Active');
    expect(mapped.tierExpiresAt).toBe(Date.parse('2027-01-15T00:00:00.000Z'));
  });

  it('stores scans and food logs and queries date periods accurately', async () => {
    const today = new Date().toISOString().split('T')[0];

    await saveReport({
      product_name: 'Almond Protein Bar',
      overall_score: 82,
      overall_risk: 'LOW',
      summary: 'High protein, moderate fiber.',
      ingredients: [],
      allergen_alerts: [],
      medication_interactions: [],
    } as any);

    await saveFoodLog({
      date: today,
      breakfast: 'Almond Protein Bar',
      lunch: 'Grilled Chicken Salad',
      dinner: '',
      snack: '',
      waterIntake: 6,
    });

    const scans = await getHistory();
    expect(scans).toHaveLength(1);
    expect(scans[0].report.product_name).toBe('Almond Protein Bar');

    const todayLog = await getFoodLog(today);
    expect(todayLog.breakfast).toBe('Almond Protein Bar');

    const start = new Date();
    start.setDate(start.getDate() - 6);
    const weekLogs = await getLogsForPeriod(start, new Date());
    expect(weekLogs.length).toBeGreaterThanOrEqual(1);
    expect(weekLogs[0].breakfast).toBe('Almond Protein Bar');
  });

  it('clearLocalUserData removes all local user buffers and Supabase auth tokens on sign-out', async () => {
    localStorage.setItem('fci_auth_user', JSON.stringify({ username: 'Alice' }));
    localStorage.setItem('fci_scan_history', JSON.stringify([{ id: 's1' }]));
    localStorage.setItem('fci_food_log', JSON.stringify({ '2026-12-20': { breakfast: 'Eggs' } }));
    localStorage.setItem('fci_mock_session', JSON.stringify({ id: 'mock' }));
    localStorage.setItem('fci_usage_2026-12-20', JSON.stringify({ scans: 2, generations: 1 }));
    localStorage.setItem('sb-pakdaprtlaokufychmcx-auth-token', JSON.stringify({ access_token: 'abc' }));

    clearLocalUserData({ clearSupabaseAuthTokens: true });

    expect(localStorage.getItem('fci_auth_user')).toBeNull();
    expect(localStorage.getItem('fci_scan_history')).toBeNull();
    expect(localStorage.getItem('fci_food_log')).toBeNull();
    expect(localStorage.getItem('fci_mock_session')).toBeNull();
    expect(localStorage.getItem('fci_usage_2026-12-20')).toBeNull();
    expect(localStorage.getItem('sb-pakdaprtlaokufychmcx-auth-token')).toBeNull();
  });

  it('enforces strict cloud privacy mode on real Supabase URLs and scrubs legacy local profile buffers', () => {
    expect(isStrictCloudPrivacyMode('https://pakdaprtlaokufychmcx.supabase.co')).toBe(true);
    expect(isStrictCloudPrivacyMode('https://test-supabase-url.supabase.co')).toBe(false);

    localStorage.setItem('fci_auth_user', JSON.stringify({ username: 'Private Name', allergies: 'Peanuts' }));
    localStorage.setItem('sb-pakdaprtlaokufychmcx-auth-token', JSON.stringify({ access_token: 'keep' }));
    scrubSignedOutLocalData();
    expect(localStorage.getItem('fci_auth_user')).toBeNull();
    expect(localStorage.getItem('sb-pakdaprtlaokufychmcx-auth-token')).not.toBeNull();
  });
});
