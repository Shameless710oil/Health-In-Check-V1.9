import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveSupabaseClientConfig } from '../services/supabaseClient';

describe('Supabase Client Configuration & Secret Isolation', () => {
  it('prefers publishable keys over legacy anon keys and rejects placeholders', () => {
    const resolved = resolveSupabaseClientConfig({
      VITE_SUPABASE_URL: 'https://demo.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_live_key',
      VITE_SUPABASE_ANON_KEY: 'legacy_anon_key',
    });
    expect(resolved.isConfigured).toBe(true);
    expect(resolved.url).toBe('https://demo.supabase.co');
    expect(resolved.key).toBe('sb_publishable_live_key');

    const placeholder = resolveSupabaseClientConfig({
      VITE_SUPABASE_URL: 'https://placeholder.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'your_supabase_key',
    });
    expect(placeholder.isConfigured).toBe(false);
  });

  it('falls back cleanly to legacy anon key and Vercel NEXT_PUBLIC_SUPABASE_* env vars', () => {
    const resolved = resolveSupabaseClientConfig({
      SUPABASE_URL: 'https://legacy.supabase.co',
      SUPABASE_ANON_KEY: 'eyJ_legacy_anon_token',
    });
    expect(resolved.isConfigured).toBe(true);
    expect(resolved.key).toBe('eyJ_legacy_anon_token');

    const nextPublicResolved = resolveSupabaseClientConfig({
      NEXT_PUBLIC_SUPABASE_URL: 'https://vercel-integration.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_vercel_key',
    });
    expect(nextPublicResolved.isConfigured).toBe(true);
    expect(nextPublicResolved.url).toBe('https://vercel-integration.supabase.co');
    expect(nextPublicResolved.key).toBe('sb_publishable_vercel_key');
  });

  it('pins @supabase/supabase-js and never leaks secret keys into vite.config.ts', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.dependencies['@supabase/supabase-js']).toBe('2.89.0');

    const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteConfig).not.toContain('SUPABASE_SECRET_KEY');
    expect(viteConfig).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(viteConfig).not.toContain('GEMINI_API_KEY');
    expect(viteConfig).toContain('__HEALTH_IN_CHECK_SUPABASE_URL__');
    expect(viteConfig).toContain('__HEALTH_IN_CHECK_SUPABASE_KEY__');
  });

  it('uses explicit .js extensions on all runtime relative imports inside api/*.ts for Vercel Node ESM', () => {
    const apiDir = resolve(process.cwd(), 'api');
    const files = readdirSync(apiDir).filter((f) => f.endsWith('.ts'));
    const badImports: string[] = [];

    for (const file of files) {
      const content = readFileSync(resolve(apiDir, file), 'utf8');
      for (const line of content.split('\n')) {
        if (/^\s*import\s+type\b/.test(line)) continue;
        const match = line.match(/from\s+['"](\.\.?\/[^'"]+)['"]/);
        if (match && !match[1].endsWith('.js')) {
          badImports.push(`${file}: ${match[1]}`);
        }
      }
    }

    expect(badImports).toEqual([]);
  });
});
