import React, { useState } from 'react';
import { z } from 'zod';
import DOMPurify from 'dompurify';
import { registerUser, loginUser } from '../services/authService';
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
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);

  const showDemoLogin = isLocalSandboxAllowed();

  const authSchema = z.object({
    email: z.string().email('Invalid email format'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    username: z.string().min(2, 'Username must be at least 2 characters').optional()
  });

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
            className="mb-6 inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-emerald-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Continue as Guest
          </button>
        )}

        <div className="text-center mb-12">
          <div className="relative inline-block mb-6 animate-float">
            <div className="absolute inset-0 bg-emerald-500/30 blur-2xl rounded-full"></div>
            <div className="bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 w-24 h-24 rounded-[2rem] flex items-center justify-center mx-auto border border-white/30 shadow-[0_0_50px_rgba(20,184,166,0.5)] rotate-6">
              <FlaskConical className="w-12 h-12 text-slate-950 -rotate-6" />
            </div>
          </div>

          <h1 className="text-4xl font-black text-white tracking-tighter mb-3 italic uppercase leading-none whitespace-nowrap">
            Health-In-Check
          </h1>
          <div className="inline-block px-3 py-1 border border-emerald-500/40 rounded-full bg-emerald-500/10 mb-3">
            <span className="text-emerald-400 font-black uppercase tracking-[0.4em] text-[10px]">Cloud Sync</span>
          </div>
          <p className="text-slate-400 text-xs">Save your profile, scans, and food logs across devices.</p>
        </div>

        <div className="glass-bright border-white/20 rounded-[2.5rem] p-8 sm:p-10 shadow-[0_40px_100px_rgba(0,0,0,0.8)] relative overflow-hidden">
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
                  className="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors"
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
              <div className="flex gap-6 mb-10 border-b border-white/5 pb-4">
                <button
                  type="button"
                  onClick={() => { setIsLogin(false); setError(null); }}
                  className={`flex-1 pb-4 text-xs font-black uppercase tracking-[0.3em] transition-all relative italic ${!isLogin ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Register
                  {!isLogin && <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full animate-fade-in shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsLogin(true); setError(null); }}
                  className={`flex-1 pb-4 text-xs font-black uppercase tracking-[0.3em] transition-all relative italic ${isLogin ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Login
                  {isLogin && <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full animate-fade-in shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {!isLogin && (
                  <div className="space-y-2">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] px-2">Your Name</label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      disabled={loading}
                      className="w-full bg-slate-950/80 border border-white/10 rounded-[1.25rem] p-4 text-white focus:border-emerald-500/50 outline-none disabled:opacity-50 shadow-inner font-bold placeholder:text-slate-600 tracking-tight"
                      placeholder="CHAD WILLINGHAM"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] px-2">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading}
                    className="w-full bg-slate-950/80 border border-white/10 rounded-[1.25rem] p-4 text-white focus:border-emerald-500/50 outline-none disabled:opacity-50 shadow-inner font-bold placeholder:text-slate-600 tracking-tight"
                    placeholder="WATCHDOG@PROTOCOL.IO"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] px-2">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    className="w-full bg-slate-950/80 border border-white/10 rounded-[1.25rem] p-4 text-white focus:border-emerald-500/50 outline-none disabled:opacity-50 shadow-inner font-bold placeholder:text-slate-600 tracking-tight"
                    placeholder="••••••••"
                  />
                </div>

                {error && (
                  <div className="text-red-400 text-xs font-bold bg-red-950/40 p-4 rounded-2xl border border-red-500/30 text-center leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 hover:scale-[1.02] text-slate-950 font-black py-5 rounded-[1.5rem] transition-all shadow-[0_30px_60px_rgba(20,184,166,0.4)] mt-4 flex items-center justify-center gap-4 disabled:opacity-50 active:scale-[0.98] border border-white/20"
                >
                  {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : (
                    <>
                      <span className="uppercase tracking-[0.25em] text-sm italic">{isLogin ? 'Initiate Session' : 'Create Identity'}</span>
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
