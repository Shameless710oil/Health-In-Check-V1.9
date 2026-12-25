import {
  FamilyAvatarColor,
  FamilyMember,
  FamilyMemberInput,
  FamilyRelationship,
  HealthGoal,
  UserProfile,
} from '../types';
import { supabase, isSupabaseConfigured, supabaseUrl } from './supabaseClient';
import { isLocalSandboxAllowed } from './paymentService';
import { isStrictCloudPrivacyMode } from './storageService';

export const FAMILY_LOCAL_VAULT_KEY = 'health_in_check_family_members_v1';
const FAMILY_ACTIVE_SESSION_PREFIX = 'health_in_check_active_family_v1:';
const LOCAL_ACTIVE_SESSION_KEY = `${FAMILY_ACTIVE_SESSION_PREFIX}local`;
const MOCK_SESSION_KEY = 'fci_mock_session';
const CLOUD_CACHE_TTL_MS = 30_000;
const AUTH_REQUIRED_ERROR = 'Please sign in to manage family profiles.';

export const FAMILY_RELATIONSHIPS: FamilyRelationship[] = [
  'Child',
  'Partner',
  'Parent',
  'Other',
];

export const FAMILY_AVATAR_COLORS: FamilyAvatarColor[] = [
  'emerald',
  'sky',
  'violet',
  'amber',
  'rose',
  'teal',
];

export const FAMILY_AVATAR_STYLES: Record<
  FamilyAvatarColor,
  { bg: string; text: string; ring: string; dot: string }
> = {
  emerald: {
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    ring: 'ring-emerald-400',
    dot: 'bg-emerald-500',
  },
  sky: {
    bg: 'bg-sky-100',
    text: 'text-sky-800',
    ring: 'ring-sky-400',
    dot: 'bg-sky-500',
  },
  violet: {
    bg: 'bg-violet-100',
    text: 'text-violet-800',
    ring: 'ring-violet-400',
    dot: 'bg-violet-500',
  },
  amber: {
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    ring: 'ring-amber-400',
    dot: 'bg-amber-500',
  },
  rose: {
    bg: 'bg-rose-100',
    text: 'text-rose-800',
    ring: 'ring-rose-400',
    dot: 'bg-rose-500',
  },
  teal: {
    bg: 'bg-teal-100',
    text: 'text-teal-800',
    ring: 'ring-teal-400',
    dot: 'bg-teal-500',
  },
};

const VALID_RELATIONSHIPS = new Set<string>(FAMILY_RELATIONSHIPS);
const VALID_AVATAR_COLORS = new Set<string>(FAMILY_AVATAR_COLORS);
const VALID_ACTIVITY_LEVELS = new Set<string>([
  'Sedentary',
  'Lightly Active',
  'Moderately Active',
  'Very Active',
]);
const VALID_GOALS = new Set<string>([
  'General Health',
  'Weight Loss',
  'Muscle Gain',
  'Endurance',
  'Tone & Sculpt',
]);

let cachedCloudMembers: { userId: string; members: FamilyMember[]; fetchedAt: number } | null = null;
let currentSessionUserId: string | null = null;
let activeFamilyMemberId: string | null = null;
const activeFamilyListeners = new Set<() => void>();

function checkStrictPrivacy(): boolean {
  if (typeof isStrictCloudPrivacyMode === 'function') {
    return isStrictCloudPrivacyMode();
  }
  if (!isSupabaseConfigured) return false;
  if (
    typeof localStorage !== 'undefined' &&
    localStorage.getItem(MOCK_SESSION_KEY) &&
    isLocalSandboxAllowed()
  ) {
    return false;
  }
  const resolved = String(supabaseUrl ?? '').trim().toLowerCase();
  if (!resolved || resolved.includes('test-supabase-url.supabase.co')) return false;
  return true;
}

