import { createClient } from '@supabase/supabase-js';

declare const __HEALTH_IN_CHECK_SUPABASE_URL__: string | undefined;
declare const __HEALTH_IN_CHECK_SUPABASE_KEY__: string | undefined;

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
  if (overrideEnv !== undefined) {
    const url = String(
      overrideEnv.SUPABASE_URL ||
        overrideEnv.NEXT_PUBLIC_SUPABASE_URL ||
        overrideEnv.VITE_SUPABASE_URL ||
        ''
    ).trim();

    const key = String(
      overrideEnv.SUPABASE_PUBLISHABLE_KEY ||
        overrideEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        overrideEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
        overrideEnv.SUPABASE_ANON_KEY ||
        overrideEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        overrideEnv.VITE_SUPABASE_ANON_KEY ||
        ''
    ).trim();

    return {
      url,
      key,
      isConfigured: !isPlaceholderValue(url) && !isPlaceholderValue(key)
    };
  }

  const definedUrl =
    typeof __HEALTH_IN_CHECK_SUPABASE_URL__ !== 'undefined'
      ? __HEALTH_IN_CHECK_SUPABASE_URL__
      : '';
  const definedKey =
    typeof __HEALTH_IN_CHECK_SUPABASE_KEY__ !== 'undefined'
      ? __HEALTH_IN_CHECK_SUPABASE_KEY__
      : '';

  const metaEnv =
    typeof import.meta !== 'undefined' && (import.meta as any).env
      ? ((import.meta as any).env as Record<string, string | undefined>)
      : {};
  const procEnv =
    typeof process !== 'undefined' && process.env
      ? process.env
      : ({} as Record<string, string | undefined>);

  const url = String(
    definedUrl ||
      metaEnv.VITE_SUPABASE_URL ||
      procEnv.SUPABASE_URL ||
      procEnv.NEXT_PUBLIC_SUPABASE_URL ||
      procEnv.VITE_SUPABASE_URL ||
      ''
  ).trim();

  const key = String(
    definedKey ||
      metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
      metaEnv.VITE_SUPABASE_ANON_KEY ||
      procEnv.SUPABASE_PUBLISHABLE_KEY ||
      procEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
      procEnv.SUPABASE_ANON_KEY ||
      procEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      procEnv.VITE_SUPABASE_ANON_KEY ||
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
export const supabaseUrl = resolvedConfig.url;

export const supabase = isSupabaseConfigured
  ? createClient(resolvedConfig.url, resolvedConfig.key)
  : createClient('https://placeholder.supabase.co', 'placeholder-key');
