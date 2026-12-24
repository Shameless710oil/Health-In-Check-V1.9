import React, { useState, useEffect, useRef } from 'react';
import { AppTab, AppState, UserProfile } from './types';
import Navigation from './components/Navigation';
import ScannerTab from './views/ScannerTab';
import FitnessTab from './views/FitnessTab';
import MealsTab from './views/MealsTab';
import ProfileTab from './views/ProfileTab';
import NutrientLogTab from './views/NutrientLogTab';
import RecallsTab from './views/RecallsTab';
import AuthView from './views/AuthView';
import SubscriptionView from './views/SubscriptionView';
import LegalModal from './components/LegalModal';
import BetaWelcomeModal from './components/BetaWelcomeModal';
import AccessGateModal from './components/AccessGateModal';
import AdBanner from './components/AdBanner';
import TelemetryConsole from './telemetry/TelemetryConsole';
import { useTelemetry } from './telemetry/TelemetryProvider';
import { logoutUser, invalidateBetaAccessCache, AccessBlockReason } from './services/authService';
import {
  getUserProfile,
  syncGuestDataToCloud,
  invalidateStorageCaches,
  isStrictCloudPrivacyMode,
  scrubSignedOutLocalData
} from './services/storageService';
import { verifyCheckoutReturnFromUrl } from './services/paymentService';
import { isSupabaseConfigured, supabase } from './services/supabaseClient';

