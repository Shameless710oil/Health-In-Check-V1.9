import { getSupabaseAdmin } from './_supabaseAdmin.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const TIER_CONFIG: Record<
  string,
  {
    name: string;
    unitAmountCents: number;
    mode: 'payment' | 'subscription';
    priceEnvKey: string;
    linkEnvKey: string;
  }
> = {
  PASS: {
    name: 'Health-In-Check 30-Day Pantry Cleanout Pass (@food.chem.intel)',
    unitAmountCents: 999,
    mode: 'payment',
    priceEnvKey: 'STRIPE_PRICE_PASS',
    linkEnvKey: 'VITE_STRIPE_PASS_URL'
  },
  STANDARD: {
    name: 'Health-In-Check Standard Watchdog Monthly (@food.chem.intel)',
    unitAmountCents: 499,
    mode: 'subscription',
    priceEnvKey: 'STRIPE_PRICE_STANDARD',
    linkEnvKey: 'VITE_STRIPE_STANDARD_URL'
  },
  ULTRA: {
    name: 'Health-In-Check Ultra Health Monthly (@food.chem.intel)',
    unitAmountCents: 1999,
    mode: 'subscription',
    priceEnvKey: 'STRIPE_PRICE_ULTRA',
    linkEnvKey: 'VITE_STRIPE_ULTRA_URL'
  }
};

function extractBearerToken(req: any): string | null {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function resolveSafeOrigin(rawOrigin: unknown, headerOrigin: unknown): string {
  const candidate = String(headerOrigin || rawOrigin || 'http://localhost:3000').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return parsed.origin;
    }
  } catch (_) {}
  return 'http://localhost:3000';
}

export default async function handler(req: any, res: any) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const supabaseAdmin = getSupabaseAdmin();

  if (req.method === 'GET') {
    const sessionId = req.query?.session_id;
    if (!sessionId) {
      return res.status(400).json({ error: 'Missing session_id parameter' });
    }
    if (!stripeSecret) {
      return res.status(503).json({ verified: false, configured: false, error: 'Stripe secret key not configured' });
    }

    const token = extractBearerToken(req);
    let verifiedUserId: string | null = null;
    if (supabaseAdmin) {
      if (!token) {
        return res.status(401).json({ verified: false, error: 'Authentication required to verify checkout session' });
      }
      const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
      if (userErr || !userData?.user?.id) {
        return res.status(401).json({ verified: false, error: 'Invalid user session for checkout verification' });
      }
      verifiedUserId = userData.user.id;
    }

    try {
      const verifyRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(String(sessionId))}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${stripeSecret}`
        }
      });
      if (!verifyRes.ok) {
        return res.status(400).json({ verified: false, error: 'Unable to verify checkout session' });
      }
      const session = await verifyRes.json();
      const verified =
        session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
      const resolvedTier = String(session.metadata?.tier || '').toUpperCase();
      let syncedToCloud = false;

      if (verified && TIER_CONFIG[resolvedTier] && supabaseAdmin && verifiedUserId) {
        if (!session.client_reference_id || session.client_reference_id !== verifiedUserId) {
          return res.status(403).json({
            verified: false,
            error: 'Checkout session does not belong to the signed-in account'
          });
        }

        let alreadyRedeemed = false;
        try {
          const { data: existingProfile } = await supabaseAdmin
            .from('profiles')
            .select('stripe_session_id')
            .eq('id', verifiedUserId)
            .maybeSingle();
          if (existingProfile?.stripe_session_id === String(sessionId)) {
            alreadyRedeemed = true;
            syncedToCloud = true;
          }
        } catch (_) {}

        if (!alreadyRedeemed) {
          const tierExpiresAt =
            resolvedTier === 'PASS' ? new Date(Date.now() + THIRTY_DAYS_MS).toISOString() : null;

          const { error: updateErr } = await supabaseAdmin
            .from('profiles')
            .update({
              tier: resolvedTier,
              tier_expires_at: tierExpiresAt,
              stripe_session_id: String(sessionId)
            })
            .eq('id', verifiedUserId);

          if (!updateErr) {
            syncedToCloud = true;
          } else {
            console.error('[api/checkout] Failed to persist verified tier to Supabase:', updateErr);
          }
        }
      }

      return res.status(200).json({
        verified,
        tier: resolvedTier || null,
        syncedToCloud
      });
    } catch (err: any) {
      console.error('[api/checkout] Verification error:', err);
      return res.status(500).json({ verified: false, error: 'Verification failed' });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { tier, email, origin } = req.body || {};
  const normalizedTier = String(tier || '').toUpperCase();
  const tierSpec = TIER_CONFIG[normalizedTier];
  if (!tierSpec) {
    return res.status(400).json({ error: 'Invalid subscription tier requested' });
  }

  const baseOrigin = resolveSafeOrigin(origin, req.headers?.origin);

  let verifiedUserId: string | null = null;
  const token = extractBearerToken(req);
  if (stripeSecret && supabaseAdmin) {
    if (!token) {
      return res.status(401).json({ error: 'Please sign in before starting checkout' });
    }
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    verifiedUserId = userData.user.id;
  }

  if (stripeSecret) {
    try {
      const params = new URLSearchParams();
      params.append('mode', tierSpec.mode);
      params.append('success_url', `${baseOrigin}/?checkout=success&tier=${encodeURIComponent(normalizedTier)}&session_id={CHECKOUT_SESSION_ID}`);
      params.append('cancel_url', `${baseOrigin}/?checkout=cancelled`);
      params.append('metadata[tier]', normalizedTier);
      if (verifiedUserId) {
        params.append('client_reference_id', verifiedUserId);
      }
      if (email) {
        params.append('customer_email', String(email));
      }

      const explicitPriceId = process.env[tierSpec.priceEnvKey];
      if (explicitPriceId) {
        params.append('line_items[0][price]', explicitPriceId);
        params.append('line_items[0][quantity]', '1');
      } else {
        params.append('line_items[0][price_data][currency]', 'usd');
        params.append('line_items[0][price_data][product_data][name]', tierSpec.name);
        params.append('line_items[0][price_data][unit_amount]', String(tierSpec.unitAmountCents));
        if (tierSpec.mode === 'subscription') {
          params.append('line_items[0][price_data][recurring][interval]', 'month');
        }
        params.append('line_items[0][quantity]', '1');
      }

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeSecret}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });

      const data = await stripeRes.json();
      if (!stripeRes.ok || !data.url) {
        return res.status(502).json({ error: data.error?.message || 'Stripe session creation failed' });
      }
      return res.status(200).json({ url: data.url, sessionId: data.id, mode: 'stripe_session', configured: true });
    } catch (err: any) {
      console.error('[api/checkout] Stripe request failed:', err);
      return res.status(500).json({ error: 'Stripe request failed' });
    }
  }

  const paymentLink = process.env[tierSpec.linkEnvKey];
  if (paymentLink) {
    const separator = paymentLink.includes('?') ? '&' : '?';
    const fullUrl = email ? `${paymentLink}${separator}prefilled_email=${encodeURIComponent(email)}` : paymentLink;
    return res.status(200).json({ url: fullUrl, mode: 'payment_link', configured: true });
  }

  return res.status(503).json({
    configured: false,
    error: 'Stripe keys not configured on server'
  });
}
