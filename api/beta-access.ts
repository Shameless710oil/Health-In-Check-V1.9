import crypto from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';
import { evaluateUserAccess, extractBearerToken } from './_accessGate.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const rateWindows = new Map<string, { count: number; resetAt: number }>();

export function resetBetaCodeRateLimit(): void {
  rateWindows.clear();
}

function getClientIp(req: any): string {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return String(req?.socket?.remoteAddress || 'local');
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateWindows.get(ip);
  if (!entry || now > entry.resetAt) {
    rateWindows.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  if (entry.count >= MAX_ATTEMPTS) return true;
  entry.count += 1;
  return false;
}

function codesMatchConstantTime(submitted: string, expected: string): boolean {
  const a = Buffer.from(submitted.trim().toUpperCase(), 'utf8');
  const b = Buffer.from(expected.trim().toUpperCase(), 'utf8');
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export default async function handler(req: any, res: any) {
  const supabaseAdmin = getSupabaseAdmin();

  if (req.method === 'GET') {
    if (!supabaseAdmin) {
      return res.status(200).json({
        configured: false,
        allowed: true,
        betaGateEnabled: false,
        accessEnabled: true
      });
    }

    const token = extractBearerToken(req);
    const evaluation = await evaluateUserAccess(supabaseAdmin, token);

    return res.status(200).json({
      configured: true,
      allowed: evaluation.ok,
      code: evaluation.code || null,
      error: evaluation.error || null,
      email: evaluation.email || null,
      tier: evaluation.effectiveTier || 'FREE',
      accessEnabled: evaluation.accessEnabled ?? true,
      betaGateEnabled: evaluation.betaGateEnabled ?? false,
      betaApproved: evaluation.betaApproved ?? false,
      usage: {
        scansCount: evaluation.scansCount ?? 0,
        generationsCount: evaluation.generationsCount ?? 0,
        scansLimit: evaluation.scansLimit ?? 3,
        generationsLimit: evaluation.generationsLimit ?? 3
      }
    });
  }

  if (req.method === 'POST') {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return res.status(429).json({ error: 'Too many code attempts. Please wait a few minutes and try again.' });
    }

    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'Cloud beta access service is not configured on this server.' });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Please sign in first before entering a beta access code.' });
    }

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }

    const submittedCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!submittedCode || submittedCode.length > 64) {
      return res.status(400).json({ error: 'Please enter a valid beta access code.' });
    }

    const { data: settingsRow, error: settingsErr } = await supabaseAdmin
      .from('app_access_settings')
      .select('beta_gate_enabled, beta_access_code')
      .eq('id', 1)
      .maybeSingle();

    if (settingsErr) {
      return res.status(503).json({ error: 'Unable to verify access code right now.' });
    }

    const expectedCode = String(settingsRow?.beta_access_code || '').trim();
    if (!expectedCode || !codesMatchConstantTime(submittedCode, expectedCode)) {
      return res.status(403).json({ error: 'Invalid beta access code. Double-check the code from your invite.' });
    }

    const resolvedEmail = String(userData.user.email || '').trim().toLowerCase();
    const { error: updateErr } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: userData.user.id,
          email: resolvedEmail,
          beta_approved: true
        },
        { onConflict: 'id' }
      );

    if (updateErr) {
      console.error('[api/beta-access] Failed to approve user:', updateErr);
      return res.status(500).json({ error: 'Unable to activate beta access right now. Please try again.' });
    }

    return res.status(200).json({ ok: true, betaApproved: true });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