function readSessionStorage(key: string): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(key);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function writeSessionStorage(key: string, value: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value && value.trim()) {
      sessionStorage.setItem(key, value.trim());
    } else {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function clearAllSessionStorageActiveKeys(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(FAMILY_ACTIVE_SESSION_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore private mode errors
  }
}

function notifyListeners(): void {
  for (const listener of Array.from(activeFamilyListeners)) {
    try {
      listener();
    } catch (err) {
      console.warn('Family profile subscriber threw an error', err);
    }
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function getFastSessionUser(strictPrivacy: boolean): Promise<{ id: string; email?: string | null } | null> {
  if (!isSupabaseConfigured) return null;
  if (
    !strictPrivacy &&
    typeof localStorage !== 'undefined' &&
    localStorage.getItem(MOCK_SESSION_KEY) &&
    isLocalSandboxAllowed()
  ) {
    return null;
  }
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

function toNumericOrEmpty(value: unknown): number | '' {
  if (value === '' || value === null || value === undefined) return '';
  const num = Number(value);
  return Number.isFinite(num) ? num : '';
}

function toNullableAge(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(130, Math.max(0, Math.round(num)));
}

function toNullableWeight(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(1500, Math.max(0, Math.round(num * 100) / 100));
}

function normalizeRelationship(raw: unknown): FamilyRelationship {
  const val = String(raw ?? 'Child');
  return VALID_RELATIONSHIPS.has(val) ? (val as FamilyRelationship) : 'Child';
}

function normalizeAvatarColor(raw: unknown): FamilyAvatarColor {
  const val = String(raw ?? 'sky');
  return VALID_AVATAR_COLORS.has(val) ? (val as FamilyAvatarColor) : 'sky';
}

function normalizeActivityLevel(raw: unknown): UserProfile['activityLevel'] {
  const val = String(raw ?? 'Moderately Active');
  return VALID_ACTIVITY_LEVELS.has(val)
    ? (val as UserProfile['activityLevel'])
    : 'Moderately Active';
}

function normalizeGoal(raw: unknown): HealthGoal {
  const val = String(raw ?? 'General Health');
  return VALID_GOALS.has(val) ? (val as HealthGoal) : 'General Health';
}

export function rowToFamilyMember(row: Record<string, any>): FamilyMember {
  const member: FamilyMember = {
    id: String(row.id ?? ''),
    name: String(row.name ?? '').trim(),
    relationship: normalizeRelationship(row.relationship),
    avatarColor: normalizeAvatarColor(row.avatar_color ?? row.avatarColor),
    age: toNumericOrEmpty(row.age),
    weight: toNumericOrEmpty(row.weight),
    height: String(row.height ?? ''),
    allergies: String(row.allergies ?? ''),
    medications: String(row.medications ?? ''),
    dislikedFoods: String(row.disliked_foods ?? row.dislikedFoods ?? ''),
    activityLevel: normalizeActivityLevel(row.activity_level ?? row.activityLevel),
    goal: normalizeGoal(row.goal),
  };

  const createdAt = row.created_at ?? row.createdAt;
  if (typeof createdAt === 'string' && createdAt) {
    member.createdAt = createdAt;
  }

  const updatedAt = row.updated_at ?? row.updatedAt;
  if (typeof updatedAt === 'string' && updatedAt) {
    member.updatedAt = updatedAt;
  }

  return member;
}

export function familyMemberInputToDbRow(input: FamilyMemberInput): Record<string, any> {
  const trimmedName = String(input.name ?? '').trim().slice(0, 80);
  if (!trimmedName) {
    throw new Error('Family member name is required.');
  }

  return {
    name: trimmedName,
    relationship: normalizeRelationship(input.relationship),
    avatar_color: normalizeAvatarColor(input.avatarColor),
    age: toNullableAge(input.age),
    weight: toNullableWeight(input.weight),
    height: String(input.height ?? '').trim().slice(0, 20),
    allergies: String(input.allergies ?? '').trim().slice(0, 500),
    medications: String(input.medications ?? '').trim().slice(0, 500),
    disliked_foods: String(input.dislikedFoods ?? '').trim().slice(0, 500),
    activity_level: normalizeActivityLevel(input.activityLevel),
    goal: normalizeGoal(input.goal),
  };
}

function readLocalVaultMembers(): FamilyMember[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FAMILY_LOCAL_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && item.id)
      .map((item) => rowToFamilyMember(item as Record<string, any>));
  } catch (err) {
    console.warn('Corrupted local family profiles cache reset', err);
    return [];
  }
}

function writeLocalVaultMembers(members: FamilyMember[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(FAMILY_LOCAL_VAULT_KEY, JSON.stringify(members));
}

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fam-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resetActiveMemberSilently(): void {
  activeFamilyMemberId = null;
  if (currentSessionUserId) {
    writeSessionStorage(`${FAMILY_ACTIVE_SESSION_PREFIX}${currentSessionUserId}`, null);
  }
  if (!checkStrictPrivacy()) {
    writeSessionStorage(LOCAL_ACTIVE_SESSION_KEY, null);
  }
}

export function invalidateFamilyProfileCache(): void {
  cachedCloudMembers = null;
}

export function syncFamilySessionUser(userId: string | null): void {
  const normalized = typeof userId === 'string' && userId.trim() ? userId.trim() : null;
  if (normalized === currentSessionUserId) {
    if (normalized && activeFamilyMemberId === null) {
      activeFamilyMemberId = readSessionStorage(`${FAMILY_ACTIVE_SESSION_PREFIX}${normalized}`);
    }
    return;
  }

  currentSessionUserId = normalized;
  if (normalized) {
    activeFamilyMemberId = readSessionStorage(`${FAMILY_ACTIVE_SESSION_PREFIX}${normalized}`);
  } else {
    cachedCloudMembers = null;
    if (checkStrictPrivacy()) {
      activeFamilyMemberId = null;
    }
  }
}

export function getActiveFamilyMemberId(): string | null {
  const strictPrivacy = checkStrictPrivacy();
  if (strictPrivacy) {
    if (!currentSessionUserId) {
      return null;
    }
    if (activeFamilyMemberId !== null) {
      return activeFamilyMemberId;
    }
    const fromSession = readSessionStorage(`${FAMILY_ACTIVE_SESSION_PREFIX}${currentSessionUserId}`);
    activeFamilyMemberId = fromSession;
    return fromSession;
  }

  if (activeFamilyMemberId !== null) {
    return activeFamilyMemberId;
  }
  const fromLocalSession = readSessionStorage(LOCAL_ACTIVE_SESSION_KEY);
  activeFamilyMemberId = fromLocalSession;
  return fromLocalSession;
}

export function setActiveFamilyMemberId(id: string | null): void {
  const normalized = typeof id === 'string' && id.trim() ? id.trim() : null;
  const strictPrivacy = checkStrictPrivacy();

  if (strictPrivacy) {
    if (!currentSessionUserId) {
      const hadActive = activeFamilyMemberId !== null;
      activeFamilyMemberId = null;
      if (hadActive) {
        notifyListeners();
      }
      return;
    }
    const prev = getActiveFamilyMemberId();
    activeFamilyMemberId = normalized;
    writeSessionStorage(`${FAMILY_ACTIVE_SESSION_PREFIX}${currentSessionUserId}`, normalized);
    if (prev !== normalized) {
      notifyListeners();
    }
    return;
  }

  const prev = getActiveFamilyMemberId();
  activeFamilyMemberId = normalized;
  writeSessionStorage(LOCAL_ACTIVE_SESSION_KEY, normalized);
  if (prev !== normalized) {
    notifyListeners();
  }
}

export function subscribeActiveFamilyChange(listener: () => void): () => void {
  activeFamilyListeners.add(listener);
  return () => {
    activeFamilyListeners.delete(listener);
  };
}

export function clearFamilyProfileState(): void {
  const hadActive = activeFamilyMemberId !== null;
  cachedCloudMembers = null;
  currentSessionUserId = null;
  activeFamilyMemberId = null;
  clearAllSessionStorageActiveKeys();
  if (hadActive) {
    notifyListeners();
  }
}

export async function listFamilyMembers(options?: {
  forceRefresh?: boolean;
  authUser?: { id: string; email?: string | null } | null;
}): Promise<FamilyMember[]> {
  const strictPrivacy = checkStrictPrivacy();

  if (isSupabaseConfigured) {
    const user =
      options?.authUser !== undefined
        ? options.authUser
        : await getFastSessionUser(strictPrivacy);

    if (user?.id) {
      syncFamilySessionUser(user.id);
      const now = Date.now();
      if (
        !options?.forceRefresh &&
        cachedCloudMembers &&
        cachedCloudMembers.userId === user.id &&
        now - cachedCloudMembers.fetchedAt < CLOUD_CACHE_TTL_MS
      ) {
        return cachedCloudMembers.members.map((m) => ({ ...m }));
      }

      try {
        const res = await withTimeout(
          Promise.resolve(
            supabase
              .from('family_members')
              .select('*')
              .eq('user_id', user.id)
              .order('created_at', { ascending: true })
          ),
          4000,
          { data: null, error: new Error('Family profiles fetch timed out') } as any
        );

        if (res?.data && !res?.error && Array.isArray(res.data)) {
          const members = res.data.map((row: Record<string, any>) => rowToFamilyMember(row));
          cachedCloudMembers = { userId: user.id, members, fetchedAt: now };
          return members.map((m) => ({ ...m }));
        }
        if (res?.error) {
          console.warn('Cloud family profiles fetch failed', res.error);
        }
      } catch (err) {
        console.warn('Cloud family profiles fetch failed', err);
      }

      if (strictPrivacy) {
        return [];
      }
    } else if (strictPrivacy) {
      syncFamilySessionUser(null);
      return [];
    }
  }

  if (strictPrivacy) {
    return [];
  }

  return readLocalVaultMembers();
}

export async function createFamilyMember(input: FamilyMemberInput): Promise<FamilyMember> {
  const strictPrivacy = checkStrictPrivacy();
  const dbRow = familyMemberInputToDbRow(input);

  if (isSupabaseConfigured) {
    const user = await getFastSessionUser(strictPrivacy);
    if (user?.id) {
      syncFamilySessionUser(user.id);
      const { data, error } = await supabase
        .from('family_members')
        .insert({ user_id: user.id, ...dbRow })
        .select('*')
        .single();

      if (error || !data) {
        console.warn('Cloud family profile create failed', error);
        throw new Error(error?.message || 'Unable to save family profile.');
      }

      cachedCloudMembers = null;
      const created = rowToFamilyMember(data as Record<string, any>);
      notifyListeners();
      return created;
    } else if (strictPrivacy) {
      syncFamilySessionUser(null);
      throw new Error(AUTH_REQUIRED_ERROR);
    }
  }

  if (strictPrivacy) {
    throw new Error(AUTH_REQUIRED_ERROR);
  }

  const nowIso = new Date().toISOString();
  const existing = readLocalVaultMembers();
  const created = rowToFamilyMember({
    ...dbRow,
    id: generateLocalId(),
    created_at: nowIso,
    updated_at: nowIso,
  });

  writeLocalVaultMembers([...existing, created]);
  notifyListeners();
  return created;
}

export async function updateFamilyMember(
  id: string,
  input: FamilyMemberInput
): Promise<FamilyMember> {
  const trimmedId = String(id ?? '').trim();
  if (!trimmedId) {
    throw new Error('Family member ID is required.');
  }

  const strictPrivacy = checkStrictPrivacy();
  const dbRow = familyMemberInputToDbRow(input);

  if (isSupabaseConfigured) {
    const user = await getFastSessionUser(strictPrivacy);
    if (user?.id) {
      syncFamilySessionUser(user.id);
      const { data, error } = await supabase
        .from('family_members')
        .update(dbRow)
        .eq('id', trimmedId)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error || !data) {
        console.warn('Cloud family profile update failed', error);
        throw new Error(error?.message || 'Unable to update family profile.');
      }

      cachedCloudMembers = null;
      const updated = rowToFamilyMember(data as Record<string, any>);
      notifyListeners();
      return updated;
    } else if (strictPrivacy) {
      syncFamilySessionUser(null);
      throw new Error(AUTH_REQUIRED_ERROR);
    }
  }

  if (strictPrivacy) {
    throw new Error(AUTH_REQUIRED_ERROR);
  }

  const existing = readLocalVaultMembers();
  const idx = existing.findIndex((m) => m.id === trimmedId);
  if (idx === -1) {
    throw new Error('Family profile not found.');
  }

  const nowIso = new Date().toISOString();
  const updated = rowToFamilyMember({
    ...dbRow,
    id: trimmedId,
    created_at: existing[idx].createdAt ?? nowIso,
    updated_at: nowIso,
  });

  const next = [...existing];
  next[idx] = updated;
  writeLocalVaultMembers(next);
  notifyListeners();
  return updated;
}

export async function deleteFamilyMember(id: string): Promise<void> {
  const trimmedId = String(id ?? '').trim();
  if (!trimmedId) {
    throw new Error('Family member ID is required.');
  }

  const strictPrivacy = checkStrictPrivacy();

  if (isSupabaseConfigured) {
    const user = await getFastSessionUser(strictPrivacy);
    if (user?.id) {
      syncFamilySessionUser(user.id);
      const { error } = await supabase
        .from('family_members')
        .delete()
        .eq('id', trimmedId)
        .eq('user_id', user.id);

      if (error) {
        console.warn('Cloud family profile delete failed', error);
        throw new Error(error.message || 'Unable to delete family profile.');
      }

      cachedCloudMembers = null;
      if (getActiveFamilyMemberId() === trimmedId) {
        resetActiveMemberSilently();
      }
      notifyListeners();
      return;
    } else if (strictPrivacy) {
      syncFamilySessionUser(null);
      throw new Error(AUTH_REQUIRED_ERROR);
    }
  }

  if (strictPrivacy) {
    throw new Error(AUTH_REQUIRED_ERROR);
  }

  const existing = readLocalVaultMembers();
  const next = existing.filter((m) => m.id !== trimmedId);
  writeLocalVaultMembers(next);

  if (getActiveFamilyMemberId() === trimmedId) {
    resetActiveMemberSilently();
  }
  notifyListeners();
}
