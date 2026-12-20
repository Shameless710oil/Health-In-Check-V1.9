// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import SubscriptionView from '../views/SubscriptionView';
import * as paymentService from '../services/paymentService';

describe('Google Play Store Compliance & TWA Packaging Assets', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides public standalone privacy.html and delete-account.html with required disclosures', () => {
    const privacyPath = resolve(process.cwd(), 'public/privacy.html');
    const deletePath = resolve(process.cwd(), 'public/delete-account.html');

    expect(existsSync(privacyPath)).toBe(true);
    expect(existsSync(deletePath)).toBe(true);

    const privacyHtml = readFileSync(privacyPath, 'utf8');
    expect(privacyHtml).toContain('Supabase');
    expect(privacyHtml).toContain('Google Gemini');
    expect(privacyHtml).toContain('OpenFDA');
    expect(privacyHtml).toContain('Vercel');
    expect(privacyHtml).toContain('not a medical device');
    expect(privacyHtml).toContain('/delete-account.html');

    const deleteHtml = readFileSync(deletePath, 'utf8');
    expect(deleteHtml).toContain('/api/account-deletion-request');
    expect(deleteHtml).toContain('cannot be undone');
    expect(deleteHtml).toMatch(/beta feedback/i);
    expect(deleteHtml).toContain('NULL');
  });

  it('ships valid hosted PNG icons, PWA manifest, Digital Asset Links, and static-safe vercel.json', () => {
    const icon192 = resolve(process.cwd(), 'public/icon-192.png');
    const icon512 = resolve(process.cwd(), 'public/icon-512.png');
    expect(existsSync(icon192)).toBe(true);
    expect(existsSync(icon512)).toBe(true);

    // Check PNG magic bytes
    expect(readFileSync(icon192).subarray(0, 4).toString('hex')).toBe('89504e47');
    expect(readFileSync(icon512).subarray(0, 4).toString('hex')).toBe('89504e47');

    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf8'));
    expect(manifest.icons.some((i: any) => i.src === '/icon-192.png' && i.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((i: any) => i.src === '/icon-512.png' && i.type === 'image/png')).toBe(true);

    const assetlinks = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/.well-known/assetlinks.json'), 'utf8')
    );
    expect(Array.isArray(assetlinks)).toBe(true);

    const vercel = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const catchAll = vercel.rewrites.find((r: any) => r.destination === '/index.html');
    expect(catchAll).toBeDefined();
    expect(catchAll.source).toContain('privacy\\.html');
    expect(catchAll.source).toContain('delete-account\\.html');
    expect(catchAll.source).toContain('.well-known');
  });

  it('keeps SubscriptionView in Play-safe Free Beta mode without external Stripe buttons on non-sandbox hosts', () => {
    vi.spyOn(paymentService, 'isLocalSandboxAllowed').mockReturnValue(false);
    vi.spyOn(paymentService, 'isWebStripeEnabled').mockReturnValue(false);

    render(<SubscriptionView onClose={() => {}} />);

    expect(screen.getByText(/closed beta/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /upgrade/i })).not.toBeInTheDocument();
  });
});
