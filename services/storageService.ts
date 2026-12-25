import { HistoryEntry, AnalysisReport, UserProfile, UserTier, DailyFoodLog, HealthGoal } from '../types';
import { supabase, isSupabaseConfigured, supabaseUrl } from './supabaseClient';
import { isLocalSandboxAllowed } from './paymentService';
import {
  FAMILY_LOCAL_VAULT_KEY,
  clearFamilyProfileState,
  getActiveFamilyMemberId,
  invalidateFamilyProfileCache,
  listFamilyMembers,
  setActiveFamilyMemberId,
  syncFamilySessionUser,
} from './familyProfileService';

const STORAGE_KEY = 'fci_scan_history';
const AUTH_KEY = 'fci_auth_user';
const FOOD_LOG_KEY = 'fci_food_log';
const MAX_HISTORY = 20;
const MOCK_SESSION_KEY = 'fci_mock_session';
const USAGE_KEY_PREFIX = 'fci_usage_';

const VALID_TIERS = new Set<string>([
  UserTier.FREE,
  UserTier.PASS,
  UserTier.STANDARD,
  UserTier.ULTRA
]);

const VALID_ACTIVITY_LEVELS = new Set<string>([
  'Sedentary',
  'Lightly Active',
  'Moderately Active',
  'Very Active'
]);

const VALID_GOALS = new Set<string>([
  'General Health',
  'Weight Loss',
  'Muscle Gain',
  'Endurance',
  'Tone & Sculpt'
]);

const DEFAULT_PROFILE: UserProfile = {
  email: '',
  username: 'Guest',
  tier: UserTier.FREE,
  age: '',
  weight: '',
  height: '',
  allergies: '',
  medications: '',
  dislikedFoods: '',
  activityLevel: 'Moderately Active',
  goal: 'General Health'
};

const ADMIN_PROFILE: UserProfile = {
  email: 'admin@health.ai',
  username: 'System Admin',
  tier: UserTier.ULTRA,
  age: 30,
  weight: 180,
  height: "6'0",
  allergies: 'None',
  medications: 'None',
  dislikedFoods: 'None',
  activityLevel: 'Very Active',
  goal: 'Tone & Sculpt'
};

