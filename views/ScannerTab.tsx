
import React, { useState, useEffect, useMemo } from 'react';
import { AppState, AnalysisReport, HistoryEntry, RecallFeedItem, UserProfile } from '../types';
import Scanner from '../components/Scanner';
import Report from '../components/Report';
import SystemInfo from '../components/SystemInfo';
import ProductCompareModal from '../components/ProductCompareModal';
import { runOCRAgent, runAnalysisAgent } from '../services/geminiService';
import { fetchRealRecalls } from '../services/recallService';
import { getHistory, saveReport, getUserProfile } from '../services/storageService';
import {
  FAMILY_AVATAR_STYLES,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
} from '../services/familyProfileService';
import { canPerformAction, incrementUsage, AccessBlockReason } from '../services/authService';
import { getFriendlyFirstName, parseProfileItemList } from '../services/profileHelpers';
import { computePantryInsights, PantryGrade } from '../services/insightsEngine';
import {
  FlaskConical,
  Siren,
  ChevronRight,
  Cloud,
  Sparkles,
  ShieldCheck,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Scale,
} from 'lucide-react';

interface ScannerTabProps {
  onShowSubscription: () => void;
  onAccessBlocked?: (reason: AccessBlockReason, message?: string, email?: string | null) => void;
  onOpenCompare?: (history: HistoryEntry[]) => void;
}

const extractBarcodeMetadata = (
  detectedQrData: string | null
): { barcode?: string; nova_group?: 1 | 2 | 3 | 4 } => {
  if (!detectedQrData) return {};
  try {
    const parsed = JSON.parse(detectedQrData);
    if (!parsed || typeof parsed !== 'object') return {};

    const metadata: { barcode?: string; nova_group?: 1 | 2 | 3 | 4 } = {};
    if (typeof parsed.barcode === 'string' && parsed.barcode.trim()) {
      metadata.barcode = parsed.barcode.trim();
    }
    const rawNova = parsed.novaGroup ?? parsed.nova_group;
    if (rawNova === 1 || rawNova === 2 || rawNova === 3 || rawNova === 4) {
      metadata.nova_group = rawNova;
    }
    return metadata;
  } catch {
    return {};
  }
};

const getGradeBadgeStyle = (grade: PantryGrade | null): string => {
  switch (grade) {
    case 'A':
    case 'B':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'C':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'D':
    case 'F':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    default:
      return 'bg-white/10 text-slate-300 border-white/15';
  }
};

function formatScreenedForLabel(profile: UserProfile | null): string | undefined {
  if (!profile?.activeFamilyMemberId || !profile.activeFamilyMemberName) {
    return undefined;
  }
  return profile.activeFamilyRelationship
    ? `${profile.activeFamilyMemberName} (${profile.activeFamilyRelationship})`
    : profile.activeFamilyMemberName;
}

