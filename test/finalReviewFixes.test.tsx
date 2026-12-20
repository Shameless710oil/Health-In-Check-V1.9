// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProfileTab from '../views/ProfileTab';
import checkoutHandler from '../api/checkout';
import deletionRequestHandler, { resetDeletionRequestRateLimit } from '../api/account-deletion-request';
import feedbackHandler, { resetFeedbackRateLimit } from '../api/feedback';

function createMockRes() {
  return {
    statusCode: 200,
    body: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
}

describe('Final Review Regression Safeguards', () => {
  beforeEach(() => {
    localStorage.clear();
    resetDeletionRequestRateLimit();
    resetFeedbackRateLimit();
  });

  it('rejects decimal age in ProfileTab before hitting Postgres smallint and resets Saved banner on subsequent edits', async () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const ageInput = await screen.findByPlaceholderText(/^years$/i);
    expect(ageInput).toHaveAttribute('step', '1');

    // Decimal age should trigger Zod integer validation error
    fireEvent.change(ageInput, { target: { value: '30.5' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));
    await waitFor(() => {
      expect(screen.getByText(/whole number/i)).toBeInTheDocument();
    });

    // Valid integer age saves cleanly
    fireEvent.change(ageInput, { target: { value: '29' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByText(/profile saved/i)).toBeInTheDocument();
    });

    // Editing another field must immediately clear the stale "Profile saved" status
    const nameInput = screen.getByLabelText(/your name/i);
    fireEvent.change(nameInput, { target: { value: 'Alex' } });
    expect(screen.queryByText(/profile saved/i)).not.toBeInTheDocument();
  });

  it('parses comma-separated allergy paste and flips None toggle if user types "None" and clicks Add', async () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const allergyInput = await screen.findByPlaceholderText(/add an allergy/i);
    fireEvent.change(allergyInput, { target: { value: 'Peanuts, Sesame' } });
    fireEvent.click(screen.getByRole('button', { name: /add allergy/i }));

    expect(screen.getByRole('button', { name: /remove peanuts/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove sesame/i })).toBeInTheDocument();

    fireEvent.change(allergyInput, { target: { value: 'None' } });
    fireEvent.click(screen.getByRole('button', { name: /add allergy/i }));

    expect(screen.queryByRole('button', { name: /remove peanuts/i })).not.toBeInTheDocument();
    expect(screen.getByText(/confirmed: none/i)).toBeInTheDocument();
  });

  it('api/checkout GET requires Stripe configuration and returns 503 when unconfigured', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const res = createMockRes();
    await checkoutHandler({ method: 'GET', query: { session_id: 'cs_test_999' }, headers: {} }, res);
    expect(res.statusCode).toBe(503);
    expect(res.body.verified).toBe(false);
  });

  it('api/account-deletion-request and api/feedback never crash and validate methods strictly', async () => {
    const delRes = createMockRes();
    await deletionRequestHandler({ method: 'GET', headers: {} }, delRes);
    expect(delRes.statusCode).toBe(405);

    const fbRes = createMockRes();
    await feedbackHandler({ method: 'GET', headers: {} }, fbRes);
    expect(fbRes.statusCode).toBe(405);
  });
});
