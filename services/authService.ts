import { UserTier, UsageStats } from '../types';
import { PLANS } from '../constants';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { getUserProfile, saveUserProfile, clearLocalUserData } from './storageService';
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

export const isAuthenticated = async (): Promise<boolean> => {
  const mockSession = localStorage.getItem(MOCK_SESSION_KEY);
  if (mockSession && isLocalSandboxAllowed()) return true;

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
  if (isSupabaseConfigured) {
    try {
      await supabase.auth.signOut();
    } catch (e) {}
  }
  clearLocalUserData();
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

export const getCurrentUser = async () => {
  const mockSession = localStorage.getItem(MOCK_SESSION_KEY);
  if (mockSession && isLocalSandboxAllowed()) return JSON.parse(mockSession);

  if (!isSupabaseConfigured) return null;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user;
  } catch (e) {
    return null;
  }
};

export const getCurrentUserSession = getCurrentUser;

export const updateUserTier = async (tier: UserTier) => {
  const profile = await getUserProfile();
  const updated = { ...profile, tier };
  await saveUserProfile(updated);
};

const getTodayDate = () => new Date().toISOString().split('T')[0];

const getTodayKey = (email: string) => {
  return `${USAGE_KEY_PREFIX}${email || 'guest'}_${getTodayDate()}`;
};

export const getUsageStats = async (): Promise<UsageStats> => {
  const today = getTodayDate();

  if (isSupabaseConfigured && !localStorage.getItem(MOCK_SESSION_KEY)) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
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
): Promise<{ allowed: boolean; limit: number; current: number; tier: UserTier }> => {
  const profile = await getUserProfile();
  const tier = profile.tier || UserTier.FREE;
  const plan = PLANS[tier] || PLANS[UserTier.FREE];
  const usage = await getUsageStats();

  if (action === 'SCAN') {
    if (plan.scansPerDay === -1) {
      return { allowed: true, limit: Infinity, current: usage.scansCount, tier };
    }
    return {
      allowed: usage.scansCount < plan.scansPerDay,
      limit: plan.scansPerDay,
      current: usage.scansCount,
      tier
    };
  } else {
    if (plan.generationsPerDay === -1) {
      return { allowed: true, limit: Infinity, current: usage.generationsCount, tier };
    }
    return {
      allowed: usage.generationsCount < plan.generationsPerDay,
      limit: plan.generationsPerDay,
      current: usage.generationsCount,
      tier
    };
  }
};

export const incrementUsage = async (action: 'SCAN' | 'GENERATE') => {
  const today = getTodayDate();
  const profile = await getUserProfile();
  const email = profile.email || 'guest';
  const key = getTodayKey(email);

  if (isSupabaseConfigured && !localStorage.getItem(MOCK_SESSION_KEY)) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data, error } = await supabase.rpc('increment_daily_usage', {
          p_action: action,
          p_usage_date: today
        });
        if (!error && Array.isArray(data) && data[0]) {
          const synced: UsageStats = {
            date: today,
            scansCount: Number(data[0].scans_count) || 0,
            generationsCount: Number(data[0].generations_count) || 0
          };
          localStorage.setItem(key, JSON.stringify(synced));
          return;
        }
      }
    } catch (_) {}
  }

  const stats = await getUsageStats();
  if (action === 'SCAN') stats.scansCount++;
  else stats.generationsCount++;

  localStorage.setItem(key, JSON.stringify(stats));
};
