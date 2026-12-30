import React, { useState, useEffect, useRef } from 'react';
import { z } from 'zod';
import DOMPurify from 'dompurify';
import { UserProfile, HealthGoal } from '../types';
import { getPrimaryUserProfile, getUserProfile, saveUserProfile, isStrictCloudPrivacyMode } from '../services/storageService';
import { deleteCurrentAccount } from '../services/authService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import {
  COMMON_ALLERGENS,
  COMMON_DISLIKED_FOODS,
  parseProfileItemList,
  serializeProfileItemList,
  getFriendlyFirstName
} from '../services/profileHelpers';
import { PLANS } from '../constants';
import {
  User,
  Ruler,
  Weight,
  Activity,
  Heart,
  AlertCircle,
  CheckCircle2,
  Pill,
  ShieldAlert,
  LogOut,
  LogIn,
  CreditCard,
  Loader2,
  MessageSquarePlus,
  Trash2,
  ExternalLink,
  Plus,
  X,
  Check,
  Sparkles,
  ThumbsDown
} from 'lucide-react';
import LegalModal from '../components/LegalModal';
import BetaFeedbackModal from '../components/BetaFeedbackModal';
import FamilyMembersSection from '../components/FamilyMembersSection';

const GOALS: HealthGoal[] = ['General Health', 'Weight Loss', 'Muscle Gain', 'Endurance', 'Tone & Sculpt'];
const ACTIVITY_LEVELS = ['Sedentary', 'Lightly Active', 'Moderately Active', 'Very Active'];

interface ProfileTabProps {
  onShowSubscription: () => void;
  onLogout: () => void | Promise<void>;
  onRequestAuth?: () => void;
  initialProfile?: UserProfile | null;
}

const FALLBACK_GUEST_PROFILE: UserProfile = {
  email: '',
  username: 'Guest',
  tier: 'FREE' as any,
  age: '',
  weight: '',
  height: '',
  allergies: '',
  medications: '',
  dislikedFoods: '',
  activityLevel: 'Moderately Active',
  goal: 'General Health'
};

