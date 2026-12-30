// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SubscriptionView from '../views/SubscriptionView';
import LegalModal from '../components/LegalModal';
import Report from '../components/Report';
import * as paymentService from '../services/paymentService';

describe('Google Play Store Compliance & TWA Packaging Assets', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('provides public standalone privacy.html, terms.html, and delete-account.html with required disclosures', () => {
    const privacyPath = resolve(process.cwd(), 'public/privacy.html');
    const termsPath = resolve(process.cwd(), 'public/terms.html');
    const deletePath = resolve(process.cwd(), 'public/delete-account.html');

    expect(existsSync(privacyPath)).toBe(true);
    expect(existsSync(termsPath)).toBe(true);
    expect(existsSync(deletePath)).toBe(true);

    const privacyHtml = readFileSync(privacyPath, 'utf8');
    expect(privacyHtml).toContain('Supabase');
    expect(privacyHtml).toContain('Google Gemini');
    expect(privacyHtml).toContain('Open Food Facts');
    expect(privacyHtml).toContain('Google Sign-In');
    expect(privacyHtml).toContain('OpenFDA');
    expect(privacyHtml).toContain('Vercel');
    expect(privacyHtml).toContain('Family / Household Profiles');
    expect(privacyHtml).toContain('not a medical device');
    expect(privacyHtml).toContain('/delete-account.html');
    expect(privacyHtml).toContain('/terms.html');
    expect(privacyHtml).toContain('mailto:');

    const termsHtml = readFileSync(termsPath, 'utf8');
    expect(termsHtml).toContain('not a medical device');
    expect(termsHtml).toContain('/privacy.html');
    expect(termsHtml).toContain('/delete-account.html');
    expect(termsHtml).toContain('mailto:');

    const deleteHtml = readFileSync(deletePath, 'utf8');
    expect(deleteHtml).toContain('/api/account-deletion-request');
    expect(deleteHtml).toContain('cannot be undone');
    expect(deleteHtml).toMatch(/family profiles/i);
    expect(deleteHtml).toMatch(/beta feedback/i);
    expect(deleteHtml).toContain('NULL');
    expect(deleteHtml).not.toContain('example.com');
  });

  it('ships valid hosted PNG icons, adaptive-ready PWA manifest, Digital Asset Links, and static-safe vercel.json', () => {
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
    // Adaptive Tier 3 / foldable compatibility: must not hard-lock portrait orientation
    expect(manifest.orientation).toBe('any');

    const assetlinks = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/.well-known/assetlinks.json'), 'utf8')
    );
    expect(Array.isArray(assetlinks)).toBe(true);

    const vercel = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const catchAll = vercel.rewrites.find((r: any) => r.destination === '/index.html');
    expect(catchAll).toBeDefined();
    expect(catchAll.source).toContain('privacy\\.html');
    expect(catchAll.source).toContain('terms\\.html');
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

  it('shows Third-Party AI Notice naming Google Gemini and links to Privacy Policy and Terms in LegalModal', () => {
    render(<LegalModal isOpen={true} onAccept={() => {}} />);

    expect(screen.getByText(/Third-Party AI Notice:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Google Gemini API/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /View Privacy Policy/i })).toHaveAttribute('href', '/privacy.html');
    expect(screen.getByRole('link', { name: /Terms of Service/i })).toHaveAttribute('href', '/terms.html');
  });

  it('allows users to flag inaccurate AI analysis directly inside Report', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, id: 'fb-ai-1' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    render(
      <Report
        report={{
          product_name: 'Test Granola Bar',
          overall_score: 78,
          summary: 'Clean whole oats with minor added sugar.',
          ingredients_detected: ['Oats', 'Honey'],
          hazards: [],
          positives: [],
          blockers: [],
          substitutions: [],
          recalls: [],
          exercise_tip: 'Take a 10 minute walk.',
        }}
      />
    );

    expect(screen.getAllByText(/AI-Assisted Educational Analysis/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Report Inaccurate Result/i }));
    fireEvent.change(screen.getByLabelText(/What looked inaccurate/i), {
      target: { value: 'Missed trace soy lecithin' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Report/i }));

    await waitFor(() => {
      expect(screen.getByText(/Report Submitted/i)).toBeInTheDocument();
    });

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/feedback',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('[AI_INACCURACY] Product: Test Granola Bar'),
      })
    );
  });
});
