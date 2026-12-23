import crypto from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';

const VALID_TYPES = new Set(['BUG', 'FEATURE', 'OTHER']);
const MAX_MESSAGE_LENGTH = 2000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 10;

const rateWindows = new Map<string, { count: number; resetAt: number }>();

export function resetFeedbackRateLimit(): void {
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
    return res.status(429).json({ error: 'Too many feedback submissions. Please try again later.' });
  }

  const { type, message } = req.body || {};
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';

  if (!trimmedMessage) {
    return res.status(400).json({ error: 'Feedback message is required.' });
  }

  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Feedback message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` });
  }

  const normalizedType = VALID_TYPES.has(type) ? type : 'OTHER';

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from('beta_feedback')
        .insert({
          user_id: null,
          source: 'guest',
          type: normalizedType,
          message: trimmedMessage,
          rating: 5,
          app_version: '2.0'
        })
        .select('id')
        .single();

      if (error || data?.id === undefined) {
        console.error('[api/feedback] Supabase insert failed:', error?.message || 'unknown error');
        return res.status(503).json({
          error: 'Unable to save feedback right now. Please try again shortly.'
        });
      }

      return res.status(200).json({ ok: true, id: String(data.id), persisted: true });
    } catch (err: any) {
      console.error('[api/feedback] Unexpected DB error:', err?.message || 'unknown error');
      return res.status(503).json({
        error: 'Unable to save feedback right now. Please try again shortly.'
      });
    }
  }

  const id = crypto.randomUUID ? crypto.randomUUID() : `fb-${Date.now()}`;

  console.info('[BETA_FEEDBACK]', JSON.stringify({
    id,
    type: normalizedType,
    message: trimmedMessage,
    createdAt: new Date().toISOString()
  }));

  return res.status(200).json({ ok: true, id, persisted: false });
}