const ProfileTab: React.FC<ProfileTabProps> = ({
  onShowSubscription,
  onLogout,
  onRequestAuth,
  initialProfile
}) => {
  const safeInitialProfile =
    initialProfile && !initialProfile.activeFamilyMemberId ? initialProfile : null;
  const [profile, setProfile] = useState<UserProfile | null>(safeInitialProfile);
  const [saved, setSaved] = useState(false);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showLegal, setShowLegal] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const initialAllergies = parseProfileItemList(safeInitialProfile?.allergies);
  const initialMeds = parseProfileItemList(safeInitialProfile?.medications);
  const initialDislikes = parseProfileItemList(safeInitialProfile?.dislikedFoods);

  const [allergyItems, setAllergyItems] = useState<string[]>(initialAllergies.items);
  const [noAllergies, setNoAllergies] = useState<boolean>(initialAllergies.isNone);
  const [allergyDraft, setAllergyDraft] = useState('');

  const [medicationItems, setMedicationItems] = useState<string[]>(initialMeds.items);
  const [noMedications, setNoMedications] = useState<boolean>(initialMeds.isNone);
  const [medicationDraft, setMedicationDraft] = useState('');

  const [dislikedItems, setDislikedItems] = useState<string[]>(initialDislikes.items);
  const [noDislikes, setNoDislikes] = useState<boolean>(initialDislikes.isNone);
  const [dislikedDraft, setDislikedDraft] = useState('');
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const dirtyRef = useRef(false);
  const latestValidProfileRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        let loadOwnerProfile = getUserProfile;
        try {
          if (typeof getPrimaryUserProfile === 'function') {
            loadOwnerProfile = getPrimaryUserProfile;
          }
        } catch {
          loadOwnerProfile = getUserProfile;
        }
        const p = await loadOwnerProfile();
        if (!active || dirtyRef.current) return;
        setProfile(p);
        const parsedAllergies = parseProfileItemList(p.allergies);
        setAllergyItems(parsedAllergies.items);
        setNoAllergies(parsedAllergies.isNone);

        const parsedMeds = parseProfileItemList(p.medications);
        setMedicationItems(parsedMeds.items);
        setNoMedications(parsedMeds.isNone);

        const parsedDislikes = parseProfileItemList(p.dislikedFoods);
        setDislikedItems(parsedDislikes.items);
        setNoDislikes(parsedDislikes.isNone);
      } catch (err) {
        console.warn('ProfileTab loadProfile fallback triggered:', err);
        if (active) {
          setProfile((prev) => prev ?? FALLBACK_GUEST_PROFILE);
        }
      }
    };
    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (saved) {
      const timer = setTimeout(() => setSaved(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [saved]);

  const profileSchema = z.object({
    username: z.string().max(60, 'Name must be 60 characters or fewer').optional(),
    height: z.string().max(20, 'Height string too long').optional(),
    weight: z.union([z.number().min(0, 'Weight cannot be negative').max(1000, 'Invalid weight'), z.literal('')]).optional(),
    age: z.union([
      z.number().int('Age must be a whole number').min(0, 'Age cannot be negative').max(150, 'Invalid age'),
      z.literal('')
    ]).optional(),
    goal: z.string().optional(),
    activityLevel: z.string().optional(),
    allergies: z.string().max(500, 'Too many characters').optional(),
    medications: z.string().max(500, 'Too many characters').optional(),
    dislikedFoods: z.string().max(500, 'Too many characters').optional()
  });

  const markDirty = () => {
    dirtyRef.current = true;
    setAutoSaveState('idle');
    setValidationError(null);
    setSaved(false);
    setSavedSummary(null);
  };

  useEffect(() => {
    if (!dirtyRef.current || !profile) {
      latestValidProfileRef.current = null;
      return;
    }

    const serializedAllergies = serializeProfileItemList(allergyItems, noAllergies);
    const serializedMedications = serializeProfileItemList(medicationItems, noMedications);
    const serializedDislikes = serializeProfileItemList(dislikedItems, noDislikes);
    const sanitizedName = DOMPurify.sanitize(profile.username || '').trim();

    const parsed = profileSchema.safeParse({
      username: sanitizedName,
      height: profile.height,
      weight: profile.weight,
      age: profile.age,
      goal: profile.goal,
      activityLevel: profile.activityLevel,
      allergies: serializedAllergies,
      medications: serializedMedications,
      dislikedFoods: serializedDislikes
    });

    if (!parsed.success) {
      latestValidProfileRef.current = null;
      return;
    }

    const candidate: UserProfile = {
      ...profile,
      username: sanitizedName || 'Guest',
      height: DOMPurify.sanitize(profile.height || ''),
      allergies: DOMPurify.sanitize(serializedAllergies),
      medications: DOMPurify.sanitize(serializedMedications),
      dislikedFoods: DOMPurify.sanitize(serializedDislikes)
    };
    latestValidProfileRef.current = candidate;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || !dirtyRef.current) return;
      setAutoSaveState('saving');
      try {
        await saveUserProfile(candidate);
        if (!cancelled) {
          dirtyRef.current = false;
          latestValidProfileRef.current = null;
          setAutoSaveState('saved');
        }
      } catch (err) {
        if (!cancelled) {
          setAutoSaveState('idle');
          console.warn('Auto-save failed', err);
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [profile, allergyItems, noAllergies, medicationItems, noMedications, dislikedItems, noDislikes]);

  useEffect(() => {
    return () => {
      if (dirtyRef.current && latestValidProfileRef.current) {
        dirtyRef.current = false;
        saveUserProfile(latestValidProfileRef.current).catch(() => {});
      }
    };
  }, []);

  const handleChange = (field: keyof UserProfile, value: any) => {
    if (!profile) return;
    markDirty();
    setProfile(prev => (prev ? { ...prev, [field]: value } : null));
  };

  const addAllergyItem = (raw: string) => {
    const parsed = parseProfileItemList(DOMPurify.sanitize(raw));
    if (!parsed.isNone && parsed.items.length === 0) return;
    markDirty();
    if (parsed.isNone) {
      setNoAllergies(true);
      setAllergyItems([]);
    } else {
      setNoAllergies(false);
      setAllergyItems(prev => {
        const next = [...prev];
        for (const item of parsed.items) {
          if (!next.some(existing => existing.toLowerCase() === item.toLowerCase())) {
            next.push(item);
          }
        }
        return next;
      });
    }
    setAllergyDraft('');
  };

  const toggleCommonAllergen = (allergen: string) => {
    markDirty();
    const exists = allergyItems.some(item => item.toLowerCase() === allergen.toLowerCase());
    if (exists) {
      setAllergyItems(prev => prev.filter(item => item.toLowerCase() !== allergen.toLowerCase()));
    } else {
      setNoAllergies(false);
      setAllergyItems(prev => [...prev, allergen]);
    }
  };

  const removeAllergyItem = (itemToRemove: string) => {
    markDirty();
    setAllergyItems(prev => prev.filter(item => item !== itemToRemove));
  };

  const toggleNoAllergies = () => {
    markDirty();
    setNoAllergies(prev => {
      const next = !prev;
      if (next) {
        setAllergyItems([]);
        setAllergyDraft('');
      }
      return next;
    });
  };

  const addMedicationItem = (raw: string) => {
    const parsed = parseProfileItemList(DOMPurify.sanitize(raw));
    if (!parsed.isNone && parsed.items.length === 0) return;
    markDirty();
    if (parsed.isNone) {
      setNoMedications(true);
      setMedicationItems([]);
    } else {
      setNoMedications(false);
      setMedicationItems(prev => {
        const next = [...prev];
        for (const item of parsed.items) {
          if (!next.some(existing => existing.toLowerCase() === item.toLowerCase())) {
            next.push(item);
          }
        }
        return next;
      });
    }
    setMedicationDraft('');
  };

  const removeMedicationItem = (itemToRemove: string) => {
    markDirty();
    setMedicationItems(prev => prev.filter(item => item !== itemToRemove));
  };

  const toggleNoMedications = () => {
    markDirty();
    setNoMedications(prev => {
      const next = !prev;
      if (next) {
        setMedicationItems([]);
        setMedicationDraft('');
      }
      return next;
    });
  };

  const addDislikedItem = (raw: string) => {
    const parsed = parseProfileItemList(DOMPurify.sanitize(raw));
    if (!parsed.isNone && parsed.items.length === 0) return;
    markDirty();
    if (parsed.isNone) {
      setNoDislikes(true);
      setDislikedItems([]);
    } else {
      setNoDislikes(false);
      setDislikedItems(prev => {
        const next = [...prev];
        for (const item of parsed.items) {
          if (!next.some(existing => existing.toLowerCase() === item.toLowerCase())) {
            next.push(item);
          }
        }
        return next;
      });
    }
    setDislikedDraft('');
  };

  const toggleCommonDislike = (food: string) => {
    markDirty();
    const exists = dislikedItems.some(item => item.toLowerCase() === food.toLowerCase());
    if (exists) {
      setDislikedItems(prev => prev.filter(item => item.toLowerCase() !== food.toLowerCase()));
    } else {
      setNoDislikes(false);
      setDislikedItems(prev => [...prev, food]);
    }
  };

  const removeDislikedItem = (itemToRemove: string) => {
    markDirty();
    setDislikedItems(prev => prev.filter(item => item !== itemToRemove));
  };

  const toggleNoDislikes = () => {
    markDirty();
    setNoDislikes(prev => {
      const next = !prev;
      if (next) {
        setDislikedItems([]);
        setDislikedDraft('');
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!profile) return;
    setValidationError(null);

    let finalAllergies = allergyItems;
    let finalNoAllergies = noAllergies;
    if (allergyDraft.trim()) {
      const parsedDraft = parseProfileItemList(DOMPurify.sanitize(allergyDraft));
      if (parsedDraft.isNone) {
        finalAllergies = [];
        finalNoAllergies = true;
      } else if (parsedDraft.items.length > 0) {
        finalAllergies = [...finalAllergies];
        for (const item of parsedDraft.items) {
          if (!finalAllergies.some(i => i.toLowerCase() === item.toLowerCase())) {
            finalAllergies.push(item);
          }
        }
        finalNoAllergies = false;
      }
      setAllergyItems(finalAllergies);
      setNoAllergies(finalNoAllergies);
      setAllergyDraft('');
    }

    let finalMeds = medicationItems;
    let finalNoMeds = noMedications;
    if (medicationDraft.trim()) {
      const parsedDraft = parseProfileItemList(DOMPurify.sanitize(medicationDraft));
      if (parsedDraft.isNone) {
        finalMeds = [];
        finalNoMeds = true;
      } else if (parsedDraft.items.length > 0) {
        finalMeds = [...finalMeds];
        for (const item of parsedDraft.items) {
          if (!finalMeds.some(i => i.toLowerCase() === item.toLowerCase())) {
            finalMeds.push(item);
          }
        }
        finalNoMeds = false;
      }
      setMedicationItems(finalMeds);
      setNoMedications(finalNoMeds);
      setMedicationDraft('');
    }

    let finalDislikes = dislikedItems;
    let finalNoDislikes = noDislikes;
    if (dislikedDraft.trim()) {
      const parsedDraft = parseProfileItemList(DOMPurify.sanitize(dislikedDraft));
      if (parsedDraft.isNone) {
        finalDislikes = [];
        finalNoDislikes = true;
      } else if (parsedDraft.items.length > 0) {
        finalDislikes = [...finalDislikes];
        for (const item of parsedDraft.items) {
          if (!finalDislikes.some(i => i.toLowerCase() === item.toLowerCase())) {
            finalDislikes.push(item);
          }
        }
        finalNoDislikes = false;
      }
      setDislikedItems(finalDislikes);
      setNoDislikes(finalNoDislikes);
      setDislikedDraft('');
    }

    const serializedAllergies = serializeProfileItemList(finalAllergies, finalNoAllergies);
    const serializedMedications = serializeProfileItemList(finalMeds, finalNoMeds);
    const serializedDislikes = serializeProfileItemList(finalDislikes, finalNoDislikes);
    const sanitizedName = DOMPurify.sanitize(profile.username || '').trim();

    try {
      profileSchema.parse({
        username: sanitizedName,
        height: profile.height,
        weight: profile.weight,
        age: profile.age,
        goal: profile.goal,
        activityLevel: profile.activityLevel,
        allergies: serializedAllergies,
        medications: serializedMedications,
        dislikedFoods: serializedDislikes
      });
    } catch (e: any) {
      setValidationError(e.errors?.[0]?.message || 'Invalid profile data');
      return;
    }

    const sanitizedProfile: UserProfile = {
      ...profile,
      username: sanitizedName || 'Guest',
      height: DOMPurify.sanitize(profile.height || ''),
      allergies: DOMPurify.sanitize(serializedAllergies),
      medications: DOMPurify.sanitize(serializedMedications),
      dislikedFoods: DOMPurify.sanitize(serializedDislikes)
    };

    setSaving(true);
    try {
      await saveUserProfile(sanitizedProfile);
      dirtyRef.current = false;
      latestValidProfileRef.current = null;
      setAutoSaveState('saved');
      setProfile(sanitizedProfile);
      setSaved(true);

      const friendly = getFriendlyFirstName(sanitizedProfile.username);
      const allergyDesc = finalNoAllergies
        ? 'no allergies'
        : finalAllergies.length > 0
          ? `${finalAllergies.length} ${finalAllergies.length === 1 ? 'allergy' : 'allergies'}`
          : 'allergies not set';
      const medDesc = finalNoMeds
        ? 'no medications'
        : finalMeds.length > 0
          ? `${finalMeds.length} ${finalMeds.length === 1 ? 'medication' : 'medications'}`
          : 'medications not set';
      const dislikeDesc =
        finalDislikes.length > 0
          ? ` · avoiding ${finalDislikes.length} disliked ${finalDislikes.length === 1 ? 'food' : 'foods'}`
          : '';
      setSavedSummary(
        friendly
          ? `Profile saved for ${friendly} — screening ${allergyDesc} & ${medDesc}${dislikeDesc}.`
          : `Profile saved — screening ${allergyDesc} & ${medDesc}${dislikeDesc}.`
      );
    } catch (err: any) {
      setSaved(false);
      setSavedSummary(null);
      setValidationError(err?.message || 'Unable to save profile right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    dirtyRef.current = false;
    latestValidProfileRef.current = null;
    try {
      await onLogout();
    } finally {
      setSigningOut(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteCurrentAccount();
      setShowDeleteConfirm(false);
      setDeleteConfirmText('');
      onLogout();
    } catch (err: any) {
      setDeleteError(err?.message || 'Unable to delete account right now. Please try again.');
    } finally {
      setDeletingAccount(false);
    }
  };

  if (!profile) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
      </div>
    );
  }

  const isGuest = !profile.email;
  const requireSignInForProfile = isStrictCloudPrivacyMode() && isGuest;
  const currentPlan = PLANS[profile.tier] || PLANS.FREE;
  const friendlyFirstName = getFriendlyFirstName(profile.username);
  const nameInputValue =
    profile.username === 'Guest' || profile.username === 'User' ? '' : profile.username;

  if (requireSignInForProfile) {
    return (
      <div className="pt-8 px-4 pb-24 min-h-screen">
        <LegalModal
          isOpen={showLegal}
          onAccept={() => {}}
          isViewOnly={true}
          onClose={() => setShowLegal(false)}
        />
        <BetaFeedbackModal
          isOpen={showFeedback}
          onClose={() => setShowFeedback(false)}
        />
        <div className="max-w-md mx-auto space-y-5">
          <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl p-7 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <User className="w-7 h-7 text-emerald-400" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-black text-white">Your Profile Is Private</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sign in with Google or email to view and edit your name, allergies, medications, and food dislikes. Personal health details are never stored on shared browsers while signed out.
              </p>
            </div>
            {onRequestAuth && (
              <button
                type="button"
                onClick={onRequestAuth}
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Sign In / Create Account
              </button>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowFeedback(true)}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Report Bug / Feedback
            </button>
            <button
              type="button"
              onClick={() => setShowLegal(true)}
              className="w-full py-3 border border-slate-700 rounded-xl text-slate-300 text-xs font-bold uppercase tracking-wider hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <ShieldAlert className="w-4 h-4" />
              View Legal Disclaimer
            </button>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <a
                href="/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>Privacy</span>
              </a>
              <a
                href="/terms.html"
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3 h-3 text-sky-400 shrink-0" />
                <span>Terms</span>
              </a>
              <a
                href="/delete-account.html"
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                <span>Delete Data</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-8 px-4 pb-24 min-h-screen">
      <LegalModal
        isOpen={showLegal}
        onAccept={() => {}}
        isViewOnly={true}
        onClose={() => setShowLegal(false)}
      />

      <BetaFeedbackModal
        isOpen={showFeedback}
        onClose={() => setShowFeedback(false)}
      />

      <div className="max-w-md mx-auto">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-emerald-500/15 border border-emerald-500/30 p-3 rounded-full shrink-0">
              <User className="w-8 h-8 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold text-white truncate">
                {friendlyFirstName ? `Hi, ${friendlyFirstName}` : 'Your Profile'}
              </h2>
              <p className="text-slate-400 text-xs truncate">{profile.email || 'Guest Mode (Local Vault)'}</p>
            </div>
          </div>
          {autoSaveState === 'saving' && (
            <span className="shrink-0 text-[10px] font-bold text-slate-300 bg-slate-800 border border-slate-700 px-2.5 py-1 rounded-full">
              Saving...
            </span>
          )}
          {autoSaveState === 'saved' && (
            <span className="shrink-0 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-full">
              Auto-saved
            </span>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-3 opacity-5">
              <CreditCard className="w-24 h-24" />
            </div>
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4">Account &amp; Plan</h3>

            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-sm text-slate-400">Current Plan</div>
                <div className="text-xl font-black text-white">{currentPlan.name}</div>
              </div>
              <button
                onClick={onShowSubscription}
                className="bg-emerald-700 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors"
              >
                Manage / Upgrade
              </button>
            </div>

            {isGuest ? (
              isSupabaseConfigured && onRequestAuth ? (
                <button
                  onClick={onRequestAuth}
                  className="flex items-center gap-2 text-emerald-400 text-xs font-bold hover:text-emerald-300"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign In / Sync to Cloud
                </button>
              ) : (
                <div className="text-[11px] text-slate-500 font-semibold">
                  Local Vault Active — Scans &amp; preferences are saved privately on this device.
                </div>
              )
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                disabled={signingOut}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-xs font-bold transition-colors disabled:opacity-60"
              >
                {signingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                {signingOut ? 'Signing out...' : 'Sign Out'}
              </button>
            )}
          </div>

          <FamilyMembersSection primaryName={profile.username || 'Me'} />

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
            <div>
              <label
                htmlFor="profile-name-input"
                className="flex items-center gap-2 text-xs font-bold text-emerald-400 uppercase tracking-wider mb-2"
              >
                <Sparkles className="w-3.5 h-3.5" /> Your Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                maxLength={60}
                placeholder="What should we call you?"
                value={nameInputValue}
                onChange={(e) => handleChange('username', e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-emerald-500 outline-none placeholder:text-slate-500"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Used to personalize your home screen, reports, and meal plans.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  <Ruler className="w-3 h-3" /> Height
                </label>
                <input
                  type="text"
                  placeholder="e.g. 5'10"
                  value={profile.height}
                  onChange={(e) => handleChange('height', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-orange-500 outline-none"
                />
              </div>
              <div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  <Weight className="w-3 h-3" /> Weight (lbs)
                </label>
                <input
                  type="number"
                  placeholder="lbs"
                  value={profile.weight}
                  onChange={(e) => handleChange('weight', e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-orange-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">
                Age
              </label>
              <input
                type="number"
                step="1"
                placeholder="Years"
                value={profile.age}
                onChange={(e) => handleChange('age', e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                <Heart className="w-3 h-3" /> Health Goal
              </label>
              <div className="grid grid-cols-2 gap-2">
                {GOALS.map(g => (
                  <button
                    type="button"
                    key={g}
                    onClick={() => handleChange('goal', g)}
                    className={`text-xs p-2.5 rounded-lg border transition-all text-left ${
                      profile.goal === g
                        ? 'bg-orange-500/20 border-orange-500 text-orange-300 font-bold'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                <Activity className="w-3 h-3" /> Activity Level
              </label>
              <select
                value={profile.activityLevel}
                onChange={(e) => handleChange('activityLevel', e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-orange-500 outline-none"
              >
                {ACTIVITY_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>

            <div className="rounded-xl border border-red-500/25 bg-red-950/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-bold text-red-400 uppercase tracking-wider">
                  <AlertCircle className="w-3.5 h-3.5" /> Allergies / Intolerances
                </label>
                {noAllergies ? (
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    Confirmed: None
                  </span>
                ) : allergyItems.length > 0 ? (
                  <span className="text-[10px] font-bold text-red-300 bg-red-500/15 border border-red-500/30 px-2 py-0.5 rounded-full">
                    {allergyItems.length} {allergyItems.length === 1 ? 'allergy' : 'allergies'} active
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                aria-pressed={noAllergies}
                onClick={toggleNoAllergies}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all ${
                  noAllergies
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <span>No Known Allergies (None)</span>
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
                      const active = allergyItems.some(i => i.toLowerCase() === allergen.toLowerCase());
                      return (
                        <button
                          key={allergen}
                          type="button"
                          onClick={() => toggleCommonAllergen(allergen)}
                          className={`text-[11px] px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                            active
                              ? 'bg-red-500/25 border-red-400 text-red-200'
                              : 'bg-slate-800/70 border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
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
                          addAllergyItem(allergyDraft);
                        }
                      }}
                      placeholder="Add an allergy (e.g. Red 40, Kiwi)..."
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:border-red-400 outline-none placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      aria-label="Add Allergy"
                      onClick={() => addAllergyItem(allergyDraft)}
                      disabled={!allergyDraft.trim()}
                      className="px-3 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  {allergyItems.length > 0 && (
                    <ul className="space-y-1.5 pt-1">
                      {allergyItems.map((item) => (
                        <li
                          key={item}
                          className="flex items-center justify-between bg-slate-900/90 border border-red-500/30 rounded-lg px-3 py-2 text-xs text-white"
                        >
                          <span className="font-semibold">{item}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item}`}
                            onClick={() => removeAllergyItem(item)}
                            className="text-slate-400 hover:text-red-400 p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            <div className="rounded-xl border border-blue-500/25 bg-blue-950/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-bold text-blue-400 uppercase tracking-wider">
                  <Pill className="w-3.5 h-3.5" /> Current Medications
                </label>
                {noMedications ? (
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    Confirmed: None
                  </span>
                ) : medicationItems.length > 0 ? (
                  <span className="text-[10px] font-bold text-blue-300 bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 rounded-full">
                    {medicationItems.length} {medicationItems.length === 1 ? 'medication' : 'medications'} tracked
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                aria-pressed={noMedications}
                onClick={toggleNoMedications}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all ${
                  noMedications
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <span>No Current Medications (None)</span>
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border ${
                    noMedications ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'border-slate-500'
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
                          addMedicationItem(medicationDraft);
                        }
                      }}
                      placeholder="Add a medication (e.g. Warfarin, Lipitor)..."
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:border-blue-400 outline-none placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      aria-label="Add Medication"
                      onClick={() => addMedicationItem(medicationDraft)}
                      disabled={!medicationDraft.trim()}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  {medicationItems.length > 0 && (
                    <ul className="space-y-1.5 pt-1">
                      {medicationItems.map((item) => (
                        <li
                          key={item}
                          className="flex items-center justify-between bg-slate-900/90 border border-blue-500/30 rounded-lg px-3 py-2 text-xs text-white"
                        >
                          <span className="font-semibold">{item}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item}`}
                            onClick={() => removeMedicationItem(item)}
                            className="text-slate-400 hover:text-blue-400 p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                *For educational awareness only — not medical or pharmacy advice. Each medication is checked individually for general food–drug notes; always verify with your doctor or pharmacist.
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/25 bg-amber-950/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                  <ThumbsDown className="w-3.5 h-3.5" /> Foods You Dislike
                </label>
                {noDislikes ? (
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    Confirmed: None
                  </span>
                ) : dislikedItems.length > 0 ? (
                  <span className="text-[10px] font-bold text-amber-200 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full">
                    {dislikedItems.length} {dislikedItems.length === 1 ? 'food' : 'foods'} excluded
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                aria-pressed={noDislikes}
                onClick={toggleNoDislikes}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all ${
                  noDislikes
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <span>No Food Dislikes (None)</span>
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border ${
                    noDislikes ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'border-slate-500'
                  }`}
                >
                  {noDislikes && <Check className="w-3 h-3" />}
                </span>
              </button>

              {!noDislikes && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_DISLIKED_FOODS.map((food) => {
                      const active = dislikedItems.some(i => i.toLowerCase() === food.toLowerCase());
                      return (
                        <button
                          key={food}
                          type="button"
                          onClick={() => toggleCommonDislike(food)}
                          className={`text-[11px] px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                            active
                              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                              : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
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
                          addDislikedItem(dislikedDraft);
                        }
                      }}
                      placeholder="Add a food you dislike (e.g. Liver, Tofu)..."
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:border-amber-400 outline-none placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      aria-label="Add Disliked Food"
                      onClick={() => addDislikedItem(dislikedDraft)}
                      disabled={!dislikedDraft.trim()}
                      className="px-3 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  {dislikedItems.length > 0 && (
                    <ul className="space-y-1.5 pt-1">
                      {dislikedItems.map((item) => (
                        <li
                          key={item}
                          className="flex items-center justify-between bg-slate-900/90 border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-white"
                        >
                          <span className="font-semibold">{item}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item}`}
                            onClick={() => removeDislikedItem(item)}
                            className="text-slate-400 hover:text-amber-300 p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              <p className="text-[11px] text-slate-400">
                *Kept out of meal ideas, healthier swaps, and nutrition gap recommendations.
              </p>
            </div>

            {validationError && (
              <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                {validationError}
              </p>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              className={`w-full py-4 rounded-xl font-bold shadow-lg flex items-center justify-center gap-2 transition-all ${
                saved
                  ? 'bg-emerald-700 text-white'
                  : 'bg-orange-600 hover:bg-orange-500 text-white disabled:opacity-50'
              }`}
            >
              {saving ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : saved ? (
                <>
                  <CheckCircle2 className="w-5 h-5" /> Saved
                </>
              ) : (
                'Save Profile'
              )}
            </button>

            {savedSummary && (
              <div className="flex items-start gap-2 text-xs font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>{savedSummary}</span>
              </div>
            )}

            <button
              onClick={() => setShowFeedback(true)}
              className="w-full py-3 mt-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Report Bug / Feedback
            </button>

            <button
              onClick={() => setShowLegal(true)}
              className="w-full py-3 mt-2 border border-slate-700 rounded-xl text-slate-400 text-xs font-bold uppercase tracking-wider hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <ShieldAlert className="w-4 h-4" />
              View Legal Disclaimer
            </button>

            <div className="pt-4 mt-2 border-t border-slate-800 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Privacy &amp; Data
              </div>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href="/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>Privacy</span>
                </a>
                <a
                  href="/terms.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-sky-400 shrink-0" />
                  <span>Terms</span>
                </a>
                <a
                  href="/delete-account.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-2 border border-slate-700 rounded-xl text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>Delete Data</span>
                </a>
              </div>

              {!isGuest && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteConfirmText('');
                    setShowDeleteConfirm(true);
                  }}
                  className="w-full py-3 mt-2 bg-red-950/30 hover:bg-red-950/60 border border-red-500/30 rounded-xl text-red-400 text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Account &amp; All Data
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="bg-slate-900 border border-red-500/40 w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/15 text-red-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Delete Account &amp; All Data</h3>
                <p className="text-xs text-red-400 font-semibold">This action is permanent and cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Deleting your account permanently removes your login, health profile, saved family profiles, saved scans, daily food logs, and usage records from Supabase and this device. Prior beta feedback is anonymized.
            </p>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Type DELETE to confirm
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-white text-sm focus:border-red-500 outline-none"
              />
            </div>

            {deleteError && (
              <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                {deleteError}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deletingAccount}
                className="flex-1 py-3 rounded-xl border border-slate-700 text-slate-300 text-xs font-bold hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white text-xs font-bold transition-colors flex items-center justify-center gap-2"
              >
                {deletingAccount ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Permanently Delete Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfileTab;
