// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AuthView from '../views/AuthView';
import { loginUser, logoutUser, registerUser } from '../services/authService';

describe('Auth Hardening & Guest Onboarding Flow', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('blocks admin@health.ai sandbox bypass on production hostnames', async () => {
    await expect(
      loginUser('admin@health.ai', 'demo', { hostname: 'health-in-check.vercel.app' })
    ).rejects.toThrow();
    expect(localStorage.getItem('fci_mock_session')).toBeNull();

    await expect(
      registerUser('admin@health.ai', 'Admin', 'demo1234', { hostname: 'health-in-check.vercel.app' })
    ).rejects.toThrow();
    expect(localStorage.getItem('fci_mock_session')).toBeNull();
  });

  it('allows admin demo bypass only on local sandbox hostnames and wipes local buffers on logout', async () => {
    const user = await loginUser('admin@health.ai', 'demo', { hostname: 'localhost' });
    expect(user.email).toBe('admin@health.ai');
    localStorage.setItem('fci_scan_history', JSON.stringify([{ id: 'leak-check' }]));

    await logoutUser();
    expect(localStorage.getItem('fci_mock_session')).toBeNull();
    expect(localStorage.getItem('fci_scan_history')).toBeNull();
  });

  it('renders Continue as Guest button and invokes onBackToGuest callback', () => {
    const onGuest = vi.fn();
    render(<AuthView onAuthSuccess={vi.fn()} onBackToGuest={onGuest} />);

    const guestBtn = screen.getByRole('button', { name: /continue as guest/i });
    expect(guestBtn).toBeInTheDocument();
    fireEvent.click(guestBtn);
    expect(onGuest).toHaveBeenCalledTimes(1);
  });
});
