import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_1_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261220000001_initial_beta_schema.sql'
);
const MIGRATION_2_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261220000002_fix_scan_history_and_stripe_constraints.sql'
);

describe('Supabase Schema Contract (Free Tier & Security Hardening)', () => {
  const sql1 = readFileSync(MIGRATION_1_PATH, 'utf8');
  const sql2 = readFileSync(MIGRATION_2_PATH, 'utf8');
  const combined = `${sql1}\n${sql2}`;

  it('defines all 6 core beta tables with RLS enabled', () => {
    const tables = [
      'profiles',
      'scan_history',
      'food_logs',
      'daily_usage',
      'beta_feedback',
      'account_deletion_requests',
    ];
    for (const table of tables) {
      expect(combined).toMatch(new RegExp(`create table\\s+(?:if not exists\\s+)?public\\.${table}`, 'i'));
      expect(combined).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it('revokes anon table grants on every table and scopes profiles updates to non-billing columns', () => {
    for (const table of [
      'profiles',
      'scan_history',
      'food_logs',
      'daily_usage',
      'beta_feedback',
      'account_deletion_requests',
    ]) {
      expect(combined).toContain(`revoke all on table public.${table} from public, anon, authenticated;`);
    }
    expect(combined).toMatch(/grant update\s*\([^)]*username[^)]*allergies[^)]*medications[^)]*\)\s*on table public\.profiles to authenticated/i);
    expect(combined).not.toMatch(/grant update\s*\([^)]*tier[^)]*\)\s*on table public\.profiles to authenticated/i);
  });

  it('uses private.handle_new_user trigger and hardened increment_daily_usage RPC', () => {
    expect(combined).toContain('create or replace function private.handle_new_user()');
    expect(combined).toContain("set search_path = ''");
    expect(combined).toContain('create or replace function public.increment_daily_usage');
    expect(combined).toContain('auth.uid()');
  });

  it('adds non-partial unique constraint on scan_history (user_id, client_scan_id) and stripe_session_id replay index', () => {
    expect(sql2).toContain('scan_history_user_client_id_key');
    expect(sql2).toContain('unique (user_id, client_scan_id)');
    expect(sql2).toContain('profiles_stripe_session_id_uidx');
  });
});
