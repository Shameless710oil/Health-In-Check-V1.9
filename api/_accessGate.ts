import type { SupabaseClient } from '@supabase/supabase-js';

export type AccessErrorCode =
  | 'AUTH_REQUIRED'
  | 'ACCESS_PAUSED'
  | 'BETA_ACCESS_REQUIRED'
  | 'DAILY_LIMIT_REACHED';

export type AiActionType = 'SCAN' | 'SCAN_OCR' | 'SCAN_ANALYSIS' | 'GENERATE' | 'GENERATE_ANALYSIS';

export interface AccessEvaluation {
  ok: boolean;
  status: number;
  code?: AccessErrorCode;
  error?: string;
  userId?: string;
  email?: string;
  effectiveTier?: string;
  accessEnabled?: boolean;
  betaGateEnabled?: boolean;
  betaApproved?: boolean;
  scansCount?: number;
  generationsCount?: number;
  scansLimit?: number;
  generationsLimit?: number;
}

const TIER_LIMITS: Record<string, { scans: number; generations: number }> = {
  FREE: { scans: 3, generations: 3 },
  STANDARD: { scans: 15, generations: 15 },
  PASS: { scans: 50, generations: 50 },
  ULTRA: { scans: -1, generations: -1 }
};

export function extractBearerToken(req: any): string | null {
  const header = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function resolveEffectiveTier(rawTier?: string | null, tierExpiresAt?: string | number | null): string {
  const normalized = String(rawTier || 'FREE').toUpperCase();
  if (normalized === 'PASS' && tierExpiresAt) {
    const expiryMs = typeof tierExpiresAt === 'number' ? tierExpiresAt : Date.parse(String(tierExpiresAt));
    if (Number.isFinite(expiryMs) && Date.now() > expiryMs) {
      return 'FREE';
    }
  }
  return TIER_LIMITS[normalized] ? normalized : 'FREE';
}

export function getTodayUtcDate(): string {
  return new Date().toISOString().split('T')[0];
}

export async function evaluateUserAccess(
  supabaseAdmin: SupabaseClient,
  token: string | null
): Promise<AccessEvaluation> {
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'Please sign in with Google or email to use AI scanning and meal analysis.'
    };
  }

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user?.id) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'Your session expired. Please sign in again.'
    };
  }

  const userId = userData.user.id;
  const userEmail = String(userData.user.email || '').trim().toLowerCase();
  const today = getTodayUtcDate();

  const [profileRes, settingsRes, usageRes, allowRes] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('email, tier, tier_expires_at, access_enabled, beta_approved')
      .eq('id', userId)
      .maybeSingle(),
    supabaseAdmin
      .from('app_access_settings')
      .select('beta_gate_enabled, beta_access_code')
      .eq('id', 1)
      .maybeSingle(),
    supabaseAdmin
      .from('daily_usage')
      .select('scans_count, generations_count')
      .eq('user_id', userId)
      .eq('usage_date', today)
      .maybeSingle(),
    userEmail
      ? supabaseAdmin
          .from('beta_testers')
          .select('id, enabled')
          .eq('email', userEmail)
          .eq('enabled', true)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);

  const profileRow: any = profileRes.data || {};
  const settingsRow: any = settingsRes.data || {};
  const usageRow: any = usageRes.data || null;
  const allowRow: any = allowRes.data || null;

  const effectiveTier = resolveEffectiveTier(profileRow.tier, profileRow.tier_expires_at);
  const accessEnabled = profileRow.access_enabled !== false;
  const betaGateEnabled = settingsRow.beta_gate_enabled === true;
  let betaApproved = profileRow.beta_approved === true || Boolean(allowRow);

  // Check manual per-user cutoff switch first
  if (!accessEnabled) {
    return {
      ok: false,
      status: 403,
      code: 'ACCESS_PAUSED',
      error: 'Your free trial access has ended. Please upgrade your plan to continue.',
      userId,
      email: userEmail,
      effectiveTier,
      accessEnabled: false,
      betaGateEnabled,
      betaApproved
    };
  }

  // Check Closed Beta gate (paid tiers bypass beta gate automatically)
  const isPaidTier = effectiveTier === 'STANDARD' || effectiveTier === 'PASS' || effectiveTier === 'ULTRA';
  if (betaGateEnabled && !isPaidTier && !betaApproved) {
    return {
      ok: false,
      status: 403,
      code: 'BETA_ACCESS_REQUIRED',
      error: 'Closed Beta access is required. Enter your beta access code or sign in with your invited email.',
      userId,
      email: userEmail,
      effectiveTier,
      accessEnabled: true,
      betaGateEnabled: true,
      betaApproved: false
    };
  }

  const scansCount = Number(usageRow?.scans_count || 0);
  const generationsCount = Number(usageRow?.generations_count || 0);
  const limits = TIER_LIMITS[effectiveTier] || TIER_LIMITS.FREE;

  return {
    ok: true,
    status: 200,
    userId,
    email: userEmail,
    effectiveTier,
    accessEnabled: true,
    betaGateEnabled,
    betaApproved: betaApproved || isPaidTier,
    scansCount,
    generationsCount,
    scansLimit: limits.scans,
    generationsLimit: limits.generations
  };
}

