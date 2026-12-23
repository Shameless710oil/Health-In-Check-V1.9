import crypto from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const MAX_REASON_LENGTH = 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const rateWindows = new Map<string, { count: number; resetAt: number }>();

export function resetDeletionRequestRateLimit(): void {
  rateWindows.clear();
}

function getClientIp(req: any): string {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return String(req.socket?.remoteAddress || 'local');
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateWindows.get(ip);
  if (!entry || now > entry.resetAt) {
    rateWindows.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }
  entry.count += 1;
  return false;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
  }

  const { email, reason } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';

  if (!normalizedEmail || normalizedEmail.length > 320 || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (trimmedReason.length > MAX_REASON_LENGTH) {
    return res.status(400).json({ error: `Reason must be ${MAX_REASON_LENGTH} characters or fewer.` });
  }

  const genericMessage =
    'If an account matches this email, your deletion request has been queued and will be processed promptly.';

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from('account_deletion_requests')
        .insert({
          email: normalizedEmail,
          reason: trimmedReason,
          status: 'pending'
        })
        .select('id')
        .single();

      if (error || data?.id === undefined) {
        console.error('[api/account-deletion-request] Supabase insert failed:', error?.message || 'unknown error');
        return res.status(503).json({
          error: 'Unable to record deletion request right now. Please try again shortly.'
        });
      }

      return res.status(200).json({
        ok: true,
        id: String(data.id),
        persisted: true,
        message: genericMessage
      });
    } catch (err: any) {
      console.error('[api/account-deletion-request] Unexpected DB error:', err?.message || 'unknown error');
      return res.status(503).json({
        error: 'Unable to record deletion request right now. Please try again shortly.'
      });
    }
  }

  const id = crypto.randomUUID ? crypto.randomUUID() : `del-${Date.now()}`;
  return res.status(200).json({
    ok: true,
    id,
    persisted: false,
    message: genericMessage
  });
}
