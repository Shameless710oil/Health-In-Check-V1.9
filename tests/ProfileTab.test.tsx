import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProfileTab from '../views/ProfileTab';
import { getUserProfile, isStrictCloudPrivacyMode } from '../services/storageService';

// Mock storage and auth services
vi.mock('../services/storageService', () => ({
  getUserProfile: vi.fn(),
  saveUserProfile: vi.fn(),
  isStrictCloudPrivacyMode: vi.fn(),
}));

vi.mock('../services/authService', () => ({
  logoutUser: vi.fn(),
  deleteCurrentAccount: vi.fn().mockResolvedValue({ ok: true }),
}));

describe('ProfileTab Component', () => {
  beforeEach(() => {
    vi.mocked(isStrictCloudPrivacyMode).mockReturnValue(false);
    vi.mocked(getUserProfile).mockResolvedValue({
      email: 'test@example.com',
      username: 'Tester',
      tier: 'FREE' as any,
      height: "5'10",
      weight: 180,
      age: 30,
      goal: 'General Health',
      activityLevel: 'Moderately Active',
      allergies: '',
      medications: '',
    });
  });

  it('renders loading state initially', () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);
  });

  it('renders profile data after load', async () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const emailElement = await screen.findByText('test@example.com');
    expect(emailElement).toBeInTheDocument();
  });

  it('hides personal profile fields behind a Sign In privacy screen when signed out in strict cloud mode', async () => {
    vi.mocked(isStrictCloudPrivacyMode).mockReturnValue(true);
    vi.mocked(getUserProfile).mockResolvedValue({
      email: '',
      username: 'Guest',
      tier: 'FREE' as any,
      height: '',
      weight: '',
      age: '',
      goal: 'General Health',
      activityLevel: 'Moderately Active',
      allergies: '',
      medications: '',
    });

    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} onRequestAuth={vi.fn()} />);

    expect(await screen.findByText(/your profile is private/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in \/ create account/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/your name/i)).not.toBeInTheDocument();
  });
});
