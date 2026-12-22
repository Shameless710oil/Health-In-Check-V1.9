// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProfileTab from '../views/ProfileTab';
import ScannerTab from '../views/ScannerTab';
import {
  parseProfileItemList,
  serializeProfileItemList,
  getFriendlyFirstName,
} from '../services/profileHelpers';
import { UserTier } from '../types';

describe('Profile Personalization & Structured Allergy/Medication UX', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses and serializes structured allergy/medication lists cleanly', () => {
    expect(parseProfileItemList('')).toEqual({ isNone: false, items: [] });
    expect(parseProfileItemList('None')).toEqual({ isNone: true, items: [] });
    expect(parseProfileItemList('Peanuts, dairy, Peanuts, Shellfish')).toEqual({
      isNone: false,
      items: ['Peanuts', 'dairy', 'Shellfish'],
    });
    expect(serializeProfileItemList(['Peanuts', 'Dairy'], false)).toBe('Peanuts, Dairy');
    expect(serializeProfileItemList(['Peanuts'], true)).toBe('None');

    expect(getFriendlyFirstName('Maya Lin')).toBe('Maya');
    expect(getFriendlyFirstName('Guest')).toBeNull();
    expect(getFriendlyFirstName('')).toBeNull();
  });

  it('allows setting Your Name, toggling None, adding/removing separate allergy & medication chips, and saving cleanly', async () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const nameInput = await screen.findByLabelText(/your name/i);
    fireEvent.change(nameInput, { target: { value: 'Maya' } });

    const peanutsPill = screen.getByRole('button', { name: /^peanuts$/i });
    fireEvent.click(peanutsPill);
    expect(screen.getByRole('button', { name: /remove peanuts/i })).toBeInTheDocument();

    const allergyInput = screen.getByPlaceholderText(/add an allergy/i);
    fireEvent.change(allergyInput, { target: { value: 'Red 40' } });
    fireEvent.click(screen.getByRole('button', { name: /add allergy/i }));
    expect(screen.getByRole('button', { name: /remove red 40/i })).toBeInTheDocument();

    const noMedsBtn = screen.getByRole('button', { name: /no current medications/i });
    fireEvent.click(noMedsBtn);

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByText(/profile saved for maya/i)).toBeInTheDocument();
    });

    const stored = JSON.parse(localStorage.getItem('fci_auth_user') || '{}');
    expect(stored.username).toBe('Maya');
    expect(stored.allergies).toBe('Peanuts, Red 40');
    expect(stored.medications).toBe('None');
  });

  it('greets the user by first name on ScannerTab and summarizes active screening items', async () => {
    localStorage.setItem(
      'fci_auth_user',
      JSON.stringify({
        username: 'Jordan Rivera',
        email: 'jordan@example.com',
        tier: UserTier.FREE,
        age: 32,
        weight: 170,
        height: "5'9\"",
        goal: 'General Health',
        activityLevel: 'Moderately Active',
        allergies: 'Peanuts, Dairy',
        medications: 'Lisinopril',
      })
    );

    render(<ScannerTab onShowSubscription={vi.fn()} />);

    expect(await screen.findByText(/welcome back, jordan/i)).toBeInTheDocument();
    expect(screen.getByText(/2 allergies/i)).toBeInTheDocument();
    expect(screen.getByText(/1 medication/i)).toBeInTheDocument();
  });

  it('allows picking and saving Foods You Dislike in ProfileTab and wires them into AI recommendation prompts', async () => {
    render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const mushroomsBtn = await screen.findByRole('button', { name: /^mushrooms$/i });
    fireEvent.click(mushroomsBtn);
    expect(screen.getByRole('button', { name: /remove mushrooms/i })).toBeInTheDocument();

    const dislikeInput = screen.getByPlaceholderText(/add a food you dislike/i);
    fireEvent.change(dislikeInput, { target: { value: 'Tofu' } });
    fireEvent.click(screen.getByRole('button', { name: /add disliked food/i }));
    expect(screen.getByRole('button', { name: /remove tofu/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByText(/avoiding 2 disliked foods/i)).toBeInTheDocument();
    });

    const stored = JSON.parse(localStorage.getItem('fci_auth_user') || '{}');
    expect(stored.dislikedFoods).toBe('Mushrooms, Tofu');
  });

  it('auto-saves Your Name immediately when navigating away without clicking Save Profile', async () => {
    const { unmount } = render(<ProfileTab onShowSubscription={vi.fn()} onLogout={vi.fn()} />);

    const nameInput = await screen.findByLabelText(/your name/i);
    fireEvent.change(nameInput, { target: { value: 'Chad' } });

    // Switch away to another tab immediately without clicking Save Profile
    unmount();

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('fci_auth_user') || '{}');
      expect(stored.username).toBe('Chad');
    });
  });
});
