import React, { useState } from 'react';
import { z } from 'zod';
import DOMPurify from 'dompurify';
import { registerUser, loginUser, signInWithGoogle } from '../services/authService';
import { isLocalSandboxAllowed } from '../services/paymentService';
import { FlaskConical, ArrowRight, CheckCircle2, Loader2, Sparkles, ShieldCheck, MailCheck, ArrowLeft } from 'lucide-react';
import { PLANS } from '../constants';
import { UserTier } from '../types';

interface AuthViewProps {
  onAuthSuccess: () => void;
  onBackToGuest?: () => void;
}

const AuthView: React.FC<AuthViewProps> = ({ onAuthSuccess, onBackToGuest }) => {
  const [isLogin, setIsLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);

  const showDemoLogin = isLocalSandboxAllowed();

  const authSchema = z.object({
    email: z.string().email('Invalid email format'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    username: z.string().min(2, 'Username must be at least 2 characters').optional()
  });

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Google sign-in is unavailable right now. Please use email and password below.');
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const sanitizedEmail = DOMPurify.sanitize(email);
    const sanitizedUsername = DOMPurify.sanitize(username);

    try {
      if (isLogin) {
        authSchema.parse({ email: sanitizedEmail, password });
      } else {
        authSchema.parse({ email: sanitizedEmail, password, username: sanitizedUsername });
        if (!sanitizedUsername) {
          setError('Identity name required');
          return;
        }
      }
    } catch (validationError: any) {
      setError(validationError.errors[0]?.message || 'Validation failed');
      return;
    }

    setLoading(true);
    try {
      if (isLogin) {
        await loginUser(sanitizedEmail, password);
        onAuthSuccess();
      } else {
        const res = await registerUser(sanitizedEmail, sanitizedUsername, password);
        if (res?.requiresEmailConfirmation) {
          setPendingConfirmationEmail(sanitizedEmail);
        } else {
          onAuthSuccess();
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginUser('admin@health.ai', 'demo');
      onAuthSuccess();
    } catch (e) {
      setError('Demo node offline.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950 relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
        <div className="mesh-blob blob-1"></div>
        <div className="mesh-blob blob-2"></div>
      </div>

      <div className="w-full max-w-md relative z-10 animate-fade-in">
        {onBackToGuest && (
          <button
            type="button"
            onClick={onBackToGuest}
            className="mb-6 inline-flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-emerald-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Continue as Guest
          </button>
        )}

        <div className="text-center mb-10">
          <div className="relative inline-block mb-5 animate-float">
            <div className="absolute inset-0 bg-emerald-500/30 blur-2xl rounded-full"></div>
            <div className="bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 w-20 h-20 rounded-[1.75rem] flex items-center justify-center mx-auto border border-white/30 shadow-[0_0_50px_rgba(20,184,166,0.5)] rotate-6">
              <FlaskConical className="w-10 h-10 text-slate-950 -rotate-6" />
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tighter mb-2 italic uppercase leading-none whitespace-nowrap">
            Health-In-Check
          </h1>
          <div className="inline-block px-3 py-1 border border-emerald-500/40 rounded-full bg-emerald-500/10 mb-2">
            <span className="text-emerald-300 font-black uppercase tracking-[0.3em] text-[10px]">Account &amp; Beta Access</span>
          </div>
          <p className="text-slate-300 text-xs">Sign in to scan labels, log meals, and sync your profile.</p>
        </div>

        <div className="glass-bright border-white/20 rounded-[2.25rem] p-7 sm:p-9 shadow-[0_40px_100px_rgba(0,0,0,0.8)] relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-500"></div>

          {pendingConfirmationEmail ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                <MailCheck className="w-8 h-8 text-emerald-400" />
              </div>
              <h2 className="text-2xl font-black text-white">Check your email</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                We sent a confirmation link to <span className="text-emerald-300 font-bold">{pendingConfirmationEmail}</span>. Confirm your email address, then sign in to sync your cloud vault.
              </p>
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirmationEmail(null);
                    setIsLogin(true);
                  }}
                  className="w-full py-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm transition-colors"
                >
                  Switch to Login
                </button>
                {onBackToGuest && (
                  <button
                    type="button"
                    onClick={onBackToGuest}
                    className="w-full py-3 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 font-semibold text-xs transition-colors"
                  >
                    Continue as Guest
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading || googleLoading}
                className="w-full py-3.5 px-4 bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm rounded-2xl shadow-lg flex items-center justify-center gap-3 transition-all active:scale-[0.99] disabled:opacity-60 mb-6"
              >
                {googleLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z" />
                    <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1z" />
                    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z" />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 mb-6">
                <div className="h-px flex-1 bg-white/10"></div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Or continue with email
                </span>
                <div className="h-px flex-1 bg-white/10"></div>
              </div>

              <div className="flex gap-6 mb-7 border-b border-white/5 pb-3">
                <button
                  type="button"
                  onClick={() => { setIsLogin(false); setError(null); }}
                  className={`flex-1 pb-3 text-xs font-black uppercase tracking-[0.25em] transition-all relative italic ${!isLogin ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Register
                  {!isLogin && <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full animate-fade-in shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsLogin(true); setError(null); }}
                  className={`flex-1 pb-3 text-xs font-black uppercase tracking-[0.25em] transition-all relative italic ${isLogin ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Login
                  {isLogin && <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full animate-fade-in shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {!isLogin && (
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-black text-slate-300 uppercase tracking-[0.25em] px-1">Your Name</label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      disabled={loading}
                      className="w-full bg-slate-950/80 border border-white/15 rounded-[1.15rem] p-3.5 text-white focus:border-emerald-400 outline-none disabled:opacity-50 font-semibold placeholder:text-slate-500"
                      placeholder="Your name"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-black text-slate-300 uppercase tracking-[0.25em] px-1">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading}
                    className="w-full bg-slate-950/80 border border-white/15 rounded-[1.15rem] p-3.5 text-white focus:border-emerald-400 outline-none disabled:opacity-50 font-semibold placeholder:text-slate-500"
                    placeholder="Enter your email address"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-black text-slate-300 uppercase tracking-[0.25em] px-1">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    className="w-full bg-slate-950/80 border border-white/15 rounded-[1.15rem] p-3.5 text-white focus:border-emerald-400 outline-none disabled:opacity-50 font-semibold placeholder:text-slate-500"
                    placeholder="••••••••"
                  />
                </div>

                {error && (
                  <div className="text-red-300 text-xs font-bold bg-red-950/40 p-3.5 rounded-2xl border border-red-500/30 text-center leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 hover:scale-[1.01] text-slate-950 font-black py-4 rounded-[1.25rem] transition-all shadow-lg mt-3 flex items-center justify-center gap-3 disabled:opacity-50 active:scale-[0.98] border border-white/20"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                    <>
                      <span className="uppercase tracking-[0.2em] text-sm italic">{isLogin ? 'Sign In' : 'Create Account'}</span>
                      <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>

              {showDemoLogin && (
                <div className="mt-8 pt-6 border-t border-white/10">
                  <button
                    type="button"
                    onClick={handleDemoLogin}
                    className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white font-black rounded-[1.25rem] transition-all border border-slate-800 hover:border-emerald-500/30 flex items-center justify-center gap-3 group"
                  >
                    <ShieldCheck className="w-5 h-5 group-hover:text-emerald-500 transition-colors" />
                    <span className="uppercase tracking-[0.25em] text-[10px]">Initiate Admin Demo (Local Sandbox)</span>
                  </button>
                </div>
              )}

              {!isLogin && !loading && (
                <div className="mt-10 pt-8 border-t border-white/10">
                  <div className="flex items-center gap-3 mb-5 justify-center">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <p className="text-[10px] font-black uppercase tracking-[0.35em] text-slate-500">Included Free</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {PLANS[UserTier.FREE].features.slice(0, 4).map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-[10px] text-slate-400 font-bold bg-white/[0.04] p-2.5 rounded-xl border border-white/5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> {f}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthView;
