// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FAMILY_AVATAR_COLORS,
  FAMILY_AVATAR_STYLES,
  FAMILY_LOCAL_VAULT_KEY,
  FAMILY_RELATIONSHIPS,
  clearFamilyProfileState,
  createFamilyMember,
  deleteFamilyMember,
  getActiveFamilyMemberId,
  listFamilyMembers,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
  updateFamilyMember,
} from '../services/familyProfileService';
import {
  clearLocalUserData,
  getPrimaryUserProfile,
  getUserProfile,
  saveUserProfile,
} from '../services/storageService';
import { activateVerifiedTier } from '../services/paymentService';
import { updateUserTier } from '../services/authService';
import { FamilyMemberInput, UserTier } from '../types';

const SAMPLE_CHILD: FamilyMemberInput = {
  name: 'Leo',
  relationship: 'Child',
  avatarColor: 'sky',
  age: 7,
  weight: 52,
  height: "4'1\"",
  allergies: 'Peanuts, Tree Nuts',
  medications: 'Albuterol',
  dislikedFoods: 'Mushrooms, Olives',
  activityLevel: 'Very Active',
  goal: 'General Health',
};

const SAMPLE_PARTNER: FamilyMemberInput = {
  name: 'Maya',
  relationship: 'Partner',
  avatarColor: 'violet',
  age: 33,
  weight: 138,
  height: "5'5\"",
  allergies: 'Shellfish',
  medications: 'None',
  dislikedFoods: 'Cilantro',
  activityLevel: 'Moderately Active',
  goal: 'Endurance',
};

