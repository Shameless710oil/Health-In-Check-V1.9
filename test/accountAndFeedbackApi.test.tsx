// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import accountHandler from '../api/account';
import deletionRequestHandler, { resetDeletionRequestRateLimit } from '../api/account-deletion-request';
import feedbackHandler, { resetFeedbackRateLimit } from '../api/feedback';
import BetaFeedbackModal from '../components/BetaFeedbackModal';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Account Deletion & Beta Feedback APIs', () => {
  beforeEach(() => {
    resetDeletionRequestRateLimit();
    resetFeedbackRateLimit();
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('DELETE /api/account rejects non-DELETE methods and missing Bearer tokens', async () => {
    const res405 = createMockRes();
    await accountHandler({ method: 'GET', headers: {} }, res405);
    expect(res405.statusCode).toBe(405);

    const res401 = createMockRes();
    await accountHandler({ method: 'DELETE', headers: {} }, res401);
    expect(res401.statusCode).toBe(401);

    const res503 = createMockRes();
    await accountHandler({ method: 'DELETE', headers: { authorization: 'Bearer test-jwt' } }, res503);
    expect(res503.statusCode).toBe(503);
  });

  it('POST /api/account-deletion-request validates email, returns non-enumerating 200, and rate-limits bursts', async () => {
    const badRes = createMockRes();
    await deletionRequestHandler(
      { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1' }, body: { email: 'not-an-email' } },
      badRes
    );
    expect(badRes.statusCode).toBe(400);

    const okRes = createMockRes();
    await deletionRequestHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.2' },
        body: { email: 'tester@example.com', reason: 'Done testing beta' },
      },
      okRes
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.message).toMatch(/if an account matches/i);

    for (let i = 0; i < 5; i++) {
      const r = createMockRes();
      await deletionRequestHandler(
        { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.3' }, body: { email: 'a@b.com' } },
        r
      );
      expect(r.statusCode).toBe(200);
    }
    const throttled = createMockRes();
    await deletionRequestHandler(
      { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.3' }, body: { email: 'a@b.com' } },
      throttled
    );
    expect(throttled.statusCode).toBe(429);
  });

  it('POST /api/feedback validates message payload and BetaFeedbackModal submits successfully', async () => {
    const invalidRes = createMockRes();
    await feedbackHandler({ method: 'POST', headers: {}, body: { type: 'BUG', message: '   ' } }, invalidRes);
    expect(invalidRes.statusCode).toBe(400);

    const validRes = createMockRes();
    await feedbackHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.9' },
        body: { type: 'BUG', message: 'Scanner chip button worked cleanly on Android Chrome.' },
      },
      validRes
    );
    expect(validRes.statusCode).toBe(200);
    expect(validRes.body.ok).toBe(true);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, id: 'fb-1' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    render(<BetaFeedbackModal isOpen={true} onClose={vi.fn()} />);
    const textarea = screen.getByPlaceholderText(/describe what happened/i);
    fireEvent.change(textarea, { target: { value: 'Great new allergen chip picker!' } });
    fireEvent.click(screen.getByRole('button', { name: /submit feedback/i }));

    await waitFor(() => {
      expect(screen.getByText(/received!/i)).toBeInTheDocument();
    });
    vi.unstubAllGlobals();
  });
});
