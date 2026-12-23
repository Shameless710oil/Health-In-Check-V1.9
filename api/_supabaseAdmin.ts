import { createClient, SupabaseClient } from '@supabase/supabase-js';

const isInvalid = (val?: string): boolean => {
  const trimmed = String(val || '').trim().toLowerCase();
  return !trimmed || trimmed.includes('placeholder') || trimmed.includes('your_supabase_');
};

export function getSupabaseAdmin(
  env: Record<string, string | undefined> = process.env
): SupabaseClient | null {
  const url = String(
    env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  ).trim();
  const secretKey = String(
    env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || ''
  ).trim();

  if (isInvalid(url) || isInvalid(secretKey)) {
    return null;
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}