const ScannerTab: React.FC<ScannerTabProps> = ({
  onShowSubscription,
  onAccessBlocked,
  onOpenCompare,
}) => {
  const [appState, setAppState] = useState<AppState>(AppState.LANDING);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportScreenedForLabel, setReportScreenedForLabel] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [showSystemInfo, setShowSystemInfo] = useState(false);
  const [topRecall, setTopRecall] = useState<RecallFeedItem | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [processingStep, setProcessingStep] = useState<string>('Reading printed ingredients from label...');
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [compareInitialId, setCompareInitialId] = useState<string | undefined>(undefined);

  const pantryInsights = useMemo(() => computePantryInsights(history), [history]);
  const compareHistory = useMemo<HistoryEntry[]>(() => {
    if (!report) return history;
    const exists = history.some(
      (entry) =>
        (entry.report.timestamp && report.timestamp && entry.report.timestamp === report.timestamp) ||
        (entry.report.product_name === report.product_name &&
          entry.report.overall_score === report.overall_score)
    );
    if (exists) return history;
    return [
      {
        id: `current-${report.timestamp || Date.now()}`,
        date: report.timestamp || Date.now(),
        report,
      },
      ...history,
    ];
  }, [history, report]);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      setLoadingHistory(true);
      const [data, profile] = await Promise.all([getHistory(), getUserProfile()]);
      if (!active) return;
      setHistory(data);
      setUserProfile(profile);
      setLoadingHistory(false);
    };
    void loadData();
    return () => {
      active = false;
    };
  }, [appState]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeActiveFamilyChange(() => {
      void (async () => {
        try {
          const refreshed = await getUserProfile();
          if (active) {
            setUserProfile(refreshed);
          }
        } catch (err) {
          console.warn('Failed to refresh active family profile in ScannerTab', err);
        }
      })();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const loadSafetyBulletin = async () => {
      // Prefetch 20 recalls once so runAnalysisAgent gets an instant 0ms cache hit
      const recalls = await fetchRealRecalls(20);
      if (recalls && recalls.length > 0) {
        setTopRecall(recalls[0]);
      }
    };
    loadSafetyBulletin();
  }, []);

  const handleInitiateScanClick = async () => {
    setError(null);
    const check = await canPerformAction('SCAN');
    if (!check.allowed) {
      if (onAccessBlocked) {
        onAccessBlocked(check.reason || 'DAILY_LIMIT_REACHED', check.message, check.email);
      } else {
        onShowSubscription();
      }
      return;
    }
    setAppState(AppState.SCANNING);
  };

  const handleScanStart = () => {
    setError(null);
    setProcessingStep('Step 1 of 2 · Reading printed ingredients from label...');
    setAppState(AppState.PROCESSING);
  };

  const handleScanComplete = async (imageBase64: string, detectedQrData: string | null) => {
    try {
      const barcodeMetadata = extractBarcodeMetadata(detectedQrData);

      setProcessingStep(
        imageBase64
          ? 'Step 1 of 2 · Reading printed ingredients from label...'
          : 'Step 1 of 2 · Preparing ingredient list...'
      );
      const [ocrResult, profile] = await Promise.all([
        runOCRAgent(imageBase64, detectedQrData),
        getUserProfile()
      ]);

      setProcessingStep(
        `Step 2 of 2 · Analyzing ${ocrResult.ingredients?.length || 0} ingredients & checking FDA recalls...`
      );
      const analysisReport = await runAnalysisAgent(
        ocrResult.ingredients || [],
        ocrResult.qrData,
        profile,
        ocrResult.productName,
        'SCAN'
      );

      const enrichedReport: AnalysisReport = {
        ...analysisReport,
        ...(barcodeMetadata.barcode ? { barcode: barcodeMetadata.barcode } : {}),
        ...(barcodeMetadata.nova_group ? { nova_group: barcodeMetadata.nova_group } : {}),
      };

      // Show report immediately while persisting to cloud history in background
      setReport(enrichedReport);
      setReportScreenedForLabel(formatScreenedForLabel(profile));
      setAppState(AppState.REPORT);
      saveReport(enrichedReport).catch((e) => console.warn('Background saveReport failed:', e));
      incrementUsage('SCAN');
    } catch (err: any) {
      if (
        onAccessBlocked &&
        (err?.code === 'AUTH_REQUIRED' ||
          err?.code === 'BETA_ACCESS_REQUIRED' ||
          err?.code === 'ACCESS_PAUSED' ||
          err?.code === 'DAILY_LIMIT_REACHED')
      ) {
        onAccessBlocked(err.code, err.message);
        setAppState(AppState.LANDING);
        return;
      }
      setError(err.message || "Analysis failed.");
      setAppState(AppState.SCANNING);
    }
  };

  const friendlyFirstName = getFriendlyFirstName(userProfile?.username);
  const parsedAllergies = parseProfileItemList(userProfile?.allergies);
  const parsedMeds = parseProfileItemList(userProfile?.medications);
  const hasProfileChecks =
    parsedAllergies.isNone ||
    parsedAllergies.items.length > 0 ||
    parsedMeds.isNone ||
    parsedMeds.items.length > 0;

  const screeningParts = (() => {
    const parts: string[] = [];
    if (parsedAllergies.items.length > 0) {
      parts.push(`${parsedAllergies.items.length} ${parsedAllergies.items.length === 1 ? 'allergy' : 'allergies'}`);
    } else if (parsedAllergies.isNone) {
      parts.push('no allergies');
    }
    if (parsedMeds.items.length > 0) {
      parts.push(`${parsedMeds.items.length} ${parsedMeds.items.length === 1 ? 'medication' : 'medications'}`);
    } else if (parsedMeds.isNone) {
      parts.push('no medications');
    }
    return parts;
  })();

  const screeningLabel = screeningParts.length > 0 ? `Screening ${screeningParts.join(' · ')}` : null;

  const isFamilyMemberActive = Boolean(userProfile?.activeFamilyMemberId);
  const activeScreenedForLabel = formatScreenedForLabel(userProfile);
  const activeFamilyStyle =
    userProfile?.activeFamilyAvatarColor && FAMILY_AVATAR_STYLES[userProfile.activeFamilyAvatarColor]
      ? FAMILY_AVATAR_STYLES[userProfile.activeFamilyAvatarColor]
      : FAMILY_AVATAR_STYLES.sky;

  const renderContent = () => {
    if (showSystemInfo) return <SystemInfo onBack={() => setShowSystemInfo(false)} />;

    switch (appState) {
      case AppState.LANDING:
        return (
          <div className="flex flex-col items-center justify-center pt-10 px-6 pb-24 animate-fade-in">
            
            {/* PERSONALIZED WELCOME GREETING / ACTIVE FAMILY SCREENING BANNER */}
            <div className="w-full max-w-md mb-6 text-center space-y-2">
              {isFamilyMemberActive && activeScreenedForLabel ? (
                <div
                  role="status"
                  data-testid="scanner-active-family-banner"
                  className={`rounded-2xl bg-slate-900/95 border border-white/20 ring-1 ${activeFamilyStyle.ring} px-4 py-3 text-left flex flex-wrap items-center justify-between gap-2.5 shadow-lg`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${activeFamilyStyle.dot}`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-100 leading-snug">
                        Screening for {activeScreenedForLabel}
                        {screeningParts.length > 0 ? ` · ${screeningParts.join(' · ')}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveFamilyMemberId(null)}
                    className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-2.5 py-1 rounded-full whitespace-nowrap transition-colors shrink-0"
                  >
                    Switch back to Me
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-sm font-bold text-emerald-300">
                    {friendlyFirstName
                      ? `Welcome back, ${friendlyFirstName}`
                      : 'Welcome to Health-In-Check — add your name in Profile to personalize'}
                  </p>
                  {hasProfileChecks && screeningLabel && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{screeningLabel}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* URGENT SAFETY BULLETIN */}
            {topRecall && (
              <div className="w-full max-w-md mb-10 bg-gradient-to-r from-red-600/20 to-transparent border-l-[6px] border-red-500 glass-bright rounded-r-3xl p-6 flex items-center gap-5 shadow-[0_20px_40px_rgba(239,68,68,0.2)]">
                <div className="bg-gradient-to-br from-red-500 to-rose-600 p-3 rounded-full shadow-lg shadow-red-500/40 animate-pulse">
                  <Siren className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1 overflow-hidden">
                  <div className="text-[10px] text-red-400 font-black uppercase tracking-[0.3em] mb-1">FDA Recall Alert</div>
                  <div className="text-base font-black text-white truncate italic">{topRecall.brand_names || topRecall.product_type}</div>
                  <div className="text-[10px] text-slate-400 font-bold line-clamp-2">{topRecall.hazard}</div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-700" />
              </div>
            )}

            <div className="relative mb-10 animate-float">
              {/* Restored Turquoise Glow */}
              <div className="absolute inset-0 bg-emerald-500/25 blur-3xl rounded-full scale-125"></div>
              <div className="relative bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 p-10 rounded-[3rem] shadow-[0_30px_60px_rgba(20,184,166,0.3)] rotate-6 border border-white/20">
                 <FlaskConical className="w-20 h-20 text-slate-950 -rotate-6" />
                 <div className="absolute -bottom-4 -right-4 bg-white p-3 rounded-2xl shadow-xl">
                    <ShieldCheck className="w-6 h-6 text-emerald-600" />
                 </div>
              </div>
            </div>

            <div className="text-center mb-10">
              <h1 className="text-4xl font-black text-white mb-3 tracking-tighter uppercase italic leading-none">
                AI <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-500 drop-shadow-[0_0_20px_rgba(20,184,166,0.4)]">WATCHDOG</span>
              </h1>
              <p className="text-slate-400 max-w-xs mx-auto leading-relaxed text-xs font-semibold">
                Scan any food label for hidden additives, allergens, and live FDA recalls.
              </p>
            </div>

            <div className="flex flex-col w-full max-w-xs gap-5 mb-16">
              <button
                onClick={handleInitiateScanClick}
                className="group relative w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 text-slate-950 font-black py-6 rounded-[1.5rem] shadow-[0_25px_50px_rgba(20,184,166,0.4)] transition-all hover:scale-[1.05] active:scale-[0.95] overflow-hidden border border-white/20"
              >
                <div className="absolute inset-0 bg-white/30 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 skew-x-12"></div>
                <span className="relative flex items-center justify-center gap-3 text-lg italic">
                  <Sparkles className="w-6 h-6" /> INITIATE SCAN
                </span>
              </button>
              <button onClick={() => setShowSystemInfo(true)} className="w-full text-[11px] font-black tracking-[0.5em] text-slate-400 hover:text-emerald-400 transition-colors uppercase italic">
                Engine Blueprints
              </button>
            </div>
            
            {history.length > 0 && (
              <section
                aria-label="Pantry Health Snapshot"
                className="w-full max-w-md mb-8 rounded-[2rem] glass border border-white/10 p-5 shadow-xl space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-black text-emerald-300 uppercase tracking-[0.2em]">
                      Pantry Health Snapshot
                    </h2>
                    <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                      {pantryInsights.totalScans}{' '}
                      {pantryInsights.totalScans === 1 ? 'product scanned' : 'products scanned'}
                    </p>
                  </div>
                  {pantryInsights.activeStreakDays >= 1 && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-black tracking-wide">
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {pantryInsights.activeStreakDays}-day streak
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                        Pantry Score
                      </div>
                      <div className="text-2xl font-black text-white leading-tight mt-1">
                        {pantryInsights.averageScore ?? '—'}
                        <span className="text-[11px] text-slate-500 font-bold ml-1">/100</span>
                      </div>
                    </div>
                    {pantryInsights.grade && (
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center text-lg font-black ${getGradeBadgeStyle(
                          pantryInsights.grade
                        )}`}
                        aria-label={`Grade ${pantryInsights.grade}`}
                      >
                        {pantryInsights.grade}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex flex-col justify-between">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Clean Picks</span>
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-emerald-300 leading-tight">
                        {pantryInsights.cleanPicksCount}
                      </span>
                      <span className="text-[11px] text-slate-400 font-semibold">
                        items 80+
                      </span>
                    </div>
                  </div>
                </div>

                {pantryInsights.topRecurringHazards.length > 0 && (
                  <div className="pt-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      <span>Top Recurring Watchouts</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {pantryInsights.topRecurringHazards.map((hazard) => (
                        <span
                          key={hazard.name}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-200 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-full"
                        >
                          <span>{hazard.name}</span>
                          <span className="text-amber-400 font-black">×{hazard.count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {history.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenCompare) {
                        onOpenCompare(history);
                      } else {
                        setCompareInitialId(history[0]?.id);
                        setShowCompareModal(true);
                      }
                    }}
                    className="w-full mt-1 py-3 px-4 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 font-black text-xs uppercase tracking-[0.18em] flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                  >
                    <Scale className="w-4 h-4 text-emerald-400" />
                    <span>Compare 2 Products</span>
                  </button>
                )}
              </section>
            )}

            <div className="w-full max-w-md">
              <div className="flex items-center justify-between mb-6 px-3">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>
                  <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.3em]">Your Scan History</h3>
                </div>
                {!loadingHistory && (
                  <div className="flex items-center gap-2 text-[10px] text-emerald-500 font-black uppercase tracking-widest bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                    <Cloud className="w-3 h-3" /> SYNCED
                  </div>
                )}
              </div>
              
              {loadingHistory ? (
                <div className="space-y-4">
                  {[1,2].map(i => <div key={i} className="h-24 bg-white/5 border border-white/10 rounded-3xl w-full animate-pulse"></div>)}
                </div>
              ) : history.length === 0 ? (
                <div className="p-10 rounded-[2.5rem] border border-white/5 bg-white/[0.02] text-center text-slate-400 text-xs font-semibold leading-relaxed">
                  No scans yet — scan your first label to start your Pantry Health Score
                </div>
              ) : (
                <div className="space-y-4">
                  {history.map((entry) => (
                    <button
                      key={entry.id}
                      onClick={() => {
                        setReport(entry.report);
                        setReportScreenedForLabel(undefined);
                        setAppState(AppState.REPORT);
                      }}
                      className="w-full p-6 rounded-[2rem] glass hover:glass-bright transition-all flex items-center justify-between group border-white/10 shadow-xl"
                    >
                      <div className="text-left">
                        <div className="font-black text-white text-lg group-hover:text-emerald-400 transition-colors italic leading-none mb-2">{entry.report.product_name || "Unknown"}</div>
                        <div className="text-[10px] text-slate-500 uppercase font-black tracking-[0.2em]">{new Date(entry.date).toDateString()}</div>
                      </div>
                      <div className={`w-14 h-14 flex flex-col items-center justify-center rounded-2xl border font-black shadow-2xl transition-all group-hover:scale-110 ${entry.report.overall_score > 70 ? 'border-emerald-500/50 text-emerald-400 bg-emerald-500/10' : 'border-yellow-500/50 text-yellow-400 bg-yellow-500/10'}`}>
                        <span className="text-xl italic leading-none">{entry.report.overall_score}</span>
                        <span className="text-[7px] uppercase tracking-tighter opacity-60">PTS</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case AppState.SCANNING:
        return (
          <div className="pt-8 px-6 pb-24 animate-fade-in">
            <div className="mb-10 flex flex-wrap items-center justify-between gap-2">
              <button onClick={() => setAppState(AppState.LANDING)} className="text-slate-400 text-xs font-bold tracking-wide hover:text-white transition-colors">← Back</button>
              {isFamilyMemberActive && activeScreenedForLabel && (
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/95 border border-white/20 ring-1 ${activeFamilyStyle.ring} text-[11px] font-bold text-slate-100`}>
                  <span aria-hidden="true" className={`w-2 h-2 rounded-full ${activeFamilyStyle.dot}`} />
                  <span>Screening for {activeScreenedForLabel}</span>
                </span>
              )}
            </div>
            <Scanner onScanStart={handleScanStart} onScanComplete={handleScanComplete} onScanError={(msg) => setError(msg)} />
            {error && <div className="mt-10 p-6 glass border-red-500/40 text-red-300 rounded-[2rem] text-xs font-black text-center uppercase tracking-widest leading-loose animate-pulse">{error}</div>}
          </div>
        );

      case AppState.PROCESSING:
        return (
          <div className="flex flex-col items-center justify-center min-h-[75vh] px-10 text-center relative overflow-hidden">
            <div className="absolute inset-0 bg-mesh-system opacity-50"></div>
            <div className="relative mb-12">
              <div className="absolute inset-0 bg-emerald-500/25 blur-2xl rounded-full"></div>
              <div className="w-24 h-24 border-[6px] border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin relative z-10 shadow-[0_0_40px_rgba(16,185,129,0.4)]"></div>
            </div>
            <h2 className="text-3xl font-black text-white uppercase tracking-tighter italic">Analyzing Label</h2>
            <p className="text-emerald-300 text-xs mt-4 font-bold tracking-wide max-w-[300px] leading-relaxed">
              {processingStep}
            </p>
            <p className="text-slate-500 text-[11px] mt-2 font-semibold max-w-[280px] leading-relaxed">
              Usually takes 5–10 seconds for a full toxicology &amp; FDA recall audit.
            </p>
          </div>
        );

      case AppState.REPORT:
        return report ? (
          <div className="pt-10 px-6">
            <Report
              report={report}
              screenedForLabel={reportScreenedForLabel ?? activeScreenedForLabel}
              onReset={() => setAppState(AppState.LANDING)}
              onHome={() => setAppState(AppState.LANDING)}
              onCompareClick={
                compareHistory.length >= 2
                  ? () => {
                      const matched = compareHistory.find(
                        (e) =>
                          (e.report.timestamp && report.timestamp && e.report.timestamp === report.timestamp) ||
                          e.report.product_name === report.product_name
                      );
                      setCompareInitialId(matched?.id ?? compareHistory[0]?.id);
                      setShowCompareModal(true);
                    }
                  : undefined
              }
            />
          </div>
        ) : null;
      
      default: return null;
    }
  };

  return (
    <>
      {renderContent()}
      <ProductCompareModal
        isOpen={showCompareModal}
        history={compareHistory}
        initialLeftId={compareInitialId}
        onClose={() => setShowCompareModal(false)}
      />
    </>
  );
};

export default ScannerTab;
