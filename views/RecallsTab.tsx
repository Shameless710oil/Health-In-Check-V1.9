import React, { useState, useEffect, useMemo } from 'react';
import { fetchRealRecalls } from '../services/recallService';
import { getUserProfile } from '../services/storageService';
import {
  FAMILY_AVATAR_STYLES,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
} from '../services/familyProfileService';
import { parseProfileItemList } from '../services/profileHelpers';
import { RecallFeedItem, UserProfile } from '../types';
import {
  Siren,
  RefreshCcw,
  ShieldAlert,
  AlertOctagon,
  Info,
  Search,
  X,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';

type RiskFilter = 'All' | 'Critical' | 'High' | 'Moderate';

const RISK_FILTERS: RiskFilter[] = ['All', 'Critical', 'High', 'Moderate'];

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts'],
  peanut: ['peanut', 'peanuts'],
  dairy: ['dairy', 'milk', 'whey', 'casein', 'butter', 'cheese', 'cream', 'lactose'],
  milk: ['milk', 'dairy', 'whey', 'casein', 'lactose'],
  'tree nuts': [
    'tree nut',
    'tree nuts',
    'almond',
    'almonds',
    'walnut',
    'walnuts',
    'cashew',
    'cashews',
    'pecan',
    'pecans',
    'pistachio',
    'pistachios',
    'hazelnut',
    'hazelnuts',
    'macadamia',
    'brazil nut'
  ],
  gluten: ['gluten', 'wheat', 'barley', 'rye'],
  wheat: ['wheat', 'gluten'],
  shellfish: [
    'shellfish',
    'shrimp',
    'crab',
    'lobster',
    'clam',
    'clams',
    'oyster',
    'oysters',
    'mussel',
    'mussels',
    'scallop',
    'scallops',
    'crustacean'
  ],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'soy lecithin'],
  eggs: ['egg', 'eggs'],
  egg: ['egg', 'eggs'],
  sesame: ['sesame', 'tahini']
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getMatchedAllergiesForRecall(
  item: RecallFeedItem,
  declaredAllergies: string[]
): string[] {
  if (!declaredAllergies.length) return [];
  const haystack = `${item.hazard || ''} ${item.description || ''} ${item.product_type || ''} ${item.brand_names || ''}`
    .toLowerCase();

  const matched: string[] = [];
  for (const allergen of declaredAllergies) {
    const key = allergen.trim().toLowerCase();
    if (!key) continue;
    const singular = key.endsWith('s') && key.length > 4 ? key.slice(0, -1) : key;
    const terms = new Set<string>([key, singular, ...(ALLERGEN_SYNONYMS[key] || [])]);

    const found = Array.from(terms).some((term) => {
      if (!term || term.length < 2) return false;
      const regex = new RegExp(`(?:^|\\b)${escapeRegExp(term)}(?:\\b|$)`, 'i');
      return regex.test(haystack);
    });

    if (found) {
      matched.push(allergen);
    }
  }
  return matched;
}