function toNullableNumber(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toNumericOrEmpty(value: unknown): number | '' {
  if (value === '' || value === null || value === undefined) return '';
  const num = Number(value);
  return Number.isFinite(num) ? num : '';
}

export function rowToUserProfile(row: Record<string, any>): UserProfile {
  const rawTier = String(row.tier || UserTier.FREE).toUpperCase();
  const tier = VALID_TIERS.has(rawTier) ? (rawTier as UserTier) : UserTier.FREE;

  const rawActivity = String(row.activity_level ?? row.activityLevel ?? DEFAULT_PROFILE.activityLevel);
  const activityLevel = VALID_ACTIVITY_LEVELS.has(rawActivity)
    ? (rawActivity as UserProfile['activityLevel'])
    : DEFAULT_PROFILE.activityLevel;

  const rawGoal = String(row.goal ?? DEFAULT_PROFILE.goal);
  const goal = VALID_GOALS.has(rawGoal) ? (rawGoal as HealthGoal) : DEFAULT_PROFILE.goal;

  const profile: UserProfile = {
    email: String(row.email || ''),
    username: String(row.username || 'User'),
    tier,
    age: toNumericOrEmpty(row.age),
    weight: toNumericOrEmpty(row.weight),
    height: String(row.height || ''),
    allergies: String(row.allergies || ''),
    medications: String(row.medications || ''),
    dislikedFoods: String(row.disliked_foods ?? row.dislikedFoods ?? ''),
    activityLevel,
    goal
  };

  const rawExpires = row.tier_expires_at ?? row.tierExpiresAt;
  if (rawExpires !== null && rawExpires !== undefined && rawExpires !== '') {
    const ms = typeof rawExpires === 'number' ? rawExpires : Date.parse(String(rawExpires));
    if (Number.isFinite(ms)) {
      profile.tierExpiresAt = ms;
    }
  }

  const rawStripeSession = row.stripe_session_id ?? row.stripeSessionId;
  if (typeof rawStripeSession === 'string' && rawStripeSession.trim()) {
    profile.stripeSessionId = rawStripeSession.trim();
  }

  return profile;
}

export function userProfileToDbPatch(profile: UserProfile): Record<string, any> {
  return {
    username: String(profile.username || 'User').trim().slice(0, 60) || 'User',
    age: toNullableNumber(profile.age),
    weight: toNullableNumber(profile.weight),
    height: String(profile.height || '').slice(0, 20),
    allergies: String(profile.allergies || '').slice(0, 500),
    medications: String(profile.medications || '').slice(0, 500),
    disliked_foods: String(profile.dislikedFoods || '').slice(0, 500),
    activity_level: VALID_ACTIVITY_LEVELS.has(profile.activityLevel)
      ? profile.activityLevel
      : DEFAULT_PROFILE.activityLevel,
    goal: VALID_GOALS.has(profile.goal) ? profile.goal : DEFAULT_PROFILE.goal
  };
}

export function rowToHistoryEntry(row: Record<string, any>): HistoryEntry {
  const parsedDate =
    typeof row.date === 'number'
      ? row.date
      : row.created_at
        ? Date.parse(String(row.created_at))
        : Date.now();
  return {
    id: String(row.id ?? row.client_scan_id ?? Date.now()),
    date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
    report: (row.report_json ?? row.report) as AnalysisReport
  };
}

export function rowToDailyFoodLog(row: Record<string, any>, fallbackDate: string): DailyFoodLog {
  const payload = row && typeof row.content === 'object' && row.content !== null ? row.content : row || {};
  const date = String(row?.log_date || payload.date || fallbackDate);
  return {
    date,
    breakfast: String(payload.breakfast || ''),
    lunch: String(payload.lunch || ''),
    dinner: String(payload.dinner || ''),
    snack: String(payload.snack || ''),
    waterIntake: Number.isFinite(Number(payload.waterIntake)) ? Number(payload.waterIntake) : 0,
    ...(payload.parsedIngredients ? { parsedIngredients: payload.parsedIngredients } : {}),
    ...(payload.analysis ? { analysis: payload.analysis } : {})
  };
}

function enforcePassExpiry(profile: UserProfile): { profile: UserProfile; expired: boolean } {
  if (
    profile.tier === UserTier.PASS &&
    typeof profile.tierExpiresAt === 'number' &&
    Date.now() > profile.tierExpiresAt
  ) {
    const downgraded: UserProfile = {
      ...profile,
      tier: UserTier.FREE
    };
    delete downgraded.tierExpiresAt;
    return { profile: downgraded, expired: true };
  }
  return { profile, expired: false };
}

const CLOUD_CACHE_TTL_MS = 30_000;
let cachedCloudProfile: { userId: string; profile: UserProfile; fetchedAt: number } | null = null;
let cachedCloudHistory: { userId: string; entries: HistoryEntry[]; fetchedAt: number } | null = null;
const cachedCloudFoodLogs = new Map<string, { log: DailyFoodLog; fetchedAt: number }>();

export function invalidateStorageCaches(): void {
  cachedCloudProfile = null;
  cachedCloudHistory = null;
  cachedCloudFoodLogs.clear();
  invalidateFamilyProfileCache();
}

function stripFamilyOverlay(profile: UserProfile): UserProfile {
  const cleaned: UserProfile = { ...profile };
  delete cleaned.activeFamilyMemberId;
  delete cleaned.activeFamilyMemberName;
  delete cleaned.activeFamilyRelationship;
  delete cleaned.activeFamilyAvatarColor;
  return cleaned;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function getFastSessionUser(): Promise<{ id: string; email?: string | null } | null> {
  if (!isSupabaseConfigured || localStorage.getItem(MOCK_SESSION_KEY)) return null;
  try {
    const res = await withTimeout(
      supabase.auth.getSession(),
      3500,
      { data: { session: null }, error: null } as any
    );
    if (res?.data?.session?.user?.id) {
      return res.data.session.user;
    }
    return null;
  } catch {
    return null;
  }
}

export function isStrictCloudPrivacyMode(urlOverride?: string): boolean {
  if (!isSupabaseConfigured) return false;
  if (localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed()) return false;
  const resolved = String(urlOverride ?? supabaseUrl ?? '').trim().toLowerCase();
  // Keep synthetic Vitest setupTests.ts stub in local vault mode for unit tests
  if (!resolved || resolved.includes('test-supabase-url.supabase.co')) return false;
  return true;
}

export function scrubSignedOutLocalData(): void {
  clearLocalUserData({ clearSupabaseAuthTokens: false });
}

export const getPrimaryUserProfile = async (opts?: {
  forceRefresh?: boolean;
  authUser?: { id: string; email?: string | null } | null;
}): Promise<UserProfile> => {
  const mockSession = localStorage.getItem(MOCK_SESSION_KEY);
  if (mockSession && isLocalSandboxAllowed()) {
    try {
      const user = JSON.parse(mockSession);
      if (user.email === 'admin@health.ai' || user.email === 'admin@test.com') {
        const stored = localStorage.getItem(`${AUTH_KEY}_${user.email}`);
        if (stored) return JSON.parse(stored);
        return { ...ADMIN_PROFILE, email: user.email };
      }
    } catch (_) {}
  }

  const strictPrivacy = isStrictCloudPrivacyMode();

  if (isSupabaseConfigured) {
    try {
      const user = opts?.authUser !== undefined ? opts.authUser : await getFastSessionUser();
      if (user) {
        syncFamilySessionUser(user.id);
        const now = Date.now();
        if (
          !opts?.forceRefresh &&
          cachedCloudProfile &&
          cachedCloudProfile.userId === user.id &&
          now - cachedCloudProfile.fetchedAt < CLOUD_CACHE_TTL_MS
        ) {
          return cachedCloudProfile.profile;
        }

        const profileRes = await withTimeout(
          Promise.resolve(
            supabase
              .from('profiles')
              .select('*')
              .eq('id', user.id)
              .maybeSingle()
          ),
          4000,
          { data: null, error: new Error('Profile fetch timed out') } as any
        );

        if (profileRes?.data && !profileRes?.error) {
          const mapped = rowToUserProfile(profileRes.data as Record<string, any>);
          const checked = enforcePassExpiry({
            ...mapped,
            email: mapped.email || user.email || ''
          });
          cachedCloudProfile = { userId: user.id, profile: checked.profile, fetchedAt: now };
          return checked.profile;
        }

        if (strictPrivacy) {
          return { ...DEFAULT_PROFILE, email: user.email || '', username: 'User' };
        }
      } else if (strictPrivacy) {
        syncFamilySessionUser(null);
        // Privacy guard: never expose cached local profile data before sign-in
        return { ...DEFAULT_PROFILE };
      }
    } catch (e) {
      console.warn('Cloud profile fetch failed', e);
      if (strictPrivacy) {
        return { ...DEFAULT_PROFILE };
      }
    }
  }

  let parsed: UserProfile = { ...DEFAULT_PROFILE };
  try {
    const stored = localStorage.getItem(AUTH_KEY);
    if (stored) {
      parsed = { ...DEFAULT_PROFILE, ...JSON.parse(stored) };
    }
  } catch (e) {
    console.warn('Corrupted local profile cache reset', e);
  }
  const checked = enforcePassExpiry(parsed);
  if (checked.expired) {
    localStorage.setItem(AUTH_KEY, JSON.stringify(checked.profile));
    if (checked.profile.email) {
      localStorage.setItem(`${AUTH_KEY}_${checked.profile.email}`, JSON.stringify(checked.profile));
    }
  }
  return checked.profile;
};

export const getUserProfile = async (opts?: {
  forceRefresh?: boolean;
  authUser?: { id: string; email?: string | null } | null;
}): Promise<UserProfile> => {
  const primary = await getPrimaryUserProfile(opts);
  const activeId = getActiveFamilyMemberId();
  if (!activeId) {
    return primary;
  }

  const members = await listFamilyMembers({
    forceRefresh: opts?.forceRefresh,
    authUser: opts?.authUser,
  });
  const activeMember = members.find((m) => m.id === activeId);
  if (!activeMember) {
    setActiveFamilyMemberId(null);
    return primary;
  }

  return {
    ...primary,
    username: activeMember.name,
    age: activeMember.age,
    weight: activeMember.weight,
    height: activeMember.height,
    allergies: activeMember.allergies,
    medications: activeMember.medications,
    dislikedFoods: activeMember.dislikedFoods,
    activityLevel: activeMember.activityLevel,
    goal: activeMember.goal,
    activeFamilyMemberId: activeMember.id,
    activeFamilyMemberName: activeMember.name,
    activeFamilyRelationship: activeMember.relationship,
    activeFamilyAvatarColor: activeMember.avatarColor,
  };
};

export const saveUserProfile = async (profile: UserProfile): Promise<void> => {
  const cleanedProfile = stripFamilyOverlay(profile);
  const mockSession = localStorage.getItem(MOCK_SESSION_KEY);
  const strictPrivacy = isStrictCloudPrivacyMode();

  if (!(mockSession && isLocalSandboxAllowed()) && isSupabaseConfigured) {
    const user = await getFastSessionUser();
    if (user) {
      const patch = userProfileToDbPatch(cleanedProfile);
      const { error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', user.id);
      if (error) {
        console.warn('Cloud profile save failed', error);
        throw new Error(error.message || 'Unable to save profile to cloud.');
      }
      cachedCloudProfile = {
        userId: user.id,
        profile: { ...cleanedProfile, email: cleanedProfile.email || user.email || '' },
        fetchedAt: Date.now()
      };
      if (strictPrivacy) {
        // Never mirror private health profile data into unencrypted localStorage
        return;
      }
    } else if (strictPrivacy) {
      // Do not save personal health data to localStorage while signed out
      return;
    }
  }

  localStorage.setItem(AUTH_KEY, JSON.stringify(cleanedProfile));
  if (cleanedProfile.email) {
    localStorage.setItem(`${AUTH_KEY}_${cleanedProfile.email}`, JSON.stringify(cleanedProfile));
  }
};

export const getHistory = async (opts?: { forceRefresh?: boolean }): Promise<HistoryEntry[]> => {
  const strictPrivacy = isStrictCloudPrivacyMode();
  if (isSupabaseConfigured && !(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed())) {
    try {
      const user = await getFastSessionUser();
      if (user) {
        const now = Date.now();
        if (
          !opts?.forceRefresh &&
          cachedCloudHistory &&
          cachedCloudHistory.userId === user.id &&
          now - cachedCloudHistory.fetchedAt < CLOUD_CACHE_TTL_MS
        ) {
          return cachedCloudHistory.entries;
        }

        const { data, error } = await supabase
          .from('scan_history')
          .select('id, client_scan_id, product_name, overall_score, report_json, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(MAX_HISTORY);

        if (data && !error) {
          const entries = data.map((row) => rowToHistoryEntry(row as Record<string, any>));
          cachedCloudHistory = { userId: user.id, entries, fetchedAt: now };
          return entries;
        }
        if (error) console.warn('Cloud history fetch failed', error);
      }
      if (strictPrivacy) return [];
    } catch (e) {
      console.warn('Cloud history fetch failed', e);
      if (strictPrivacy) return [];
    }
  }

  if (strictPrivacy) return [];
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored ? JSON.parse(stored) : [];
};

export const saveReport = async (report: AnalysisReport): Promise<void> => {
  const now = Date.now();
  const newEntry: HistoryEntry = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    date: now,
    report
  };

  const strictPrivacy = isStrictCloudPrivacyMode();
  let savedToCloud = false;
  if (isSupabaseConfigured && !(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed())) {
    try {
      const user = await getFastSessionUser();
      if (user) {
        const { error } = await supabase.from('scan_history').upsert(
          {
            user_id: user.id,
            client_scan_id: newEntry.id,
            product_name: String(report.product_name || 'Scanned Product').slice(0, 200),
            report_json: report,
            overall_score: Math.max(0, Math.min(100, Math.round(Number(report.overall_score) || 0))),
            created_at: new Date(now).toISOString()
          },
          { onConflict: 'user_id,client_scan_id', ignoreDuplicates: true }
        );
        if (error) {
          console.warn('Cloud scan save failed', error);
        } else {
          savedToCloud = true;
          cachedCloudHistory = null;
        }
      }
    } catch (e) {
      console.warn('Cloud scan save failed', e);
    }
  }

  if (!savedToCloud && !strictPrivacy) {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const updated = [newEntry, ...current].slice(0, MAX_HISTORY);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }
};

export const getFoodLog = async (date: string): Promise<DailyFoodLog> => {
  const strictPrivacy = isStrictCloudPrivacyMode();
  if (isSupabaseConfigured && !(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed())) {
    try {
      const user = await getFastSessionUser();
      if (user) {
        const cacheKey = `${user.id}:${date}`;
        const cached = cachedCloudFoodLogs.get(cacheKey);
        const now = Date.now();
        if (cached && now - cached.fetchedAt < CLOUD_CACHE_TTL_MS) {
          return cached.log;
        }

        const { data, error } = await supabase
          .from('food_logs')
          .select('log_date, content')
          .eq('user_id', user.id)
          .eq('log_date', date)
          .maybeSingle();

        if (data && !error) {
          const mapped = rowToDailyFoodLog(data as Record<string, any>, date);
          cachedCloudFoodLogs.set(cacheKey, { log: mapped, fetchedAt: now });
          return mapped;
        }
        if (!error && !data) {
          const empty: DailyFoodLog = { date, breakfast: '', lunch: '', dinner: '', snack: '', waterIntake: 0 };
          cachedCloudFoodLogs.set(cacheKey, { log: empty, fetchedAt: now });
          return empty;
        }
      }
      if (strictPrivacy) {
        return { date, breakfast: '', lunch: '', dinner: '', snack: '', waterIntake: 0 };
      }
    } catch (e) {
      console.warn('Cloud food log fetch failed', e);
      if (strictPrivacy) {
        return { date, breakfast: '', lunch: '', dinner: '', snack: '', waterIntake: 0 };
      }
    }
  }

  if (strictPrivacy) {
    return { date, breakfast: '', lunch: '', dinner: '', snack: '', waterIntake: 0 };
  }
  const allLogs = JSON.parse(localStorage.getItem(FOOD_LOG_KEY) || '{}');
  return allLogs[date] || { date, breakfast: '', lunch: '', dinner: '', snack: '', waterIntake: 0 };
};

export const saveFoodLog = async (log: DailyFoodLog): Promise<void> => {
  const strictPrivacy = isStrictCloudPrivacyMode();
  let savedToCloud = false;
  if (isSupabaseConfigured && !(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed())) {
    try {
      const user = await getFastSessionUser();
      if (user) {
        const { error } = await supabase.from('food_logs').upsert(
          {
            user_id: user.id,
            log_date: log.date,
            content: log
          },
          { onConflict: 'user_id,log_date' }
        );
        if (error) {
          console.warn('Cloud food log save failed', error);
        } else {
          savedToCloud = true;
          cachedCloudFoodLogs.set(`${user.id}:${log.date}`, { log, fetchedAt: Date.now() });
        }
      }
    } catch (e) {
      console.warn('Cloud food log save failed', e);
    }
  }

  if (!savedToCloud && !strictPrivacy) {
    const allLogs = JSON.parse(localStorage.getItem(FOOD_LOG_KEY) || '{}');
    allLogs[log.date] = log;
    localStorage.setItem(FOOD_LOG_KEY, JSON.stringify(allLogs));
  }
};

export const getLogsForPeriod = async (startDate: Date, endDate: Date): Promise<DailyFoodLog[]> => {
  const startKey = startDate.toISOString().split('T')[0];
  const endKey = endDate.toISOString().split('T')[0];
  const strictPrivacy = isStrictCloudPrivacyMode();

  if (isSupabaseConfigured && !(localStorage.getItem(MOCK_SESSION_KEY) && isLocalSandboxAllowed())) {
    try {
      const user = await getFastSessionUser();
      if (user) {
        const { data, error } = await supabase
          .from('food_logs')
          .select('log_date, content')
          .eq('user_id', user.id)
          .gte('log_date', startKey)
          .lte('log_date', endKey)
          .order('log_date', { ascending: true });

        if (data && !error) {
          return data
            .map((row) => rowToDailyFoodLog(row as Record<string, any>, String((row as any).log_date || '')))
            .filter((log) => Boolean(log.breakfast || log.lunch || log.dinner || log.snack));
        }
      }
      if (strictPrivacy) return [];
    } catch (e) {
      console.warn('Cloud period food logs fetch failed', e);
      if (strictPrivacy) return [];
    }
  }

  if (strictPrivacy) return [];
  const allLogs = JSON.parse(localStorage.getItem(FOOD_LOG_KEY) || '{}');
  const logs: DailyFoodLog[] = [];
  const current = new Date(startDate);
  while (current <= endDate) {
    const dateKey = current.toISOString().split('T')[0];
    const log = allLogs[dateKey];
    if (log && (log.breakfast || log.lunch || log.dinner || log.snack)) {
      logs.push(log);
    }
    current.setDate(current.getDate() + 1);
  }
  return logs;
};

function isDefaultOrBlankName(name?: string): boolean {
  const normalized = String(name || '').trim().toLowerCase();
  return !normalized || normalized === 'guest' || normalized === 'user';
}

let inFlightGuestSync: Promise<void> | null = null;

export const syncGuestDataToCloud = async (): Promise<void> => {
  if (!isSupabaseConfigured || localStorage.getItem(MOCK_SESSION_KEY)) return;

  // Fast exit: avoid network queries when there is no local guest data waiting to migrate
  const storedProfileRaw = localStorage.getItem(AUTH_KEY);
  const storedHistoryRaw = localStorage.getItem(STORAGE_KEY);
  const storedLogsRaw = localStorage.getItem(FOOD_LOG_KEY);
  if (!storedProfileRaw && !storedHistoryRaw && !storedLogsRaw) return;

  if (inFlightGuestSync) return inFlightGuestSync;

  inFlightGuestSync = (async () => {
    try {
      const user = await getFastSessionUser();
      if (!user) return;

      if (storedProfileRaw) {
        const localProfile = { ...DEFAULT_PROFILE, ...JSON.parse(storedProfileRaw) } as UserProfile;
        const { data: cloudRow } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

        if (cloudRow) {
          const cloud = rowToUserProfile(cloudRow as Record<string, any>);
          const merged: UserProfile = { ...cloud };
          let changed = false;

          if (isDefaultOrBlankName(cloud.username) && !isDefaultOrBlankName(localProfile.username)) {
            merged.username = localProfile.username;
            changed = true;
          }
          if (cloud.age === '' && localProfile.age !== '' && localProfile.age !== null && localProfile.age !== undefined) {
            merged.age = localProfile.age;
            changed = true;
          }
          if (cloud.weight === '' && localProfile.weight !== '' && localProfile.weight !== null && localProfile.weight !== undefined) {
            merged.weight = localProfile.weight;
            changed = true;
          }
          if (!String(cloud.height || '').trim() && String(localProfile.height || '').trim()) {
            merged.height = String(localProfile.height);
            changed = true;
          }
          if (!String(cloud.allergies || '').trim() && String(localProfile.allergies || '').trim()) {
            merged.allergies = String(localProfile.allergies);
            changed = true;
          }
          if (!String(cloud.medications || '').trim() && String(localProfile.medications || '').trim()) {
            merged.medications = String(localProfile.medications);
            changed = true;
          }
          if (!String(cloud.dislikedFoods || '').trim() && String(localProfile.dislikedFoods || '').trim()) {
            merged.dislikedFoods = String(localProfile.dislikedFoods);
            changed = true;
          }
          if (
            cloud.activityLevel === DEFAULT_PROFILE.activityLevel &&
            localProfile.activityLevel &&
            localProfile.activityLevel !== DEFAULT_PROFILE.activityLevel
          ) {
            merged.activityLevel = localProfile.activityLevel;
            changed = true;
          }
          if (
            cloud.goal === DEFAULT_PROFILE.goal &&
            localProfile.goal &&
            localProfile.goal !== DEFAULT_PROFILE.goal
          ) {
            merged.goal = localProfile.goal;
            changed = true;
          }

          if (changed) {
            const { error } = await supabase.from('profiles').update(userProfileToDbPatch(merged)).eq('id', user.id);
            if (error) console.warn('Guest profile merge failed', error);
            else cachedCloudProfile = null;
          }
          localStorage.removeItem(AUTH_KEY);
        }
      }

      if (storedHistoryRaw) {
        const localHistory = JSON.parse(storedHistoryRaw) as HistoryEntry[];
        if (Array.isArray(localHistory) && localHistory.length > 0) {
          const rows = localHistory
            .filter((entry) => entry && entry.report)
            .slice(0, MAX_HISTORY)
            .map((entry) => {
              const ts = Number(entry.date);
              const createdAt = Number.isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : new Date().toISOString();
              return {
                user_id: user.id,
                client_scan_id: String(entry.id || entry.date || Date.now()),
                product_name: String(entry.report.product_name || 'Scanned Product').slice(0, 200),
                overall_score: Math.max(0, Math.min(100, Math.round(Number(entry.report.overall_score) || 0))),
                report_json: entry.report,
                created_at: createdAt
              };
            });

          if (rows.length > 0) {
            const { error } = await supabase
              .from('scan_history')
              .upsert(rows, { onConflict: 'user_id,client_scan_id', ignoreDuplicates: true });
            if (error) {
              console.warn('Guest scan history sync failed', error);
            } else {
              localStorage.removeItem(STORAGE_KEY);
              cachedCloudHistory = null;
            }
          }
        }
      }

      if (storedLogsRaw) {
        const localLogsMap = JSON.parse(storedLogsRaw) as Record<string, DailyFoodLog>;
        const localDates = Object.keys(localLogsMap || {});
        if (localDates.length > 0) {
          const { data: existingRows, error: fetchErr } = await supabase
            .from('food_logs')
            .select('log_date')
            .eq('user_id', user.id);

          if (!fetchErr) {
            const existingDates = new Set((existingRows || []).map((r: any) => String(r.log_date)));

            const missingRows = localDates
              .filter((dateKey) => !existingDates.has(dateKey))
              .map((dateKey) => ({
                user_id: user.id,
                log_date: dateKey,
                content: localLogsMap[dateKey]
              }));

            if (missingRows.length > 0) {
              const { error } = await supabase
                .from('food_logs')
                .upsert(missingRows, { onConflict: 'user_id,log_date', ignoreDuplicates: true });
              if (error) {
                console.warn('Guest food logs sync failed', error);
              } else {
                localStorage.removeItem(FOOD_LOG_KEY);
                cachedCloudFoodLogs.clear();
              }
            } else {
              localStorage.removeItem(FOOD_LOG_KEY);
            }
          }
        }
      }
    } catch (e) {
      console.warn('Guest-to-cloud sync encountered an error', e);
    } finally {
      inFlightGuestSync = null;
    }
  })();

  return inFlightGuestSync;
};

export const clearLocalUserData = (opts?: { clearSupabaseAuthTokens?: boolean }): void => {
  invalidateStorageCaches();
  clearFamilyProfileState();
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(FOOD_LOG_KEY);
  localStorage.removeItem(MOCK_SESSION_KEY);
  localStorage.removeItem(FAMILY_LOCAL_VAULT_KEY);

  const keysToDelete: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (
      key.startsWith(`${AUTH_KEY}_`) ||
      key.startsWith(USAGE_KEY_PREFIX) ||
      (opts?.clearSupabaseAuthTokens && /^sb-[a-z0-9_-]+-auth-token/i.test(key))
    ) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    localStorage.removeItem(key);
  }
};
