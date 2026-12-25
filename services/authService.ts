import { UserTier, UsageStats } from '../types';
import { PLANS } from '../constants';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { getPrimaryUserProfile, getUserProfile, saveUserProfile, clearLocalUserData } from './storageService';
import { isLocalSandboxAllowed } from './paymentService';

const USAGE_KEY_PREFIX = 'fci_usage_';
const MOCK_SESSION_KEY = 'fci_mock_session';

export interface RegisterResult {
  user: any;
  requiresEmailConfirmation: boolean;
}

const isAdminDemoEmail = (email: string): boolean => {
  const normalized = email.trim().toLowerCase();
  return normalized === 'admin@health.ai' || normalized === 'admin@test.com';
};

const hasLocalSandboxSession = (): boolean => {
  return Boolean(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed());
};

export const isAuthenticated = async (): Promise<boolean> => {
  if (hasLocalSandboxSession()) return true;

  if (!isSupabaseConfigured) return false;
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    return !!session;
  } catch (error) {
    console.warn("Supabase auth check failed (Likely 'Failed to fetch')", error);
    return false;
  }
};

export const registerUser = async (
  email: string,
  username: string,
  password: string,
  opts?: { hostname?: string }
): Promise<RegisterResult> => {
  if (isAdminDemoEmail(email) && isLocalSandboxAllowed(opts?.hostname)) {
    const mockUser = { id: 'admin-bypass-id', email, role: 'authenticated' };
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(mockUser));
    return { user: mockUser, requiresEmailConfirmation: false };
  }

  if (!isSupabaseConfigured) throw new Error('Cloud sync not configured. Please add Supabase credentials.');

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username }
    }
  });

  if (error) throw error;
  return {
    user: data.user,
    requiresEmailConfirmation: !data.session
  };
};

export const loginUser = async (
  email: string,
  password?: string,
  opts?: { hostname?: string }
) => {
  if (isAdminDemoEmail(email) && isLocalSandboxAllowed(opts?.hostname)) {
    const mockUser = { id: 'admin-bypass-id', email, role: 'authenticated' };
    localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(mockUser));
    return mockUser;
  }

  if (!isSupabaseConfigured) throw new Error('Cloud sync not configured.');
  if (!password) throw new Error('Password required.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;
  return data.user;
};