describe('Family Profiles Service & Active Profile Switching Engine', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearFamilyProfileState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports static Tailwind avatar styles and supported relationships', () => {
    expect(FAMILY_RELATIONSHIPS).toEqual(['Child', 'Partner', 'Parent', 'Other']);
    expect(FAMILY_AVATAR_COLORS).toEqual(['emerald', 'sky', 'violet', 'amber', 'rose', 'teal']);

    for (const color of FAMILY_AVATAR_COLORS) {
      const style = FAMILY_AVATAR_STYLES[color];
      expect(style.bg).toMatch(/^bg-[a-z]+-\d+$/);
      expect(style.text).toMatch(/^text-[a-z]+-\d+$/);
      expect(style.ring).toMatch(/^ring-[a-z]+-\d+$/);
      expect(style.dot).toMatch(/^bg-[a-z]+-\d+$/);
    }
  });

  it('supports create, list, update, and delete CRUD in local vault mode', async () => {
    expect(await listFamilyMembers()).toEqual([]);

    const leo = await createFamilyMember(SAMPLE_CHILD);
    expect(leo.id).toBeTruthy();
    expect(leo.name).toBe('Leo');
    expect(leo.relationship).toBe('Child');
    expect(leo.avatarColor).toBe('sky');
    expect(leo.allergies).toBe('Peanuts, Tree Nuts');

    const maya = await createFamilyMember(SAMPLE_PARTNER);
    const listed = await listFamilyMembers();
    expect(listed).toHaveLength(2);
    expect(listed.map((m) => m.name)).toEqual(['Leo', 'Maya']);

    const updatedLeo = await updateFamilyMember(leo.id, {
      ...SAMPLE_CHILD,
      age: 8,
      allergies: 'Peanuts, Tree Nuts, Sesame',
      avatarColor: 'emerald',
    });
    expect(updatedLeo.id).toBe(leo.id);
    expect(updatedLeo.age).toBe(8);
    expect(updatedLeo.allergies).toBe('Peanuts, Tree Nuts, Sesame');
    expect(updatedLeo.avatarColor).toBe('emerald');

    await deleteFamilyMember(maya.id);
    const afterDelete = await listFamilyMembers();
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe(leo.id);

    await expect(
      createFamilyMember({ ...SAMPLE_CHILD, name: '   ' })
    ).rejects.toThrow(/name is required/i);
  });

  it('overlays active family member on getUserProfile while preserving owner email/tier and keeping getPrimaryUserProfile untouched', async () => {
    const expiresAt = Date.now() + 86_400_000 * 14;
    await saveUserProfile({
      email: 'parent@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.PASS,
      tierExpiresAt: expiresAt,
      stripeSessionId: 'cs_test_12345',
      age: 36,
      weight: 182,
      height: "5'11\"",
      allergies: 'Dairy',
      medications: 'Lisinopril',
      dislikedFoods: 'Tofu',
      activityLevel: 'Lightly Active',
      goal: 'Weight Loss',
    });

    const leo = await createFamilyMember(SAMPLE_CHILD);
    setActiveFamilyMemberId(leo.id);
    expect(getActiveFamilyMemberId()).toBe(leo.id);

    const activeProfile = await getUserProfile();
    // Owner billing & account identity preserved
    expect(activeProfile.email).toBe('parent@example.com');
    expect(activeProfile.tier).toBe(UserTier.PASS);
    expect(activeProfile.tierExpiresAt).toBe(expiresAt);
    expect(activeProfile.stripeSessionId).toBe('cs_test_12345');

    // Family member health fields overlaid
    expect(activeProfile.username).toBe('Leo');
    expect(activeProfile.age).toBe(7);
    expect(activeProfile.weight).toBe(52);
    expect(activeProfile.height).toBe("4'1\"");
    expect(activeProfile.allergies).toBe('Peanuts, Tree Nuts');
    expect(activeProfile.medications).toBe('Albuterol');
    expect(activeProfile.dislikedFoods).toBe('Mushrooms, Olives');
    expect(activeProfile.activityLevel).toBe('Very Active');
    expect(activeProfile.goal).toBe('General Health');

    // Active metadata populated
    expect(activeProfile.activeFamilyMemberId).toBe(leo.id);
    expect(activeProfile.activeFamilyMemberName).toBe('Leo');
    expect(activeProfile.activeFamilyRelationship).toBe('Child');
    expect(activeProfile.activeFamilyAvatarColor).toBe('sky');

    // Primary owner profile remains completely untouched
    const primary = await getPrimaryUserProfile();
    expect(primary.username).toBe('Jordan Rivera');
    expect(primary.allergies).toBe('Dairy');
    expect(primary.medications).toBe('Lisinopril');
    expect(primary.dislikedFoods).toBe('Tofu');
    expect(primary.activeFamilyMemberId).toBeUndefined();

    // Switching back to Self (null) restores primary profile
    setActiveFamilyMemberId(null);
    const backToSelf = await getUserProfile();
    expect(backToSelf.username).toBe('Jordan Rivera');
    expect(backToSelf.allergies).toBe('Dairy');
    expect(backToSelf.activeFamilyMemberId).toBeUndefined();
  });

  it('auto-resets active member to Self when active member is deleted or missing', async () => {
    await saveUserProfile({
      email: 'parent@example.com',
      username: 'Jordan',
      tier: UserTier.FREE,
      age: 35,
      weight: 170,
      height: "5'10\"",
      allergies: 'None',
      medications: 'None',
      dislikedFoods: '',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });

    const leo = await createFamilyMember(SAMPLE_CHILD);
    setActiveFamilyMemberId(leo.id);
    expect(getActiveFamilyMemberId()).toBe(leo.id);

    const listener = vi.fn();
    const unsub = subscribeActiveFamilyChange(listener);

    await deleteFamilyMember(leo.id);
    expect(getActiveFamilyMemberId()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    const profileAfterDelete = await getUserProfile();
    expect(profileAfterDelete.username).toBe('Jordan');
    expect(profileAfterDelete.activeFamilyMemberId).toBeUndefined();

    // Stale ID that no longer exists in listFamilyMembers() auto-resets
    setActiveFamilyMemberId('stale-nonexistent-id');
    const profileAfterStale = await getUserProfile();
    expect(getActiveFamilyMemberId()).toBeNull();
    expect(profileAfterStale.username).toBe('Jordan');

    unsub();
  });

  it('fires subscriber notifications on switch, create, update, and delete and respects unsubscribe', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActiveFamilyChange(listener);

    const leo = await createFamilyMember(SAMPLE_CHILD);
    expect(listener).toHaveBeenCalledTimes(1);

    setActiveFamilyMemberId(leo.id);
    expect(listener).toHaveBeenCalledTimes(2);

    // Re-setting the exact same ID should not spam subscribers
    setActiveFamilyMemberId(leo.id);
    expect(listener).toHaveBeenCalledTimes(2);

    await updateFamilyMember(leo.id, { ...SAMPLE_CHILD, age: 9 });
    expect(listener).toHaveBeenCalledTimes(3);

    setActiveFamilyMemberId(null);
    expect(listener).toHaveBeenCalledTimes(4);

    await deleteFamilyMember(leo.id);
    expect(listener).toHaveBeenCalledTimes(5);

    unsubscribe();
    await createFamilyMember(SAMPLE_PARTNER);
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it('enforces strict signed-out privacy mode: never reads/writes localStorage and wipes state on clearLocalUserData', async () => {
    vi.resetModules();

    const getSessionMock = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    const fromMock = vi.fn();

    vi.doMock('../services/supabaseClient', () => ({
      isSupabaseConfigured: true,
      supabaseUrl: 'https://pakdaprtlaokufychmcx.supabase.co',
      supabase: {
        auth: { getSession: getSessionMock },
        from: fromMock,
      },
    }));

    const familySvc = await import('../services/familyProfileService');
    const storageSvc = await import('../services/storageService');

    expect(storageSvc.isStrictCloudPrivacyMode()).toBe(true);

    // Seed pre-existing local data that must NEVER be read or leaked while signed out
    localStorage.setItem(
      FAMILY_LOCAL_VAULT_KEY,
      JSON.stringify([{ id: 'leaked-id', name: 'Private Kid', allergies: 'Peanuts' }])
    );
    sessionStorage.setItem('health_in_check_active_family_v1:user-123', 'leaked-id');

    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem');
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    const members = await familySvc.listFamilyMembers();
    expect(members).toEqual([]);
    expect(familySvc.getActiveFamilyMemberId()).toBeNull();

    // Attempting to set an active member while signed out is ignored
    familySvc.setActiveFamilyMemberId('leaked-id');
    expect(familySvc.getActiveFamilyMemberId()).toBeNull();

    // Mutations must throw auth-required error and never write to localStorage
    await expect(familySvc.createFamilyMember(SAMPLE_CHILD)).rejects.toThrow(
      'Please sign in to manage family profiles.'
    );
    await expect(familySvc.updateFamilyMember('leaked-id', SAMPLE_CHILD)).rejects.toThrow(
      'Please sign in to manage family profiles.'
    );
    await expect(familySvc.deleteFamilyMember('leaked-id')).rejects.toThrow(
      'Please sign in to manage family profiles.'
    );

    const familyVaultReads = getItemSpy.mock.calls.filter(([k]) => k === FAMILY_LOCAL_VAULT_KEY);
    const familyVaultWrites = setItemSpy.mock.calls.filter(([k]) => k === FAMILY_LOCAL_VAULT_KEY);
    expect(familyVaultReads).toHaveLength(0);
    expect(familyVaultWrites).toHaveLength(0);
    expect(fromMock).not.toHaveBeenCalled();

    // clearLocalUserData wipes local family vault key and sessionStorage active keys
    storageSvc.clearLocalUserData();
    expect(localStorage.getItem(FAMILY_LOCAL_VAULT_KEY)).toBeNull();
    expect(sessionStorage.getItem('health_in_check_active_family_v1:user-123')).toBeNull();
    expect(familySvc.getActiveFamilyMemberId()).toBeNull();

    vi.doUnmock('../services/supabaseClient');
    vi.resetModules();
  });

  it('uses Supabase with 30s cache and stores only active UUID in user-scoped sessionStorage when signed in', async () => {
    vi.resetModules();

    const cloudUser = { id: 'user-abc-123', email: 'owner@example.com' };
    const dbRow = {
      id: '11111111-2222-3333-4444-555555555555',
      user_id: cloudUser.id,
      name: 'Leo',
      relationship: 'Child',
      avatar_color: 'sky',
      age: 7,
      weight: 52,
      height: "4'1\"",
      allergies: 'Peanuts',
      medications: 'Albuterol',
      disliked_foods: 'Mushrooms',
      activity_level: 'Very Active',
      goal: 'General Health',
      created_at: '2026-12-25T00:00:00.000Z',
      updated_at: '2026-12-25T00:00:00.000Z',
    };

    const profileRow = {
      id: cloudUser.id,
      email: 'owner@example.com',
      username: 'Owner Name',
      tier: 'STANDARD',
      age: 36,
      weight: 175,
      height: "5'10\"",
      allergies: 'None',
      medications: 'None',
      disliked_foods: '',
      activity_level: 'Moderately Active',
      goal: 'General Health',
    };

    const familySelectOrder = vi.fn().mockResolvedValue({ data: [dbRow], error: null });
    const familyInsertSingle = vi.fn().mockResolvedValue({ data: dbRow, error: null });
    const familyDeleteEqUser = vi.fn().mockResolvedValue({ error: null });

    const fromMock = vi.fn((table: string) => {
      if (table === 'family_members') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: familySelectOrder,
            })),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: familyInsertSingle,
            })),
          })),
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: familyDeleteEqUser,
            })),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: profileRow, error: null }),
            })),
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    vi.doMock('../services/supabaseClient', () => ({
      isSupabaseConfigured: true,
      supabaseUrl: 'https://pakdaprtlaokufychmcx.supabase.co',
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { user: cloudUser } },
            error: null,
          }),
        },
        from: fromMock,
      },
    }));

    const familySvc = await import('../services/familyProfileService');
    const storageSvc = await import('../services/storageService');

    const first = await familySvc.listFamilyMembers();
    expect(first).toHaveLength(1);
    expect(first[0].name).toBe('Leo');
    expect(familySelectOrder).toHaveBeenCalledTimes(1);

    // Second call uses 30s in-memory cache
    const second = await familySvc.listFamilyMembers();
    expect(second).toHaveLength(1);
    expect(familySelectOrder).toHaveBeenCalledTimes(1);

    // forceRefresh bypasses cache
    await familySvc.listFamilyMembers({ forceRefresh: true });
    expect(familySelectOrder).toHaveBeenCalledTimes(2);

    // Switching stores ONLY the UUID in user-scoped sessionStorage (no health data, no localStorage)
    familySvc.setActiveFamilyMemberId(dbRow.id);
    const sessionVal = sessionStorage.getItem(`health_in_check_active_family_v1:${cloudUser.id}`);
    expect(sessionVal).toBe(dbRow.id);
    expect(localStorage.getItem(FAMILY_LOCAL_VAULT_KEY)).toBeNull();

    // getUserProfile overlays Leo while preserving owner's email and STANDARD tier
    const merged = await storageSvc.getUserProfile();
    expect(merged.email).toBe('owner@example.com');
    expect(merged.tier).toBe(UserTier.STANDARD);
    expect(merged.username).toBe('Leo');
    expect(merged.allergies).toBe('Peanuts');
    expect(merged.activeFamilyMemberId).toBe(dbRow.id);

    // Deleting active member invalidates cache and resets active ID to null
    await familySvc.deleteFamilyMember(dbRow.id);
    expect(familySvc.getActiveFamilyMemberId()).toBeNull();
    expect(sessionStorage.getItem(`health_in_check_active_family_v1:${cloudUser.id}`)).toBeNull();

    // Cache was invalidated by delete so next listFamilyMembers hits Supabase again
    await familySvc.listFamilyMembers();
    expect(familySelectOrder).toHaveBeenCalledTimes(3);

    vi.doUnmock('../services/supabaseClient');
    vi.resetModules();
  });

  it('defines hardened SQL migration for public.family_members with RLS, grants, trigger, and check constraints', () => {
    const sqlPath = resolve(
      process.cwd(),
      'supabase/migrations/20261225000001_family_profiles.sql'
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toMatch(/create table\s+(?:if not exists\s+)?public\.family_members/i);
    expect(sql).toContain('family_members_user_created_idx');
    expect(sql).toContain('execute function private.set_updated_at()');
    expect(sql).toContain('alter table public.family_members enable row level security');
    expect(sql).toContain('revoke all on table public.family_members from public, anon, authenticated');
    expect(sql).toContain('grant select, insert, update, delete on table public.family_members to authenticated');
    expect(sql).toContain('family_members_select_own');
    expect(sql).toContain('family_members_insert_own');
    expect(sql).toContain('family_members_update_own');
    expect(sql).toContain('family_members_delete_own');
    expect(sql).toContain('(select auth.uid()) = user_id');
    expect(sql).toContain("default 'Moderately Active'");
    expect(sql).toContain("'Sedentary', 'Lightly Active', 'Moderately Active', 'Very Active'");
  });

  it('preserves primary owner profile when activateVerifiedTier or updateUserTier runs while a family member is active', async () => {
    await saveUserProfile({
      email: 'jordan@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.FREE,
      age: 36,
      weight: 182,
      height: "5'11\"",
      allergies: 'Shellfish',
      medications: 'Lisinopril',
      dislikedFoods: 'Tofu',
      activityLevel: 'Lightly Active',
      goal: 'Weight Loss',
    });

    const leo = await createFamilyMember(SAMPLE_CHILD);
    setActiveFamilyMemberId(leo.id);

    // 1. Checkout verification / activateVerifiedTier while Leo is active
    const passProfile = await activateVerifiedTier(UserTier.PASS, 'cs_live_test_777');
    expect(passProfile.tier).toBe(UserTier.PASS);
    expect(passProfile.username).toBe('Jordan Rivera');
    expect(passProfile.allergies).toBe('Shellfish');

    const primaryAfterPass = await getPrimaryUserProfile();
    expect(primaryAfterPass.username).toBe('Jordan Rivera');
    expect(primaryAfterPass.age).toBe(36);
    expect(primaryAfterPass.allergies).toBe('Shellfish');
    expect(primaryAfterPass.medications).toBe('Lisinopril');
    expect(primaryAfterPass.dislikedFoods).toBe('Tofu');
    expect(primaryAfterPass.tier).toBe(UserTier.PASS);
    expect(primaryAfterPass.stripeSessionId).toBe('cs_live_test_777');

    // Active overlaid profile still reflects Leo + owner's upgraded PASS tier
    const activeAfterPass = await getUserProfile();
    expect(activeAfterPass.username).toBe('Leo');
    expect(activeAfterPass.allergies).toBe('Peanuts, Tree Nuts');
    expect(activeAfterPass.tier).toBe(UserTier.PASS);

    // 2. authService.updateUserTier while Leo is still active
    await updateUserTier(UserTier.STANDARD);

    const primaryAfterStandard = await getPrimaryUserProfile();
    expect(primaryAfterStandard.username).toBe('Jordan Rivera');
    expect(primaryAfterStandard.age).toBe(36);
    expect(primaryAfterStandard.allergies).toBe('Shellfish');
    expect(primaryAfterStandard.medications).toBe('Lisinopril');
    expect(primaryAfterStandard.tier).toBe(UserTier.STANDARD);

    const activeAfterStandard = await getUserProfile();
    expect(activeAfterStandard.username).toBe('Leo');
    expect(activeAfterStandard.allergies).toBe('Peanuts, Tree Nuts');
    expect(activeAfterStandard.tier).toBe(UserTier.STANDARD);
  });
});