const RecallsTab: React.FC = () => {
  const [recalls, setRecalls] = useState<RecallFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('All');
  const [userAllergies, setUserAllergies] = useState<string[]>([]);
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    loadRecalls(false);
  }, []);

  useEffect(() => {
    let active = true;
    const loadProfileAllergies = async () => {
      try {
        const profile = await getUserProfile();
        if (!active) return;
        setActiveProfile(profile);
        const parsed = parseProfileItemList(profile?.allergies);
        setUserAllergies(parsed.isNone ? [] : parsed.items);
      } catch {
        if (active) {
          setActiveProfile(null);
          setUserAllergies([]);
        }
      }
    };
    void loadProfileAllergies();
    const unsubscribe = subscribeActiveFamilyChange(() => {
      void loadProfileAllergies();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loadRecalls = async (forceRefresh: boolean = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRealRecalls(15, { forceRefresh });
      setRecalls(data);
      if (data.length === 0) {
        setError('Unable to load live FDA recalls right now. Check your connection and tap Retry.');
      }
    } catch (e) {
      console.error(e);
      setError('Unable to load live FDA recalls right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const recallAllergyMap = useMemo(() => {
    const map = new Map<string, string[]>();
    recalls.forEach((item, idx) => {
      const key = item.id || String(idx);
      map.set(key, getMatchedAllergiesForRecall(item, userAllergies));
    });
    return map;
  }, [recalls, userAllergies]);

  const allergyMatchedSummary = useMemo(() => {
    let matchingRecallCount = 0;
    const matchedAllergenNames = new Set<string>();
    recalls.forEach((item, idx) => {
      const matches = recallAllergyMap.get(item.id || String(idx)) || [];
      if (matches.length > 0) {
        matchingRecallCount += 1;
        matches.forEach((m) => matchedAllergenNames.add(m));
      }
    });
    return {
      count: matchingRecallCount,
      allergens: Array.from(matchedAllergenNames)
    };
  }, [recalls, recallAllergyMap]);

  const filteredRecalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recalls.filter((item) => {
      if (riskFilter !== 'All' && item.risk_level !== riskFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.brand_names || ''} ${item.product_type || ''} ${item.description || ''} ${item.hazard || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [recalls, searchQuery, riskFilter]);

  const activeFamilyName = activeProfile?.activeFamilyMemberId
    ? activeProfile.activeFamilyMemberName || activeProfile.username || null
    : null;
  const activeFamilyRelationship = activeProfile?.activeFamilyMemberId
    ? activeProfile.activeFamilyRelationship
    : undefined;
  const activeFamilyStyle =
    activeProfile?.activeFamilyAvatarColor && FAMILY_AVATAR_STYLES[activeProfile.activeFamilyAvatarColor]
      ? FAMILY_AVATAR_STYLES[activeProfile.activeFamilyAvatarColor]
      : FAMILY_AVATAR_STYLES.sky;

  const getRiskColor = (level: string) => {
    switch (level) {
      case 'Critical':
        return 'bg-red-600 text-white border-red-500';
      case 'High':
        return 'bg-orange-600 text-white border-orange-500';
      default:
        return 'bg-yellow-600 text-white border-yellow-500';
    }
  };

  const getFilterPillClasses = (level: RiskFilter, isActive: boolean) => {
    if (!isActive) {
      return 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500 hover:text-white';
    }
    switch (level) {
      case 'Critical':
        return 'bg-red-600 text-white border-red-500 shadow';
      case 'High':
        return 'bg-orange-600 text-white border-orange-500 shadow';
      case 'Moderate':
        return 'bg-amber-600 text-white border-amber-500 shadow';
      default:
        return 'bg-emerald-700 text-white border-emerald-500 shadow';
    }
  };

  return (
    <div className="pt-8 px-4 pb-24 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="bg-red-500/20 p-3 rounded-full">
            <Siren className="w-8 h-8 text-red-500 animate-pulse" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">Recall Registry</h2>
            <p className="text-slate-300 text-xs">Real-time FDA food safety alerts.</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Refresh Recalls"
          onClick={() => loadRecalls(true)}
          disabled={loading}
          className="p-2 bg-slate-800 rounded-full hover:bg-slate-700 transition-colors disabled:opacity-50"
        >
          <RefreshCcw className={`w-5 h-5 text-slate-300 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Active Family Member Banner */}
      {activeFamilyName && (
        <div
          role="status"
          data-testid="recalls-active-family-banner"
          className={`mb-5 rounded-2xl bg-slate-900/95 border border-white/20 ring-1 ${activeFamilyStyle.ring} px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-lg`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${activeFamilyStyle.dot}`}
            />
            <span className="text-xs font-extrabold text-slate-100">
              Screening recalls for {activeFamilyName}
              {activeFamilyRelationship ? ` (${activeFamilyRelationship})` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveFamilyMemberId(null)}
            className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-2.5 py-1 rounded-full whitespace-nowrap transition-colors shrink-0"
          >
            Switch back to Me
          </button>
        </div>
      )}

      {/* Allergy Profile Alert Summary Banner */}
      {allergyMatchedSummary.count > 0 && (
        <div
          role="alert"
          className="bg-rose-950/90 border-2 border-rose-500 p-4 rounded-2xl mb-5 flex gap-3 items-start shadow-lg"
        >
          <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-rose-100 font-extrabold text-sm">
              Allergy Profile Alert: {allergyMatchedSummary.count} live FDA recall
              {allergyMatchedSummary.count === 1 ? ' matches' : 's match'}{' '}
              {activeFamilyName ? `${activeFamilyName}'s profile` : 'your profile'}
            </h3>
            <p className="text-rose-200 text-xs mt-1 leading-relaxed">
              Matched declared allergen{allergyMatchedSummary.allergens.length === 1 ? '' : 's'}:{' '}
              <span className="font-bold text-white">
                {allergyMatchedSummary.allergens.join(', ')}
              </span>
              . Inspect highlighted recalls below immediately.
            </p>
          </div>
        </div>
      )}

      {/* Info Banner */}
      <div className="bg-red-950/30 border border-red-900/50 p-4 rounded-xl mb-5 flex gap-3 items-start">
        <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-red-300 font-bold text-sm mb-1">Stay Vigilant</h4>
          <p className="text-slate-300 text-xs leading-relaxed">
            These alerts combine same-day FDA Recall Safety Alerts with official weekly OpenFDA enforcement reports. Always check specific lot codes on your products if you suspect a match.
          </p>
        </div>
      </div>

      {/* Search & Risk Level Filters */}
      <div className="mb-5 space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            aria-label="Search recalls"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by brand, product, or hazard..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by risk level">
          {RISK_FILTERS.map((level) => {
            const isActive = riskFilter === level;
            return (
              <button
                key={level}
                type="button"
                aria-pressed={isActive}
                onClick={() => setRiskFilter(level)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${getFilterPillClasses(
                  level,
                  isActive
                )}`}
              >
                {level}
              </button>
            );
          })}
        </div>
      </div>

      {/* List */}
      {loading && recalls.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-500 mb-4"></div>
          <p className="text-xs">Scanning FDA Safety Databases...</p>
        </div>
      ) : recalls.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <AlertOctagon className="w-8 h-8 text-amber-400 mx-auto" />
          <div>
            <h3 className="text-white font-bold text-base mb-1">Recalls Temporarily Unavailable</h3>
            <p className="text-slate-300 text-xs leading-relaxed">
              {error || 'No recent FDA recalls were returned.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadRecalls(true)}
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-xl transition-colors"
          >
            Retry Recall Feed
          </button>
        </div>
      ) : filteredRecalls.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <p className="text-slate-200 font-bold text-sm">
            No recalls match your current search or risk filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setRiskFilter('All');
            }}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl transition-colors"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecalls.map((item, idx) => {
            const matchedAllergies = recallAllergyMap.get(item.id || String(idx)) || [];
            const isAllergyMatch = matchedAllergies.length > 0;

            return (
              <div
                key={item.id || idx}
                className={`bg-slate-900 rounded-2xl overflow-hidden shadow-lg transition-all ${
                  isAllergyMatch
                    ? 'border-2 border-rose-500 ring-1 ring-rose-500/40'
                    : 'border border-slate-800 hover:border-slate-700'
                }`}
              >
                {isAllergyMatch && (
                  <div className="px-4 py-2 bg-rose-950/90 border-b border-rose-500/40 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-100">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      <span>
                        {activeFamilyName
                          ? `Matches ${activeFamilyName}'s Allergy Profile`
                          : 'Matches Your Allergy Profile'}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-rose-200">
                      {matchedAllergies.join(', ')}
                    </span>
                  </div>
                )}

                <div className="p-4 border-b border-slate-800/50 flex justify-between items-start gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1">
                      <span>{item.date} · {item.product_type} · {item.id}</span>
                      {item.source === 'fda-daily' && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-200 border border-emerald-500/40 tracking-wider">
                          Daily Alert
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-white text-base leading-snug">
                      {item.brand_names || 'Various Brands'}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider border ${getRiskColor(
                      item.risk_level
                    )}`}
                  >
                    {item.risk_level} Risk
                  </span>
                </div>

                <div className="p-4 bg-slate-800/20">
                  <div className="flex items-start gap-3 mb-3">
                    <AlertOctagon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-red-300 uppercase">Hazard:</span>
                      <span className="text-sm text-slate-200 ml-2">{item.hazard}</span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-300 mb-4 leading-relaxed">
                    {item.description}
                  </p>

                  <div className="bg-slate-900 rounded-lg p-3 border border-slate-800 flex gap-3">
                    <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-blue-300 mb-1">Action Required</div>
                      <div className="text-xs text-slate-300">{item.action_required}</div>
                      {item.source_url && item.source_url.startsWith('https://') && (
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 mt-2.5 text-xs font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
                        >
                          <span>Official FDA Notice</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-8 text-center">
        <p className="text-[10px] text-slate-400">
          Source: Live FDA Daily Safety Alerts &amp; Official OpenFDA Enforcement Reports
        </p>
      </div>
    </div>
  );
};

export default RecallsTab;