const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<AppTab>(AppTab.SCANNER);
  const [appState, setAppState] = useState<AppState>(AppState.PROCESSING);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [showBetaWelcome, setShowBetaWelcome] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [accessGate, setAccessGate] = useState<{
    reason: AccessBlockReason;
    message?: string | null;
    email?: string | null;
  } | null>(null);
  const { setIsConsoleOpen, log } = useTelemetry();

  const tapCount = useRef(0);
  const tapTimer = useRef<number | null>(null);

  const handleHeaderTap = () => {
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') return;
    tapCount.current += 1;
    if (tapTimer.current) window.clearTimeout(tapTimer.current);
    if (tapCount.current >= 3) {
      setIsConsoleOpen(true);
      log('DEBUG', 'Telemetry Console activated via secret gesture');
      tapCount.current = 0;
    } else {
      tapTimer.current = window.setTimeout(() => { tapCount.current = 0; }, 500);
    }
  };

  useEffect(() => {
    let mounted = true;
    const bootGuestOrSession = async () => {
      try {
        if (typeof window !== 'undefined' && window.location.search) {
          const checkoutRes = await verifyCheckoutReturnFromUrl(window.location.search);
          if (checkoutRes.activated || window.location.search.includes('checkout=')) {
            const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }
        const profile = await getUserProfile();
        if (!mounted) return;
        if (profile.email) {
          setSignedInEmail(profile.email);
        } else if (isStrictCloudPrivacyMode()) {
          // Wipe any pre-beta cached local personal data so nothing private shows before sign-in
          scrubSignedOutLocalData();
        }
        setUserProfile(profile);
        setAppState(AppState.LANDING);
        log('INFO', 'App booted in frictionless mode', { email: profile.email || 'guest', tier: profile.tier });

        const hasAccepted = localStorage.getItem('fci_legal_accepted');
        if (!hasAccepted) setShowLegalModal(true);

        const hasSeenBeta = sessionStorage.getItem('fci_beta_welcome');
        if (!hasSeenBeta && hasAccepted) setShowBetaWelcome(true);
      } catch (e) {
        log('ERROR', 'Initial session check failed', e);
        const profile = await getUserProfile();
        if (!mounted) return;
        setUserProfile(profile);
        setAppState(AppState.LANDING);
      }
    };
    bootGuestOrSession();

    if (!isSupabaseConfigured) return () => { mounted = false; };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const sessionUser = session?.user ?? null;

      if (sessionUser?.email && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        // Immediately reflect signed-in state in header without waiting on DB or deadlocking Supabase's auth lock
        setSignedInEmail(sessionUser.email);
        setAccessGate(null);
        invalidateStorageCaches();
        invalidateBetaAccessCache();

        // Defer Supabase DB queries out of onAuthStateChange so navigator.locks never deadlocks
        window.setTimeout(async () => {
          if (!mounted) return;
          if (event === 'SIGNED_IN') {
            await syncGuestDataToCloud();
          }
          const refreshed = await getUserProfile({ forceRefresh: true, authUser: sessionUser });
          if (!mounted) return;
          setUserProfile(refreshed);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        setSignedInEmail(null);
        setAccessGate(null);
        invalidateStorageCaches();
        invalidateBetaAccessCache();
        window.setTimeout(async () => {
          if (!mounted) return;
          const guestProfile = await getUserProfile({ forceRefresh: true, authUser: null });
          if (!mounted) return;
          setUserProfile(guestProfile);
        }, 0);
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleAuthSuccess = async () => {
    invalidateStorageCaches();
    invalidateBetaAccessCache();
    await syncGuestDataToCloud();
    const profile = await getUserProfile({ forceRefresh: true });
    setSignedInEmail(profile.email || null);
    setUserProfile(profile);
    setAccessGate(null);
    setAppState(AppState.LANDING);
    log('INFO', 'Authentication successful');
  };

  const handleLogout = async () => {
    setSignedInEmail(null);
    await logoutUser();
    log('INFO', 'User logged out — returning to Guest Mode');
    const guestProfile = await getUserProfile({ forceRefresh: true, authUser: null });
    setUserProfile(guestProfile);
    setAccessGate(null);
    setAppState(AppState.LANDING);
    setCurrentTab(AppTab.SCANNER);
  };

  const handleAcceptLegal = () => {
    localStorage.setItem('fci_legal_accepted', 'true');
    setShowLegalModal(false);
    log('INFO', 'Legal disclaimer accepted');

    const hasSeenBeta = sessionStorage.getItem('fci_beta_welcome');
    if (!hasSeenBeta) setShowBetaWelcome(true);
  };

  const handleCloseBetaWelcome = () => {
    sessionStorage.setItem('fci_beta_welcome', 'true');
    setShowBetaWelcome(false);
  };

  const handleSubscriptionClose = async () => {
    const refreshed = await getUserProfile();
    setUserProfile(refreshed);
    setAppState(AppState.LANDING);
  };

  const handleAccessBlocked = (reason: AccessBlockReason, message?: string, email?: string | null) => {
    setAccessGate({ reason, message, email: email ?? userProfile?.email ?? null });
  };

  if (appState === AppState.PROCESSING && !userProfile) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-tr from-emerald-500/10 via-transparent to-teal-500/10 opacity-50 animate-pulse"></div>
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-16 h-16 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin"></div>
          <p className="mt-6 text-emerald-500 font-black uppercase tracking-[0.4em] text-[10px] drop-shadow-[0_0_15px_rgba(16,185,129,0.5)]">Initializing Core</p>
        </div>
      </div>
    );
  }

  if (appState === AppState.AUTH) {
    return (
      <>
        <AuthView
          onAuthSuccess={handleAuthSuccess}
          onBackToGuest={() => setAppState(AppState.LANDING)}
        />
        <TelemetryConsole />
      </>
    );
  }

  const renderTab = () => {
    switch (currentTab) {
      case AppTab.SCANNER:
        return (
          <ScannerTab
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onAccessBlocked={handleAccessBlocked}
          />
        );
      case AppTab.LOG:
        return (
          <NutrientLogTab
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onAccessBlocked={handleAccessBlocked}
          />
        );
      case AppTab.FITNESS:
        return (
          <FitnessTab
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onAccessBlocked={handleAccessBlocked}
          />
        );
      case AppTab.MEALS:
        return (
          <MealsTab
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onAccessBlocked={handleAccessBlocked}
          />
        );
      case AppTab.PROFILE:
        return (
          <ProfileTab
            initialProfile={userProfile}
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onLogout={handleLogout}
            onRequestAuth={() => setAppState(AppState.AUTH)}
          />
        );
      case AppTab.RECALLS:
        return <RecallsTab />;
      default:
        return (
          <ScannerTab
            onShowSubscription={() => setAppState(AppState.SUBSCRIPTION)}
            onAccessBlocked={handleAccessBlocked}
          />
        );
    }
  };

  return (
    <div className="min-h-screen font-sans text-slate-200 selection:bg-emerald-500 selection:text-slate-950">
      <LegalModal isOpen={showLegalModal} onAccept={handleAcceptLegal} />
      <BetaWelcomeModal isOpen={showBetaWelcome && !showLegalModal} onClose={handleCloseBetaWelcome} />
      <AccessGateModal
        isOpen={Boolean(accessGate)}
        reason={accessGate?.reason || null}
        message={accessGate?.message}
        userEmail={accessGate?.email}
        onClose={() => setAccessGate(null)}
        onOpenAuth={() => setAppState(AppState.AUTH)}
        onOpenPlans={() => setAppState(AppState.SUBSCRIPTION)}
        onUnlocked={() => setAccessGate(null)}
      />
      <TelemetryConsole />

      {appState === AppState.SUBSCRIPTION && (
        <SubscriptionView onClose={handleSubscriptionClose} />
      )}

      <header className="px-3 py-3 sm:p-4 glass sticky top-0 z-40 border-b border-white/10 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 cursor-pointer select-none group min-w-0" onClick={handleHeaderTap}>
            <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.4)] group-hover:scale-110 transition-all">
              <span className="font-black text-slate-950 text-xl sm:text-2xl italic tracking-tighter">H</span>
            </div>
            <div className="flex flex-col justify-center min-w-0">
              <span className="font-black tracking-tighter text-white leading-none text-base sm:text-xl uppercase italic whitespace-nowrap">
                Health-In-Check
              </span>
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider mt-0.5 whitespace-nowrap">
                @food.chem.intel
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isSupabaseConfigured && (
              <span className="text-[10px] font-bold text-teal-200 border border-teal-400/35 px-2 py-1 rounded-full bg-teal-400/10 whitespace-nowrap">
                LOCAL VAULT
              </span>
            )}
            {isSupabaseConfigured && !signedInEmail && !userProfile?.email && (
              <button
                type="button"
                onClick={() => setAppState(AppState.AUTH)}
                className="text-[10px] font-black uppercase tracking-wider bg-emerald-700 hover:bg-emerald-600 text-white px-2.5 py-1 rounded-full border border-emerald-400/30 transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
            )}
            {userProfile?.tier && userProfile.tier !== 'FREE' && (
              <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-700 text-white px-2.5 py-1 rounded-full border border-white/20 whitespace-nowrap">
                {userProfile.tier}
              </span>
            )}
            <div className="text-[10px] font-bold tracking-wider text-slate-300 bg-white/5 px-2 py-1 rounded-full border border-white/15 whitespace-nowrap">
              V2.0
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto mb-10 pb-20 relative z-10">{renderTab()}</main>

      <div className="fixed bottom-0 left-0 w-full z-40">
        {userProfile && (
          <AdBanner
            userTier={userProfile.tier}
            onUpgrade={() => setAppState(AppState.SUBSCRIPTION)}
          />
        )}
        <Navigation currentTab={currentTab} onTabChange={setCurrentTab} />
      </div>
    </div>
  );
};

export default App;
