import { UserProfile, UserTier } from '../types';
import { getPrimaryUserProfile, saveUserProfile } from './storageService';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function isWebStripeEnabled(): boolean {
  const metaEnv = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
  const procEnv = (typeof process !== 'undefined' && process.env) || {};
  return String(metaEnv.VITE_ENABLE_WEB_STRIPE || procEnv.VITE_ENABLE_WEB_STRIPE || '').toLowerCase() === 'true';
}

function getClientPaymentLink(tier: UserTier): string | undefined {
  const metaEnv = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
  const procEnv = (typeof process !== 'undefined' && process.env) || {};
  if (tier === UserTier.PASS) {
    return metaEnv.VITE_STRIPE_PASS_URL || procEnv.VITE_STRIPE_PASS_URL;
  }
  if (tier === UserTier.STANDARD) {
    return metaEnv.VITE_STRIPE_STANDARD_URL || procEnv.VITE_STRIPE_STANDARD_URL;
  }
  if (tier === UserTier.ULTRA) {
    return metaEnv.VITE_STRIPE_ULTRA_URL || procEnv.VITE_STRIPE_ULTRA_URL;
  }
  return undefined;
}

async function getOptionalAuthHeader(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured) return {};
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      return { Authorization: `Bearer ${session.access_token}` };
    }
  } catch (_) {}
  return {};
}

export function isLocalSandboxAllowed(hostname?: string): boolean {
  const rawHost =
    hostname !== undefined
      ? hostname
      : typeof window !== 'undefined'
        ? window.location.hostname
        : '';
  const host = rawHost.trim().toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return true;
  }
  if (host.endsWith('.local')) return true;
  if (/\.trycloudflare\.com$/.test(host) || /\.loca\.lt$/.test(host) || /\.ngrok-free\.app$/.test(host)) {
    return true;
  }
  return false;
}

export async function initiateTierCheckout(
  tier: UserTier,
  profile: UserProfile,
  opts?: { hostname?: string; fetchFn?: typeof fetch }
): Promise<{ status: 'redirect' | 'unconfigured'; url?: string; canUseLocalSandbox: boolean }> {
  const fetchImpl = opts?.fetchFn || (typeof fetch !== 'undefined' ? fetch : undefined);
  const hostname = opts?.hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  if (fetchImpl) {
    try {
      const authHeaders = await getOptionalAuthHeader();
      const res = await fetchImpl('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          tier,
          email: profile.email || undefined,
          origin
        })
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.url) {
          return {
            status: 'redirect',
            url: data.url,
            canUseLocalSandbox: isLocalSandboxAllowed(hostname)
          };
        }
      }
    } catch (_) {}
  }

  const directLink = getClientPaymentLink(tier);
  if (directLink) {
    const sep = directLink.includes('?') ? '&' : '?';
    const url = profile.email
      ? `${directLink}${sep}prefilled_email=${encodeURIComponent(profile.email)}`
      : directLink;
    return {
      status: 'redirect',
      url,
      canUseLocalSandbox: isLocalSandboxAllowed(hostname)
    };
  }

  return {
    status: 'unconfigured',
    canUseLocalSandbox: isLocalSandboxAllowed(hostname)
  };
}

export async function activateVerifiedTier(
  tier: UserTier,
  sessionId?: string,
  nowMs: number = Date.now()
): Promise<UserProfile> {
  const current = await getPrimaryUserProfile();
  const updated: UserProfile = {
    ...current,
    tier,
    stripeSessionId: sessionId || current.stripeSessionId
  };

  if (tier === UserTier.PASS) {
    updated.tierExpiresAt = nowMs + THIRTY_DAYS_MS;
  } else {
    delete updated.tierExpiresAt;
  }

  await saveUserProfile(updated);
  return updated;
}

export async function verifyCheckoutReturnFromUrl(
  search: string,
  fetchFn?: typeof fetch,
  opts?: { hostname?: string }
): Promise<{ activated: boolean; tier?: UserTier }> {
  if (!search || !search.includes('checkout=success')) {
    return { activated: false };
  }
  const params = new URLSearchParams(search);
  if (params.get('checkout') !== 'success') {
    return { activated: false };
  }
  const rawTier = String(params.get('tier') || '').toUpperCase() as UserTier;
  const sessionId = params.get('session_id') || undefined;
  if (![UserTier.PASS, UserTier.STANDARD, UserTier.ULTRA].includes(rawTier)) {
    return { activated: false };
  }

  const fetchImpl = fetchFn || (typeof fetch !== 'undefined' ? fetch : undefined);
  if (sessionId && fetchImpl) {
    try {
      const authHeaders = await getOptionalAuthHeader();
      const res = await fetchImpl(`/api/checkout?session_id=${encodeURIComponent(sessionId)}`, {
        headers: authHeaders
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data.verified) {
          const verifiedTier = (String(data.tier || rawTier).toUpperCase() as UserTier) || rawTier;
          await activateVerifiedTier(verifiedTier, sessionId);
          return { activated: true, tier: verifiedTier };
        }
      }
    } catch (_) {}
  }

  if (isLocalSandboxAllowed(opts?.hostname)) {
    await activateVerifiedTier(rawTier, sessionId);
    return { activated: true, tier: rawTier };
  }

  return { activated: false };
}