export async function checkAiQuota(
  supabaseAdmin: SupabaseClient,
  token: string | null,
  actionType: AiActionType = 'GENERATE'
): Promise<AccessEvaluation> {
  const access = await evaluateUserAccess(supabaseAdmin, token);
  if (!access.ok || !access.userId) {
    return access;
  }

  const scansCount = access.scansCount || 0;
  const generationsCount = access.generationsCount || 0;
  const scansLimit = access.scansLimit ?? 3;
  const generationsLimit = access.generationsLimit ?? 3;

  if (actionType === 'SCAN' || actionType === 'SCAN_OCR') {
    if (scansLimit !== -1 && scansCount >= scansLimit) {
      return {
        ...access,
        ok: false,
        status: 429,
        code: 'DAILY_LIMIT_REACHED',
        error: `Daily scan limit reached (${scansLimit}/day on ${access.effectiveTier}). Come back tomorrow or upgrade.`
      };
    }
    return access;
  }

  if (actionType === 'SCAN_ANALYSIS') {
    if (scansLimit !== -1 && scansCount > scansLimit) {
      return {
        ...access,
        ok: false,
        status: 429,
        code: 'DAILY_LIMIT_REACHED',
        error: `Daily scan limit reached (${scansLimit}/day on ${access.effectiveTier}).`
      };
    }
    return access;
  }

  if (actionType === 'GENERATE') {
    if (generationsLimit !== -1 && generationsCount >= generationsLimit) {
      return {
        ...access,
        ok: false,
        status: 429,
        code: 'DAILY_LIMIT_REACHED',
        error: `Daily AI analysis limit reached (${generationsLimit}/day on ${access.effectiveTier}). Come back tomorrow or upgrade.`
      };
    }
    return access;
  }

  if (actionType === 'GENERATE_ANALYSIS') {
    if (generationsLimit !== -1 && generationsCount >= generationsLimit) {
      return {
        ...access,
        ok: false,
        status: 429,
        code: 'DAILY_LIMIT_REACHED',
        error: `Daily AI analysis limit reached (${generationsLimit}/day on ${access.effectiveTier}).`
      };
    }
    return access;
  }

  return access;
}

export async function consumeAiQuota(
  supabaseAdmin: SupabaseClient,
  access: AccessEvaluation,
  actionType: AiActionType = 'GENERATE'
): Promise<AccessEvaluation> {
  if (!access.ok || !access.userId) return access;

  const scansCount = access.scansCount || 0;
  const generationsCount = access.generationsCount || 0;
  const today = getTodayUtcDate();

  if (actionType === 'SCAN') {
    const nextScans = scansCount + 1;
    await supabaseAdmin.from('daily_usage').upsert(
      {
        user_id: access.userId,
        usage_date: today,
        scans_count: nextScans,
        generations_count: generationsCount
      },
      { onConflict: 'user_id,usage_date' }
    );
    return { ...access, scansCount: nextScans };
  }

  if (actionType === 'GENERATE') {
    const nextGens = generationsCount + 1;
    await supabaseAdmin.from('daily_usage').upsert(
      {
        user_id: access.userId,
        usage_date: today,
        scans_count: scansCount,
        generations_count: nextGens
      },
      { onConflict: 'user_id,usage_date' }
    );
    return { ...access, generationsCount: nextGens };
  }

  return access;
}

export async function enforceAndConsumeAiQuota(
  supabaseAdmin: SupabaseClient,
  token: string | null,
  actionType: AiActionType = 'GENERATE'
): Promise<AccessEvaluation> {
  const checked = await checkAiQuota(supabaseAdmin, token, actionType);
  if (!checked.ok) return checked;
  return consumeAiQuota(supabaseAdmin, checked, actionType);
}
