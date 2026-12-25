import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, Check, UserPlus } from 'lucide-react';
import { FamilyMember } from '../types';
import {
  FAMILY_AVATAR_STYLES,
  getActiveFamilyMemberId,
  listFamilyMembers,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
} from '../services/familyProfileService';
import { isStrictCloudPrivacyMode } from '../services/storageService';
import { getFriendlyFirstName, parseProfileItemList } from '../services/profileHelpers';

export interface FamilyProfileSwitcherProps {
  isSignedIn: boolean;
  primaryName: string;
  primaryAllergiesCount?: number;
  primaryMedicationsCount?: number;
  onManageFamily: () => void;
}

function formatScreeningSummary(allergiesCount: number, medicationsCount: number): string {
  const allergyText = `${allergiesCount} ${allergiesCount === 1 ? 'allergy' : 'allergies'}`;
  const medText = `${medicationsCount} ${medicationsCount === 1 ? 'med' : 'meds'}`;
  return `${allergyText} · ${medText}`;
}

const FamilyProfileSwitcher: React.FC<FamilyProfileSwitcherProps> = ({
  isSignedIn,
  primaryName,
  primaryAllergiesCount = 0,
  primaryMedicationsCount = 0,
  onManageFamily,
}) => {
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => getActiveFamilyMemberId());
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const hideForStrictPrivacy = isStrictCloudPrivacyMode() && !isSignedIn;

  useEffect(() => {
    let mounted = true;
    const sync = async () => {
      if (isStrictCloudPrivacyMode() && !isSignedIn) {
        if (mounted) {
          setMembers([]);
          setActiveId(null);
          setIsOpen(false);
        }
        return;
      }

      if (mounted) {
        setActiveId(getActiveFamilyMemberId());
      }
      try {
        const list = await listFamilyMembers();
        if (!mounted) return;
        setMembers(list);
        setActiveId(getActiveFamilyMemberId());
      } catch (err) {
        console.warn('Failed to load family profiles for header switcher', err);
      }
    };

    void sync();
    const unsubscribe = subscribeActiveFamilyChange(() => {
      void sync();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [isSignedIn]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (hideForStrictPrivacy) {
    return null;
  }

  const ownerFirstName = getFriendlyFirstName(primaryName) || 'Me';
  const activeMember = activeId ? members.find((m) => m.id === activeId) ?? null : null;
  const activeMemberFirstName = activeMember
    ? getFriendlyFirstName(activeMember.name) || activeMember.name.trim() || 'Family'
    : null;

  const activeStyle = activeMember
    ? FAMILY_AVATAR_STYLES[activeMember.avatarColor] ?? FAMILY_AVATAR_STYLES.sky
    : null;

  const triggerLabel = activeMemberFirstName || ownerFirstName;
  const triggerDotClass = activeStyle ? activeStyle.dot : 'bg-emerald-400';

  const handleSelectSelf = () => {
    setActiveFamilyMemberId(null);
    setActiveId(null);
    setIsOpen(false);
  };

  const handleSelectMember = (memberId: string) => {
    setActiveFamilyMemberId(memberId);
    setActiveId(memberId);
    setIsOpen(false);
  };

  const handleManageClick = () => {
    setIsOpen(false);
    onManageFamily();
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Switch active family profile"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-full border text-xs font-bold text-slate-100 whitespace-nowrap transition-all shrink-0 ${
          activeStyle
            ? `bg-slate-800/95 border-white/25 ring-2 ${activeStyle.ring}`
            : 'bg-white/5 hover:bg-white/10 border-white/15'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full shrink-0 ${triggerDotClass}`}
        />
        <span className="max-w-[84px] truncate">{triggerLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3.5 h-3.5 text-slate-300 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Scanning & Screening For"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] z-50 rounded-2xl bg-slate-900 border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-white/10 bg-slate-950/70">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-300">
              Scanning &amp; Screening For
            </span>
          </div>

          <div className="py-1 max-h-72 overflow-y-auto divide-y divide-white/5">
            {/* Primary Owner (Self) Row */}
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!activeMember}
              onClick={handleSelectSelf}
              className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                !activeMember ? 'bg-emerald-500/10' : 'hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 flex items-center justify-center text-xs font-black shrink-0"
                >
                  {ownerFirstName.charAt(0).toUpperCase() || 'M'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-100 truncate">
                      {ownerFirstName}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 shrink-0">
                      Self
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-300 mt-0.5">
                    {formatScreeningSummary(primaryAllergiesCount, primaryMedicationsCount)}
                  </div>
                </div>
              </div>
              {!activeMember && (
                <Check aria-hidden="true" className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
            </button>

            {/* Saved Family Members */}
            {members.map((member) => {
              const style = FAMILY_AVATAR_STYLES[member.avatarColor] ?? FAMILY_AVATAR_STYLES.sky;
              const isSelected = activeMember?.id === member.id;
              const allergyCount = parseProfileItemList(member.allergies).items.length;
              const medCount = parseProfileItemList(member.medications).items.length;
              const initial = member.name.trim().charAt(0).toUpperCase() || '?';

              return (
                <button
                  key={member.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => handleSelectMember(member.id)}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-white/10' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      aria-hidden="true"
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${style.bg} ${style.text}`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {member.name}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-white/15 shrink-0">
                          {member.relationship}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-slate-300 mt-0.5">
                        {formatScreeningSummary(allergyCount, medCount)}
                      </div>
                    </div>
                  </div>
                  {isSelected && (
                    <Check aria-hidden="true" className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {members.length === 0 && (
            <div className="px-4 py-2.5 border-t border-white/10 bg-slate-950/40 text-[11px] text-slate-300 leading-relaxed">
              Add kids, partner, or parents to switch allergies &amp; meds in 1 tap.
            </div>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleManageClick}
            className="w-full px-4 py-3 border-t border-white/10 bg-slate-950/60 hover:bg-emerald-500/15 text-emerald-300 hover:text-emerald-200 text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <UserPlus aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>+ Add / Manage Family</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default FamilyProfileSwitcher;