export const logoutUser = async () => {
  invalidateBetaAccessCache();
  if (isSupabaseConfigured) {
    try {
      await Promise.race([
        supabase.auth.signOut({ scope: 'local' }),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    } catch (_) {}
  }
  clearLocalUserData({ clearSupabaseAuthTokens: true });
};

export const deleteCurrentAccount = async (fetchFn?: typeof fetch): Promise<void> => {
  if (!isSupabaseConfigured) {
    throw new Error('Cloud account deletion requires Supabase configuration.');
  }

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    throw new Error('You must be signed in to delete your account.');
  }

  const fetchImpl = fetchFn || (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchImpl) {
    throw new Error('Network client unavailable.');
  }

  const response = await fetchImpl('/api/account', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${session.access_token}`
    }
  });

  if (!response.ok) {
    let errorMessage = `Account deletion failed (${response.status})`;
    try {
      const payload = await response.json();
      if (payload?.error) errorMessage = payload.error;
    } catch (_) {}
    throw new Error(errorMessage);
  }

  try {
    await supabase.auth.signOut();
  } catch (_) {}
  clearLocalUserData();
};

export type AccessBlockReason =
  | 'AUTH_REQUIRED'
  | 'BETA_ACCESS_REQUIRED'
  | 'ACCESS_PAUSED'
  | 'DAILY_LIMIT_REACHED';

export interface BetaAccessStatus {
  configured: boolean;
  allowed: boolean;
  code: AccessBlockReason | null;
  error: string | null;
  email: string | null;
  tier: UserTier;
  accessEnabled: boolean;
  betaGateEnabled: boolean;
  betaApproved: boolean;
  usage?: {
    scansCount: number;
    generationsCount: number;
    scansLimit: number;
    generationsLimit: number;
  };
}

export const signInWithGoogle = async () => {
  if (!isSupabaseConfigured) {
    throw new Error('Cloud sign-in is not configured.');
  }
  const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo
    }
  });
  if (error) throw error;
  return data;
};

export const getAccessToken = async (): Promise<string | null> => {
  if (!isSupabaseConfigured || hasLocalSandboxSession()) return null;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  } catch {
    return null;
  }
};

const BETA_ACCESS_CACHE_TTL_MS = 15_000;
let cachedBetaAccess: { token: string; status: BetaAccessStatus; fetchedAt: number } | null = null;

export const invalidateBetaAccessCache = (): void => {
  cachedBetaAccess = null;
};

export const checkBetaAccess = async (opts?: { forceRefresh?: boolean }): Promise<BetaAccessStatus> => {
  if (!isSupabaseConfigured || hasLocalSandboxSession()) {
    return {
      configured: false,
      allowed: true,
      code: null,
      error: null,
      email: null,
      tier: UserTier.FREE,
      accessEnabled: true,
      betaGateEnabled: false,
      betaApproved: true
    };
  }

  const token = await getAccessToken();
  if (!token) {
    cachedBetaAccess = null;
    return {
      configured: true,
      allowed: false,
      code: 'AUTH_REQUIRED',
      error: 'Sign in with Google or email to use AI scanning and nutrition analysis.',
      email: null,
      tier: UserTier.FREE,
      accessEnabled: true,
      betaGateEnabled: true,
      betaApproved: false
    };
  }

  const now = Date.now();
  if (
    !opts?.forceRefresh &&
    cachedBetaAccess &&
    cachedBetaAccess.token === token &&
    cachedBetaAccess.status.allowed &&
    now - cachedBetaAccess.fetchedAt < BETA_ACCESS_CACHE_TTL_MS
  ) {
    return cachedBetaAccess.status;
  }

  const response = await fetch('/api/beta-access', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    }
  });

  if (!response.ok) {
    return {
      configured: true,
      allowed: false,
      code: 'AUTH_REQUIRED',
      error: 'Unable to verify account access right now. Please sign in again.',
      email: null,
      tier: UserTier.FREE,
      accessEnabled: true,
      betaGateEnabled: true,
      betaApproved: false
    };
  }

  const data = await response.json();
  const status: BetaAccessStatus = {
    configured: Boolean(data.configured),
    allowed: Boolean(data.allowed),
    code: (data.code as AccessBlockReason) || null,
    error: data.error || null,
    email: data.email || null,
    tier: (data.tier as UserTier) || UserTier.FREE,
    accessEnabled: data.accessEnabled !== false,
    betaGateEnabled: Boolean(data.betaGateEnabled),
    betaApproved: Boolean(data.betaApproved),
    usage: data.usage
  };

  if (status.allowed) {
    cachedBetaAccess = { token, status, fetchedAt: now };
  } else {
    cachedBetaAccess = null;
  }
  return status;
};

export const redeemBetaCode = async (code: string): Promise<{ ok: boolean }> => {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Please sign in first before entering a beta access code.');
  }

  const response = await fetch('/api/beta-access', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ code: code.trim() })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Invalid beta access code.');
  }

  invalidateBetaAccessCache();
  return { ok: true };
};

export const getCurrentUser = async () => {
  const mockSession = localStorage.getItem(MOCK_SESSION_KEY);
  if (mockSession && isLocalSandboxAllowed()) return JSON.parse(mockSession);

  if (!isSupabaseConfigured) return null;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user || null;
  } catch (e) {
    return null;
  }
};

export const getCurrentUserSession = getCurrentUser;

export const updateUserTier = async (tier: UserTier) => {
  const profile = await getPrimaryUserProfile();
  const updated = { ...profile, tier };
  await saveUserProfile(updated);
};

const getTodayDate = () => new Date().toISOString().split('T')[0];

const getTodayKey = (email: string) => {
  return `${USAGE_KEY_PREFIX}${email || 'guest'}_${getTodayDate()}`;
};

export const getUsageStats = async (): Promise<UsageStats> => {
  const today = getTodayDate();

  if (isSupabaseConfigured && !hasLocalSandboxSession()) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (user) {
        const { data, error } = await supabase
          .from('daily_usage')
          .select('scans_count, generations_count')
          .eq('user_id', user.id)
          .eq('usage_date', today)
          .maybeSingle();

        if (!error && data) {
          return {
            date: today,
            scansCount: Number((data as any).scans_count) || 0,
            generationsCount: Number((data as any).generations_count) || 0
          };
        }
        if (!error && !data) {
          return { date: today, scansCount: 0, generationsCount: 0 };
        }
      }
    } catch (_) {}
  }

  const profile = await getUserProfile();
  const email = profile.email || 'guest';
  const key = getTodayKey(email);
  const stored = localStorage.getItem(key);
  if (stored) return JSON.parse(stored);

  return { date: today, scansCount: 0, generationsCount: 0 };
};

export const canPerformAction = async (
  action: 'SCAN' | 'GENERATE'
): Promise<{
  allowed: boolean;
  limit: number;
  current: number;
  tier: UserTier;
  reason?: AccessBlockReason;
  message?: string;
  email?: string | null;
}> => {
  if (isSupabaseConfigured && !hasLocalSandboxSession()) {
    try {
      const status = await checkBetaAccess();
      const tier = status.tier || UserTier.FREE;
      const usage = status.usage;

      if (!status.allowed) {
        return {
          allowed: false,
          limit: action === 'SCAN' ? (usage?.scansLimit ?? 3) : (usage?.generationsLimit ?? 3),
          current: action === 'SCAN' ? (usage?.scansCount ?? 0) : (usage?.generationsCount ?? 0),
          tier,
          reason: status.code || 'AUTH_REQUIRED',
          message: status.error || 'Account access required.',
          email: status.email
        };
      }

      if (usage) {
        const rawLimit = action === 'SCAN' ? usage.scansLimit : usage.generationsLimit;
        const current = action === 'SCAN' ? usage.scansCount : usage.generationsCount;
        if (rawLimit === -1) {
          return { allowed: true, limit: Infinity, current, tier, email: status.email };
        }
        const allowed = current < rawLimit;
        return {
          allowed,
          limit: rawLimit,
          current,
          tier,
          email: status.email,
          ...(!allowed
            ? {
                reason: 'DAILY_LIMIT_REACHED' as AccessBlockReason,
                message: `Daily limit reached (${rawLimit}/day on ${tier}). Come back tomorrow or upgrade.`
              }
            : {})
        };
      }
    } catch (e) {
      console.warn('Live beta access check failed, falling back to local check:', e);
    }
  }

  const profile = await getUserProfile();
  const tier = profile.tier || UserTier.FREE;
  const plan = PLANS[tier] || PLANS[UserTier.FREE];
  const usage = await getUsageStats();

  if (action === 'SCAN') {
    if (plan.scansPerDay === -1) {
      return { allowed: true, limit: Infinity, current: usage.scansCount, tier };
    }
    const allowed = usage.scansCount < plan.scansPerDay;
    return {
      allowed,
      limit: plan.scansPerDay,
      current: usage.scansCount,
      tier,
      ...(!allowed ? { reason: 'DAILY_LIMIT_REACHED' as AccessBlockReason } : {})
    };
  } else {
    if (plan.generationsPerDay === -1) {
      return { allowed: true, limit: Infinity, current: usage.generationsCount, tier };
    }
    const allowed = usage.generationsCount < plan.generationsPerDay;
    return {
      allowed,
      limit: plan.generationsPerDay,
      current: usage.generationsCount,
      tier,
      ...(!allowed ? { reason: 'DAILY_LIMIT_REACHED' as AccessBlockReason } : {})
    };
  }
};

export const incrementUsage = async (action: 'SCAN' | 'GENERATE') => {
  // When Supabase is configured, api/generate.ts atomically increments Postgres daily_usage server-side.
  // Invalidate cached quota count so the next action reflects updated server usage.
  if (isSupabaseConfigured && !hasLocalSandboxSession()) {
    invalidateBetaAccessCache();
    return;
  }

  const today = getTodayDate();
  const profile = await getUserProfile();
  const email = profile.email || 'guest';
  const key = getTodayKey(email);

  const stats = await getUsageStats();
  if (action === 'SCAN') stats.scansCount++;
  else stats.generationsCount++;

  localStorage.setItem(key, JSON.stringify(stats));
};
