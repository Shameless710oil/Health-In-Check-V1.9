import { createClient } from '@supabase/supabase-js';

export interface ResolvedSupabaseClientConfig {
  url: string;
  key: string;
  isConfigured: boolean;
}

const isPlaceholderValue = (val: string): boolean => {
  const lower = val.trim().toLowerCase();
  return (
    !lower ||
    lower.includes('placeholder') ||
    lower.includes('your_supabase_') ||
    lower === 'undefined' ||
    lower === 'null'
  );
};

export function resolveSupabaseClientConfig(
  overrideEnv?: Record<string, string | undefined>
): ResolvedSupabaseClientConfig {
  const metaEnv =
    overrideEnv === undefined && typeof import.meta !== 'undefined' && (import.meta as any).env
      ? ((import.meta as any).env as Record<string, string | undefined>)
      : {};
  const procEnv =
    overrideEnv !== undefined
      ? overrideEnv
      : typeof process !== 'undefined' && process.env
        ? process.env
        : {};

  const url = String(
    procEnv.SUPABASE_URL ||
      procEnv.VITE_SUPABASE_URL ||
      metaEnv.VITE_SUPABASE_URL ||
      ''
  ).trim();

  const key = String(
    procEnv.SUPABASE_PUBLISHABLE_KEY ||
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
      metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
      procEnv.SUPABASE_ANON_KEY ||
      procEnv.VITE_SUPABASE_ANON_KEY ||
      metaEnv.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();

  const isConfigured = !isPlaceholderValue(url) && !isPlaceholderValue(key);
  return { url, key, isConfigured };
}

const resolvedConfig = resolveSupabaseClientConfig();

if (!resolvedConfig.isConfigured) {
  console.warn(
    'Supabase credentials are missing. The application will run in Guest / Local Vault mode until Supabase env vars are configured.'
  );
}

export const isSupabaseConfigured = resolvedConfig.isConfigured;

export const supabase = isSupabaseConfigured
  ? createClient(resolvedConfig.url, resolvedConfig.key)
  : createClient('https://placeholder.supabase.co', 'placeholder-key');
