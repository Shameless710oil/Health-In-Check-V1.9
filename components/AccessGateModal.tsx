import React, { useState } from 'react';
import { Lock, KeyRound, LogIn, Sparkles, X, Loader2, CheckCircle2, AlertCircle, ShieldAlert } from 'lucide-react';
import { AccessBlockReason, redeemBetaCode } from '../services/authService';

interface AccessGateModalProps {
  isOpen: boolean;
  reason: AccessBlockReason | null;
  message?: string | null;
  userEmail?: string | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenPlans: () => void;
  onUnlocked: () => void;
}

const AccessGateModal: React.FC<AccessGateModalProps> = ({
  isOpen,
  reason,
  message,
  userEmail,
  onClose,
  onOpenAuth,
  onOpenPlans,
  onUnlocked
}) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  if (!isOpen || !reason) return null;

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await redeemBetaCode(code.trim());
      setUnlocked(true);
      setCode('');
      setTimeout(() => {
        setUnlocked(false);
        onUnlocked();
      }, 900);
    } catch (err: any) {
      setError(err?.message || 'Invalid beta access code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-800/40">
          <div className="flex items-center gap-2.5">
            {reason === 'AUTH_REQUIRED' && <LogIn className="w-5 h-5 text-emerald-400" />}
            {reason === 'BETA_ACCESS_REQUIRED' && <KeyRound className="w-5 h-5 text-amber-400" />}
            {reason === 'ACCESS_PAUSED' && <ShieldAlert className="w-5 h-5 text-red-400" />}
            {reason === 'DAILY_LIMIT_REACHED' && <Lock className="w-5 h-5 text-teal-400" />}
            <h3 className="font-bold text-white text-base">
              {reason === 'AUTH_REQUIRED' && 'Sign In to Continue'}
              {reason === 'BETA_ACCESS_REQUIRED' && 'Closed Beta Access'}
              {reason === 'ACCESS_PAUSED' && 'Trial Access Paused'}
              {reason === 'DAILY_LIMIT_REACHED' && 'Daily Limit Reached'}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close access dialog"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {reason === 'AUTH_REQUIRED' && (
            <>
              <p className="text-sm text-slate-300 leading-relaxed">
                {message ||
                  'Sign in with Google or email to scan food labels, snap meal photos, and save your allergies, medications, and history securely.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Sign In / Create Free Account
              </button>
            </>
          )}

          {reason === 'BETA_ACCESS_REQUIRED' && (
            <>
              {unlocked ? (
                <div className="py-6 text-center space-y-3">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                  <h4 className="text-lg font-bold text-white">Beta Access Unlocked!</h4>
                  <p className="text-xs text-slate-300">You&apos;re all set to scan labels and log meals.</p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Health-In-Check is currently in invite-only Closed Beta. Enter your beta access code below, or sign in with the email address approved by the host.
                  </p>
                  {userEmail && (
                    <div className="text-xs text-slate-300 bg-slate-800/80 border border-slate-700 rounded-xl px-3.5 py-2.5">
                      Signed in as: <span className="font-bold text-white">{userEmail}</span>
                    </div>
                  )}
                  <form onSubmit={handleRedeem} className="space-y-3">
                    <div>
                      <label htmlFor="beta-access-code" className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                        Beta Access Code
                      </label>
                      <input
                        id="beta-access-code"
                        type="text"
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value);
                          setError(null);
                        }}
                        placeholder="Enter invite code..."
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white text-sm font-mono uppercase tracking-wider focus:border-emerald-400 outline-none placeholder:text-slate-500"
                      />
                    </div>
                    {error && (
                      <div className="flex items-start gap-2 text-xs text-red-200 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                        <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={submitting || !code.trim()}
                      className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition-colors"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      Unlock Beta Access
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="w-full py-2.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
                  >
                    Switch Account
                  </button>
                </>
              )}
            </>
          )}

          {reason === 'ACCESS_PAUSED' && (
            <>
              <p className="text-sm text-slate-300 leading-relaxed">
                {message || 'Your free beta/trial period has ended. Upgrade your plan to continue scanning labels and analyzing meals.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPlans();
                }}
                className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                View Upgrade Options
              </button>
            </>
          )}

          {reason === 'DAILY_LIMIT_REACHED' && (
            <>
              <p className="text-sm text-slate-300 leading-relaxed">
                {message || 'You reached today’s free AI limit. Your quota resets tomorrow, or you can view plan options.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPlans();
                }}
                className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                View Plans
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AccessGateModal;
