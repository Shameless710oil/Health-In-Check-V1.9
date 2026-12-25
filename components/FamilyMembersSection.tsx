import React, { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  Check,
  Edit3,
  Heart,
  Loader2,
  Pill,
  Plus,
  ThumbsDown,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  FamilyAvatarColor,
  FamilyMember,
  FamilyMemberInput,
  FamilyRelationship,
  HealthGoal,
  UserProfile,
} from '../types';
import {
  FAMILY_AVATAR_COLORS,
  FAMILY_AVATAR_STYLES,
  FAMILY_RELATIONSHIPS,
  createFamilyMember,
  deleteFamilyMember,
  getActiveFamilyMemberId,
  listFamilyMembers,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
  updateFamilyMember,
} from '../services/familyProfileService';
import {
  COMMON_ALLERGENS,
  COMMON_DISLIKED_FOODS,
  parseProfileItemList,
  serializeProfileItemList,
} from '../services/profileHelpers';

const GOALS: HealthGoal[] = [
  'General Health',
  'Weight Loss',
  'Muscle Gain',
  'Endurance',
  'Tone & Sculpt',
];

const RELATIONSHIP_BADGE_STYLES: Record<FamilyRelationship, string> = {
  Child: 'bg-sky-500/20 border-sky-400/40 text-sky-200',
  Partner: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
  Parent: 'bg-violet-500/20 border-violet-400/40 text-violet-200',
  Other: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
};

export interface FamilyMembersSectionProps {
  primaryName: string;
}

function mergeDraftIntoList(
  currentItems: string[],
  currentIsNone: boolean,
  draft: string
): { items: string[]; isNone: boolean } {
  const trimmed = draft.trim();
  if (!trimmed) {
    return { items: currentItems, isNone: currentIsNone };
  }
  const parsed = parseProfileItemList(DOMPurify.sanitize(trimmed));
  if (parsed.isNone) {
    return { items: [], isNone: true };
  }
  if (parsed.items.length === 0) {
    return { items: currentItems, isNone: currentIsNone };
  }
  const next = [...currentItems];
  for (const item of parsed.items) {
    if (!next.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      next.push(item);
    }
  }
  return { items: next, isNone: false };
}

function getInitial(name: string): string {
  const clean = name.trim();
  return clean ? clean.charAt(0).toUpperCase() : 'M';
}

