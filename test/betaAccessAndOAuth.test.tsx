// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateUserAccess, enforceAndConsumeAiQuota, checkAiQuota, consumeAiQuota } from '../api/_accessGate';
import AuthView from '../views/AuthView';
import AccessGateModal from '../components/AccessGateModal';

function createFakeSupabaseAdmin(opts: {
  user?: { id: string; email: string } | null;
  profile?: Record<string, any>;
  settings?: Record<string, any>;
  betaTesterRow?: Record<string, any> | null;
  usageRow?: Record<string, any> | null;
}) {
  const upserts: any[] = [];
  const client: any = {
    _upserts: upserts,
    auth: {
      getUser: vi.fn().mockResolvedValue(
        opts.user
          ? { data: { user: opts.user }, error: null }
          : { data: { user: null }, error: new Error('Invalid token') }
      )
    },
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: opts.profile ?? {}, error: null })
            })
          })
        };
      }
      if (table === 'app_access_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: opts.settings ?? {}, error: null })
            })
          })
        };
      }
      if (table === 'beta_testers') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: opts.betaTesterRow ?? null, error: null })
              })
            })
          })
        };
      }
      if (table === 'daily_usage') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: opts.usageRow ?? null, error: null })
              })
            })
          }),
          upsert: vi.fn(async (row: any) => {
            upserts.push(row);
            return { data: row, error: null };
          })
        };
      }
      return {};
    })
  };
  return client;
}

describe('Server-Side Auth Gate, Beta Allowlist/Code, Manual Cutoff & Google OAuth', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated requests with 401 AUTH_REQUIRED so clearing localStorage cannot reset scans', async () => {
    const admin = createFakeSupabaseAdmin({ user: null });
    const res = await evaluateUserAccess(admin, null);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    expect(res.code).toBe('AUTH_REQUIRED');
  });

  it('blocks users immediately when manual cutoff switch profiles.access_enabled = false', async () => {
    const admin = createFakeSupabaseAdmin({
      user: { id: 'u1', email: 'tester@gmail.com' },
      profile: { tier: 'FREE', access_enabled: false, beta_approved: true },
      settings: { beta_gate_enabled: true }
    });
    const res = await evaluateUserAccess(admin, 'valid-jwt');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
    expect(res.code).toBe('ACCESS_PAUSED');
  });

  it('requires beta allowlist email or beta_approved when beta_gate_enabled = true', async () => {
    const blockedAdmin = createFakeSupabaseAdmin({
      user: { id: 'u2', email: 'stranger@gmail.com' },
      profile: { tier: 'FREE', access_enabled: true, beta_approved: false },
      settings: { beta_gate_enabled: true },
      betaTesterRow: null
    });
    const blocked = await evaluateUserAccess(blockedAdmin, 'valid-jwt');
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(403);
    expect(blocked.code).toBe('BETA_ACCESS_REQUIRED');

    const allowlistedAdmin = createFakeSupabaseAdmin({
      user: { id: 'u3', email: 'invited@gmail.com' },
      profile: { tier: 'FREE', access_enabled: true, beta_approved: false },
      settings: { beta_gate_enabled: true },
      betaTesterRow: { id: 1, enabled: true }
    });
    const allowed = await evaluateUserAccess(allowlistedAdmin, 'valid-jwt');
    expect(allowed.ok).toBe(true);
    expect(allowed.betaApproved).toBe(true);
  });

  it('enforces and atomically increments server-side Postgres daily_usage limits', async () => {
    const underLimit = createFakeSupabaseAdmin({
      user: { id: 'u4', email: 'beta@gmail.com' },
      profile: { tier: 'FREE', access_enabled: true, beta_approved: true },
      settings: { beta_gate_enabled: true },
      usageRow: { scans_count: 2, generations_count: 0 }
    });
    const okRes = await enforceAndConsumeAiQuota(underLimit, 'valid-jwt', 'SCAN');
    expect(okRes.ok).toBe(true);
    expect(okRes.scansCount).toBe(3);
    expect(underLimit._upserts).toHaveLength(1);

    const atLimit = createFakeSupabaseAdmin({
      user: { id: 'u4', email: 'beta@gmail.com' },
      profile: { tier: 'FREE', access_enabled: true, beta_approved: true },
      settings: { beta_gate_enabled: true },
      usageRow: { scans_count: 3, generations_count: 0 }
    });
    const denied = await enforceAndConsumeAiQuota(atLimit, 'valid-jwt', 'SCAN');
    expect(denied.ok).toBe(false);
    expect(denied.status).toBe(429);
    expect(denied.code).toBe('DAILY_LIMIT_REACHED');
  });

  it('does not burn scan quota on SCAN_OCR pre-checks or before AI generation succeeds', async () => {
    const admin = createFakeSupabaseAdmin({
      user: { id: 'u5', email: 'tester@icloud.com' },
      profile: { tier: 'FREE', access_enabled: true, beta_approved: true },
      settings: { beta_gate_enabled: true },
      usageRow: { scans_count: 1, generations_count: 0 }
    });

    const ocrCheck = await checkAiQuota(admin, 'valid-jwt', 'SCAN_OCR');
    expect(ocrCheck.ok).toBe(true);
    await consumeAiQuota(admin, ocrCheck, 'SCAN_OCR');
    expect(admin._upserts).toHaveLength(0);

    const scanCheck = await checkAiQuota(admin, 'valid-jwt', 'SCAN');
    expect(scanCheck.ok).toBe(true);
    expect(admin._upserts).toHaveLength(0);

    const consumed = await consumeAiQuota(admin, scanCheck, 'SCAN');
    expect(consumed.scansCount).toBe(2);
    expect(admin._upserts).toHaveLength(1);
  });

  it('AuthView offers Continue with Google OAuth alongside Email/Password backup', () => {
    render(<AuthView onAuthSuccess={vi.fn()} onBackToGuest={vi.fn()} />);
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/enter your email address/i)).toBeInTheDocument();
  });

  it('AccessGateModal renders Beta Access Code form on BETA_ACCESS_REQUIRED and Trial Paused on ACCESS_PAUSED', () => {
    const { rerender } = render(
      <AccessGateModal
        isOpen={true}
        reason="BETA_ACCESS_REQUIRED"
        userEmail="invited@gmail.com"
        onClose={vi.fn()}
        onOpenAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onUnlocked={vi.fn()}
      />
    );
    expect(screen.getByText(/closed beta access/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/beta access code/i)).toBeInTheDocument();
    expect(screen.getByText('invited@gmail.com')).toBeInTheDocument();

    rerender(
      <AccessGateModal
        isOpen={true}
        reason="ACCESS_PAUSED"
        onClose={vi.fn()}
        onOpenAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onUnlocked={vi.fn()}
      />
    );
    expect(screen.getByText(/trial access paused/i)).toBeInTheDocument();
  });

  it('migration defines beta_testers allowlist, app_access_settings, and zero anon/authenticated grants', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261222000002_beta_access_gate_and_cutoff.sql'),
      'utf8'
    );
    expect(sql).toContain('access_enabled boolean not null default true');
    expect(sql).toContain('create table if not exists public.beta_testers');
    expect(sql).toContain('create table if not exists public.app_access_settings');
    expect(sql).toContain('revoke all on table public.beta_testers from public, anon, authenticated;');
    expect(sql).toContain('revoke all on table public.app_access_settings from public, anon, authenticated;');
  });
});