const FamilyMembersSection: React.FC<FamilyMembersSectionProps> = ({ primaryName }) => {
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => getActiveFamilyMemberId());
  const [loading, setLoading] = useState<boolean>(true);
  const [sectionError, setSectionError] = useState<string | null>(null);

  // Add / Edit drawer state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [name, setName] = useState<string>('');
  const [relationship, setRelationship] = useState<FamilyRelationship>('Child');
  const [avatarColor, setAvatarColor] = useState<FamilyAvatarColor>('sky');
  const [age, setAge] = useState<string>('');
  const [goal, setGoal] = useState<HealthGoal>('General Health');
  const [preservedWeight, setPreservedWeight] = useState<number | ''>('');
  const [preservedHeight, setPreservedHeight] = useState<string>('');
  const [preservedActivityLevel, setPreservedActivityLevel] =
    useState<UserProfile['activityLevel']>('Moderately Active');

  // Structured pickers state
  const [allergyItems, setAllergyItems] = useState<string[]>([]);
  const [noAllergies, setNoAllergies] = useState<boolean>(false);
  const [allergyDraft, setAllergyDraft] = useState<string>('');

  const [medicationItems, setMedicationItems] = useState<string[]>([]);
  const [noMedications, setNoMedications] = useState<boolean>(false);
  const [medicationDraft, setMedicationDraft] = useState<string>('');

  const [dislikedItems, setDislikedItems] = useState<string[]>([]);
  const [noDislikes, setNoDislikes] = useState<boolean>(false);
  const [dislikedDraft, setDislikedDraft] = useState<string>('');

  const [switchImmediately, setSwitchImmediately] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Inline remove confirmation state (no window.confirm)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const refresh = async () => {
      try {
        const list = await listFamilyMembers();
        if (!mounted) return;
        setMembers(list);
        setActiveId(getActiveFamilyMemberId());
      } catch (err: any) {
        if (!mounted) return;
        setSectionError(err?.message || 'Unable to load family profiles right now.');
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    refresh();

    const unsubscribe = subscribeActiveFamilyChange(() => {
      if (!mounted) return;
      setActiveId(getActiveFamilyMemberId());
      refresh();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const resetForm = () => {
    setEditingMemberId(null);
    setName('');
    setRelationship('Child');
    setAvatarColor('sky');
    setAge('');
    setGoal('General Health');
    setPreservedWeight('');
    setPreservedHeight('');
    setPreservedActivityLevel('Moderately Active');
    setAllergyItems([]);
    setNoAllergies(false);
    setAllergyDraft('');
    setMedicationItems([]);
    setNoMedications(false);
    setMedicationDraft('');
    setDislikedItems([]);
    setNoDislikes(false);
    setDislikedDraft('');
    setSwitchImmediately(false);
    setFormError(null);
  };

  const openAddForm = () => {
    resetForm();
    setConfirmRemoveId(null);
    setSectionError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (member: FamilyMember) => {
    setConfirmRemoveId(null);
    setSectionError(null);
    setFormError(null);
    setEditingMemberId(member.id);
    setName(member.name);
    setRelationship(member.relationship);
    setAvatarColor(member.avatarColor);
    setAge(member.age === '' || member.age === null || member.age === undefined ? '' : String(member.age));
    setGoal(member.goal);
    setPreservedWeight(member.weight);
    setPreservedHeight(member.height);
    setPreservedActivityLevel(member.activityLevel);

    const parsedAllergies = parseProfileItemList(member.allergies);
    setAllergyItems(parsedAllergies.items);
    setNoAllergies(parsedAllergies.isNone);
    setAllergyDraft('');

    const parsedMeds = parseProfileItemList(member.medications);
    setMedicationItems(parsedMeds.items);
    setNoMedications(parsedMeds.isNone);
    setMedicationDraft('');

    const parsedDislikes = parseProfileItemList(member.dislikedFoods);
    setDislikedItems(parsedDislikes.items);
    setNoDislikes(parsedDislikes.isNone);
    setDislikedDraft('');

    setSwitchImmediately(false);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    resetForm();
  };

  // Allergies handlers
  const handleAddAllergy = (raw: string) => {
    const next = mergeDraftIntoList(allergyItems, noAllergies, raw);
    setAllergyItems(next.items);
    setNoAllergies(next.isNone);
    setAllergyDraft('');
  };

  const handleToggleCommonAllergen = (allergen: string) => {
    const exists = allergyItems.some((item) => item.toLowerCase() === allergen.toLowerCase());
    if (exists) {
      setAllergyItems((prev) => prev.filter((item) => item.toLowerCase() !== allergen.toLowerCase()));
    } else {
      setNoAllergies(false);
      setAllergyItems((prev) => [...prev, allergen]);
    }
  };

  const handleToggleNoAllergies = () => {
    setNoAllergies((prev) => {
      const next = !prev;
      if (next) {
        setAllergyItems([]);
        setAllergyDraft('');
      }
      return next;
    });
  };

  // Medications handlers
  const handleAddMedication = (raw: string) => {
    const next = mergeDraftIntoList(medicationItems, noMedications, raw);
    setMedicationItems(next.items);
    setNoMedications(next.isNone);
    setMedicationDraft('');
  };

  const handleToggleNoMedications = () => {
    setNoMedications((prev) => {
      const next = !prev;
      if (next) {
        setMedicationItems([]);
        setMedicationDraft('');
      }
      return next;
    });
  };

  // Disliked foods handlers
  const handleAddDislike = (raw: string) => {
    const next = mergeDraftIntoList(dislikedItems, noDislikes, raw);
    setDislikedItems(next.items);
    setNoDislikes(next.isNone);
    setDislikedDraft('');
  };

  const handleToggleCommonDislike = (food: string) => {
    const exists = dislikedItems.some((item) => item.toLowerCase() === food.toLowerCase());
    if (exists) {
      setDislikedItems((prev) => prev.filter((item) => item.toLowerCase() !== food.toLowerCase()));
    } else {
      setNoDislikes(false);
      setDislikedItems((prev) => [...prev, food]);
    }
  };

  const handleToggleNoDislikes = () => {
    setNoDislikes((prev) => {
      const next = !prev;
      if (next) {
        setDislikedItems([]);
        setDislikedDraft('');
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sanitizedName = DOMPurify.sanitize(name).trim();
    if (!sanitizedName) {
      setFormError('Please enter a name for this family member.');
      return;
    }

    let parsedAge: number | '' = '';
    const trimmedAge = age.trim();
    if (trimmedAge !== '') {
      const num = Number(trimmedAge);
      if (!Number.isInteger(num) || num < 0 || num > 130) {
        setFormError('Age must be a whole number between 0 and 130.');
        return;
      }
      parsedAge = num;
    }

    const finalAllergies = mergeDraftIntoList(allergyItems, noAllergies, allergyDraft);
    const finalMeds = mergeDraftIntoList(medicationItems, noMedications, medicationDraft);
    const finalDislikes = mergeDraftIntoList(dislikedItems, noDislikes, dislikedDraft);

    const payload: FamilyMemberInput = {
      name: sanitizedName,
      relationship,
      avatarColor,
      age: parsedAge,
      weight: preservedWeight,
      height: preservedHeight,
      activityLevel: preservedActivityLevel,
      goal,
      allergies: DOMPurify.sanitize(
        serializeProfileItemList(finalAllergies.items, finalAllergies.isNone)
      ),
      medications: DOMPurify.sanitize(
        serializeProfileItemList(finalMeds.items, finalMeds.isNone)
      ),
      dislikedFoods: DOMPurify.sanitize(
        serializeProfileItemList(finalDislikes.items, finalDislikes.isNone)
      ),
    };

    setSubmitting(true);
    try {
      if (editingMemberId) {
        await updateFamilyMember(editingMemberId, payload);
      } else {
        const created = await createFamilyMember(payload);
        if (switchImmediately) {
          setActiveFamilyMemberId(created.id);
        }
      }
      const refreshed = await listFamilyMembers();
      setMembers(refreshed);
      setActiveId(getActiveFamilyMemberId());
      closeForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save family member. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setRemovingId(id);
    setSectionError(null);
    try {
      await deleteFamilyMember(id);
      if (editingMemberId === id) {
        closeForm();
      }
      setConfirmRemoveId(null);
      const refreshed = await listFamilyMembers();
      setMembers(refreshed);
      setActiveId(getActiveFamilyMemberId());
    } catch (err: any) {
      setSectionError(err?.message || 'Unable to remove family member right now.');
    } finally {
      setRemovingId(null);
    }
  };

  const handleSelectProfile = (id: string | null) => {
    setSectionError(null);
    setActiveFamilyMemberId(id);
    setActiveId(getActiveFamilyMemberId());
  };

  const normalizedOwnerName =
    primaryName && primaryName.trim() && primaryName.trim().toLowerCase() !== 'guest'
      ? primaryName.trim()
      : 'Me';

  return (
    <section
      aria-label="Family Profiles"
      className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 shrink-0 mt-0.5">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white leading-tight">Family Profiles</h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Switch profiles in 1 tap from the header when shopping or cooking for loved ones.
            </p>
          </div>
        </div>
        {!isFormOpen && (
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[36px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Family Member
          </button>
        )}
      </div>

      {sectionError && (
        <div
          role="alert"
          className="text-xs font-semibold text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3.5 py-2.5"
        >
          {sectionError}
        </div>
      )}

      {/* Me (Self) quick card */}
      <div
        aria-label="Me (Self) profile"
        className={`rounded-xl border p-3.5 transition-colors ${
          activeId === null
            ? 'bg-emerald-950/30 border-emerald-500/50'
            : 'bg-slate-800/60 border-slate-700/80'
        }`}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ring-2 ${FAMILY_AVATAR_STYLES.emerald.bg} ${FAMILY_AVATAR_STYLES.emerald.text} ${FAMILY_AVATAR_STYLES.emerald.ring}`}
              aria-hidden="true"
            >
              {getInitial(normalizedOwnerName)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-white">Me (Self)</span>
                {normalizedOwnerName !== 'Me' && (
                  <span className="text-xs text-slate-300 truncate">{normalizedOwnerName}</span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">Your primary health &amp; allergy profile</p>
            </div>
          </div>

          {activeId === null ? (
            <span className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0">
              <UserCheck className="w-3.5 h-3.5" />
              Active for Scans
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handleSelectProfile(null)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-colors shrink-0"
            >
              Use for Scans
            </button>
          )}
        </div>
      </div>

      {/* Saved family member cards */}
      {loading ? (
        <div className="flex items-center justify-center py-4 text-xs text-slate-400 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          Loading family profiles...
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 px-4 py-3.5 text-xs text-slate-300">
          No family members added yet. Add a child, partner, or parent to scan labels for their specific allergies, medications, and food dislikes.
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Saved family members">
          {members.map((member) => {
            const isActive = activeId === member.id;
            const avatarStyle = FAMILY_AVATAR_STYLES[member.avatarColor] || FAMILY_AVATAR_STYLES.sky;
            const parsedAllergies = parseProfileItemList(member.allergies);
            const parsedMeds = parseProfileItemList(member.medications);
            const parsedDislikes = parseProfileItemList(member.dislikedFoods);
            const isConfirmingRemove = confirmRemoveId === member.id;
            const isRemoving = removingId === member.id;

            const hasAnySummary =
              parsedAllergies.isNone ||
              parsedAllergies.items.length > 0 ||
              parsedMeds.isNone ||
              parsedMeds.items.length > 0 ||
              parsedDislikes.isNone ||
              parsedDislikes.items.length > 0;

            return (
              <li
                key={member.id}
                aria-label={`${member.name} family profile`}
                className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                  isActive
                    ? 'bg-emerald-950/30 border-emerald-500/50'
                    : 'bg-slate-800/60 border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ring-2 ${avatarStyle.bg} ${avatarStyle.text} ${avatarStyle.ring}`}
                      aria-hidden="true"
                    >
                      {getInitial(member.name)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">{member.name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            RELATIONSHIP_BADGE_STYLES[member.relationship]
                          }`}
                        >
                          {member.relationship}
                        </span>
                        {member.age !== '' && (
                          <span className="text-[11px] font-medium text-slate-300">
                            Age {member.age}
                          </span>
                        )}
                      </div>

                      {hasAnySummary ? (
                        <div className="text-[11px] text-slate-300 space-y-0.5 leading-snug">
                          {(parsedAllergies.isNone || parsedAllergies.items.length > 0) && (
                            <div>
                              <span className="font-semibold text-red-300">Allergies:</span>{' '}
                              {parsedAllergies.isNone ? 'None' : parsedAllergies.items.join(', ')}
                            </div>
                          )}
                          {(parsedMeds.isNone || parsedMeds.items.length > 0) && (
                            <div>
                              <span className="font-semibold text-blue-300">Medications:</span>{' '}
                              {parsedMeds.isNone ? 'None' : parsedMeds.items.join(', ')}
                            </div>
                          )}
                          {(parsedDislikes.isNone || parsedDislikes.items.length > 0) && (
                            <div>
                              <span className="font-semibold text-amber-200">Dislikes:</span>{' '}
                              {parsedDislikes.isNone ? 'None' : parsedDislikes.items.join(', ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400">
                          No allergies, medications, or dislikes added yet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {isActive ? (
                    <span className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" />
                      Active for Scans
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectProfile(member.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-colors"
                    >
                      Use for Scans
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditForm(member)}
                    aria-label={`Edit ${member.name}`}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  {!isConfirmingRemove && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(member.id)}
                      aria-label={`Remove ${member.name}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-950/70 border border-red-500/40 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                {isConfirmingRemove && (
                  <div
                    role="region"
                    aria-label={`Confirm remove ${member.name}`}
                    className="rounded-xl bg-red-950/40 border border-red-500/40 p-3 space-y-2.5"
                  >
                    <p className="text-xs text-red-100 font-medium leading-relaxed">
                      Remove <span className="font-bold">{member.name}</span>&apos;s family profile?
                      {isActive ? ' Scans will switch back to Me (Self).' : ''}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isRemoving}
                        onClick={() => handleConfirmDelete(member.id)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        {isRemoving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        disabled={isRemoving}
                        onClick={() => setConfirmRemoveId(null)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Collapsible inline Add / Edit drawer */}
      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          aria-label={editingMemberId ? 'Edit family member form' : 'Add family member form'}
          className="rounded-2xl border border-emerald-500/40 bg-slate-950/80 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-white">
              {editingMemberId ? 'Edit Family Member' : 'New Family Member'}
            </h4>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close family member form"
              className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Name */}
          <div>
            <label
              htmlFor="family-member-name"
              className="block text-xs font-bold text-emerald-300 uppercase tracking-wider mb-1.5"
            >
              Name *
            </label>
            <input
              id="family-member-name"
              type="text"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Maya"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:ring-2 focus:ring-emerald-500 outline-none placeholder:text-slate-500"
            />
          </div>

          {/* Relationship pills */}
          <div>
            <span className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
              Relationship
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Relationship">
              {FAMILY_RELATIONSHIPS.map((rel) => {
                const selected = relationship === rel;
                return (
                  <button
                    key={rel}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setRelationship(rel)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                      selected
                        ? 'bg-emerald-700 border-emerald-500 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {rel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Avatar color dots */}
          <div>
            <span className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
              Avatar Color
            </span>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Avatar Color">
              {FAMILY_AVATAR_COLORS.map((color) => {
                const style = FAMILY_AVATAR_STYLES[color];
                const selected = avatarColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Avatar color ${color}`}
                    aria-pressed={selected}
                    onClick={() => setAvatarColor(color)}
                    className={`min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center transition-all ${
                      selected
                        ? `ring-2 ring-offset-2 ring-offset-slate-950 ${style.ring} bg-slate-800`
                        : 'bg-slate-900/80 hover:bg-slate-800'
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-full ${style.dot}`} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Age & Health Goal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="family-member-age"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Age (Optional)
              </label>
              <input
                id="family-member-age"
                type="number"
                step="1"
                min={0}
                max={130}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="e.g., 8"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:ring-2 focus:ring-emerald-500 outline-none placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="family-member-goal"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5"
              >
                <Heart className="w-3 h-3 text-emerald-400" />
                Health Goal
              </label>
              <select
                id="family-member-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value as HealthGoal)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              >
                {GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Structured Allergies Picker */}
          <div className="rounded-xl border border-red-500/25 bg-red-950/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-red-300 uppercase tracking-wider">
                <AlertCircle className="w-3.5 h-3.5" />
                Allergies
              </span>
              {noAllergies ? (
                <span className="text-[10px] font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  None
                </span>
              ) : allergyItems.length > 0 ? (
                <span className="text-[10px] font-bold text-red-200 bg-red-500/15 border border-red-500/30 px-2 py-0.5 rounded-full">
                  {allergyItems.length} selected
                </span>
              ) : null}
            </div>

            <button
              type="button"
              aria-pressed={noAllergies}
              onClick={handleToggleNoAllergies}
              className={`w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                noAllergies
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              <span>No Allergies (None)</span>
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border ${
                  noAllergies ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'border-slate-500'
                }`}
              >
                {noAllergies && <Check className="w-3 h-3" />}
              </span>
            </button>

            {!noAllergies && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_ALLERGENS.map((allergen) => {
                    const selected = allergyItems.some(
                      (i) => i.toLowerCase() === allergen.toLowerCase()
                    );
                    return (
                      <button
                        key={allergen}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleToggleCommonAllergen(allergen)}
                        className={`min-h-[32px] text-[11px] px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                          selected
                            ? 'bg-red-500/25 border-red-400 text-red-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {allergen}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={allergyDraft}
                    onChange={(e) => setAllergyDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAllergy(allergyDraft);
                      }
                    }}
                    placeholder="Add family allergy (e.g. Kiwi, Red 40)..."
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:border-red-400 outline-none placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    aria-label="Add family allergy"
                    onClick={() => handleAddAllergy(allergyDraft)}
                    disabled={!allergyDraft.trim()}
                    className="min-h-[36px] px-3 py-2 bg-red-700 hover:bg-red-600 disabled:opacity-40 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>

                {allergyItems.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {allergyItems.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 bg-slate-900 border border-red-500/40 rounded-full pl-2.5 pr-1.5 py-1 text-xs text-white font-semibold"
                      >
                        <span>{item}</span>
                        <button
                          type="button"
                          aria-label={`Remove family allergy ${item}`}
                          onClick={() =>
                            setAllergyItems((prev) => prev.filter((i) => i !== item))
                          }
                          className="text-slate-300 hover:text-red-300 p-0.5 rounded-full"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Structured Medications Picker */}
          <div className="rounded-xl border border-blue-500/25 bg-blue-950/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-300 uppercase tracking-wider">
                <Pill className="w-3.5 h-3.5" />
                Medications
              </span>
              {noMedications ? (
                <span className="text-[10px] font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  None
                </span>
              ) : medicationItems.length > 0 ? (
                <span className="text-[10px] font-bold text-blue-200 bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 rounded-full">
                  {medicationItems.length} tracked
                </span>
              ) : null}
            </div>

            <button
              type="button"
              aria-pressed={noMedications}
              onClick={handleToggleNoMedications}
              className={`w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                noMedications
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              <span>No Medications (None)</span>
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border ${
                  noMedications
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'border-slate-500'
                }`}
              >
                {noMedications && <Check className="w-3 h-3" />}
              </span>
            </button>

            {!noMedications && (
              <>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={medicationDraft}
                    onChange={(e) => setMedicationDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddMedication(medicationDraft);
                      }
                    }}
                    placeholder="Add family medication (e.g. Amoxicillin)..."
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:border-blue-400 outline-none placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    aria-label="Add family medication"
                    onClick={() => handleAddMedication(medicationDraft)}
                    disabled={!medicationDraft.trim()}
                    className="min-h-[36px] px-3 py-2 bg-blue-700 hover:bg-blue-600 disabled:opacity-40 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>

                {medicationItems.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {medicationItems.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 bg-slate-900 border border-blue-500/40 rounded-full pl-2.5 pr-1.5 py-1 text-xs text-white font-semibold"
                      >
                        <span>{item}</span>
                        <button
                          type="button"
                          aria-label={`Remove family medication ${item}`}
                          onClick={() =>
                            setMedicationItems((prev) => prev.filter((i) => i !== item))
                          }
                          className="text-slate-300 hover:text-blue-300 p-0.5 rounded-full"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Structured Disliked Foods Picker */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-950/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-amber-200 uppercase tracking-wider">
                <ThumbsDown className="w-3.5 h-3.5" />
                Disliked Foods
              </span>
              {noDislikes ? (
                <span className="text-[10px] font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  None
                </span>
              ) : dislikedItems.length > 0 ? (
                <span className="text-[10px] font-bold text-amber-200 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full">
                  {dislikedItems.length} excluded
                </span>
              ) : null}
            </div>

            <button
              type="button"
              aria-pressed={noDislikes}
              onClick={handleToggleNoDislikes}
              className={`w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                noDislikes
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              <span>No Disliked Foods (None)</span>
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border ${
                  noDislikes
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'border-slate-500'
                }`}
              >
                {noDislikes && <Check className="w-3 h-3" />}
              </span>
            </button>

            {!noDislikes && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_DISLIKED_FOODS.map((food) => {
                    const selected = dislikedItems.some(
                      (i) => i.toLowerCase() === food.toLowerCase()
                    );
                    return (
                      <button
                        key={food}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleToggleCommonDislike(food)}
                        className={`min-h-[32px] text-[11px] px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                          selected
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {food}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dislikedDraft}
                    onChange={(e) => setDislikedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDislike(dislikedDraft);
                      }
                    }}
                    placeholder="Add family disliked food (e.g. Tofu)..."
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:border-amber-400 outline-none placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    aria-label="Add family disliked food"
                    onClick={() => handleAddDislike(dislikedDraft)}
                    disabled={!dislikedDraft.trim()}
                    className="min-h-[36px] px-3 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-slate-950 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>

                {dislikedItems.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {dislikedItems.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 bg-slate-900 border border-amber-500/40 rounded-full pl-2.5 pr-1.5 py-1 text-xs text-white font-semibold"
                      >
                        <span>{item}</span>
                        <button
                          type="button"
                          aria-label={`Remove family disliked food ${item}`}
                          onClick={() =>
                            setDislikedItems((prev) => prev.filter((i) => i !== item))
                          }
                          className="text-slate-300 hover:text-amber-200 p-0.5 rounded-full"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {!editingMemberId && (
            <label className="flex items-center gap-2.5 text-xs text-slate-200 font-medium cursor-pointer select-none min-h-[36px]">
              <input
                type="checkbox"
                checked={switchImmediately}
                onChange={(e) => setSwitchImmediately(e.target.checked)}
                className="w-4 h-4 rounded border-slate-600 bg-slate-900 accent-emerald-600"
              />
              <span>Switch to this profile right away</span>
            </label>
          )}

          {formError && (
            <div
              role="alert"
              className="text-xs font-semibold text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2"
            >
              {formError}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[40px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {submitting
                ? 'Saving...'
                : editingMemberId
                  ? 'Save Changes'
                  : 'Save Family Member'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={closeForm}
              className="min-h-[40px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export default FamilyMembersSection;
