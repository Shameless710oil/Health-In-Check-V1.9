// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import FamilyMembersSection from '../components/FamilyMembersSection';
import ProfileTab from '../views/ProfileTab';
import {
  clearFamilyProfileState,
  createFamilyMember,
  getActiveFamilyMemberId,
  listFamilyMembers,
  setActiveFamilyMemberId,
} from '../services/familyProfileService';
import { getPrimaryUserProfile, getUserProfile, saveUserProfile } from '../services/storageService';
import { UserTier } from '../types';

describe('FamilyMembersSection & ProfileTab Family Management UI', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearFamilyProfileState();
    vi.restoreAllMocks();
  });

  it('adds a family member with Name, Relationship (Child), Allergies (Peanuts), Medications (Amoxicillin), and Disliked Foods (Mushrooms)', async () => {
    render(<FamilyMembersSection primaryName="Jordan" />);

    expect(await screen.findByText(/family profiles/i)).toBeInTheDocument();
    expect(
      screen.getByText(/switch profiles in 1 tap from the header when shopping or cooking for loved ones/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add family member/i }));

    const form = screen.getByRole('form', { name: /add family member form/i });
    fireEvent.change(within(form).getByLabelText(/name/i), { target: { value: 'Maya' } });
    fireEvent.click(within(form).getByRole('button', { name: /^child$/i }));
    fireEvent.click(within(form).getByRole('button', { name: /avatar color violet/i }));
    fireEvent.change(within(form).getByLabelText(/age/i), { target: { value: '7' } });

    // Pick Peanuts chip
    fireEvent.click(within(form).getByRole('button', { name: /^peanuts$/i }));
    expect(within(form).getByRole('button', { name: /remove family allergy peanuts/i })).toBeInTheDocument();

    // Add Amoxicillin medication
    fireEvent.change(within(form).getByPlaceholderText(/add family medication/i), {
      target: { value: 'Amoxicillin' },
    });
    fireEvent.click(within(form).getByRole('button', { name: /add family medication/i }));
    expect(
      within(form).getByRole('button', { name: /remove family medication amoxicillin/i })
    ).toBeInTheDocument();

    // Pick Mushrooms disliked food
    fireEvent.click(within(form).getByRole('button', { name: /^mushrooms$/i }));
    expect(
      within(form).getByRole('button', { name: /remove family disliked food mushrooms/i })
    ).toBeInTheDocument();

    fireEvent.click(within(form).getByRole('button', { name: /save family member/i }));

    const mayaCard = await screen.findByRole('listitem', { name: /maya family profile/i });
    expect(within(mayaCard).getByText('Maya')).toBeInTheDocument();
    expect(within(mayaCard).getByText('Child')).toBeInTheDocument();
    expect(within(mayaCard).getByText('Age 7')).toBeInTheDocument();
    expect(within(mayaCard).getByText(/peanuts/i)).toBeInTheDocument();
    expect(within(mayaCard).getByText(/amoxicillin/i)).toBeInTheDocument();
    expect(within(mayaCard).getByText(/mushrooms/i)).toBeInTheDocument();

    const savedMembers = await listFamilyMembers();
    expect(savedMembers).toHaveLength(1);
    expect(savedMembers[0]).toMatchObject({
      name: 'Maya',
      relationship: 'Child',
      avatarColor: 'violet',
      age: 7,
      allergies: 'Peanuts',
      medications: 'Amoxicillin',
      dislikedFoods: 'Mushrooms',
    });
  });

  it('switches active profile between Self and a family member and reflects external header switches immediately', async () => {
    const maya = await createFamilyMember({
      name: 'Maya',
      relationship: 'Child',
      avatarColor: 'sky',
      age: 7,
      weight: '',
      height: '',
      allergies: 'Peanuts',
      medications: 'Amoxicillin',
      dislikedFoods: 'Mushrooms',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });

    render(<FamilyMembersSection primaryName="Jordan" />);

    const selfCard = screen.getByLabelText(/me \(self\) profile/i);
    const mayaCard = await screen.findByRole('listitem', { name: /maya family profile/i });

    // Initially Self is active
    expect(within(selfCard).getByText(/active for scans/i)).toBeInTheDocument();
    expect(within(mayaCard).getByRole('button', { name: /use for scans/i })).toBeInTheDocument();
    expect(getActiveFamilyMemberId()).toBeNull();

    // Switch to Maya
    fireEvent.click(within(mayaCard).getByRole('button', { name: /use for scans/i }));

    expect(getActiveFamilyMemberId()).toBe(maya.id);
    expect(within(mayaCard).getByText(/active for scans/i)).toBeInTheDocument();
    expect(within(selfCard).getByRole('button', { name: /use for scans/i })).toBeInTheDocument();

    // Switch back to Self
    fireEvent.click(within(selfCard).getByRole('button', { name: /use for scans/i }));

    expect(getActiveFamilyMemberId()).toBeNull();
    expect(within(selfCard).getByText(/active for scans/i)).toBeInTheDocument();

    // External switch from top header reflects immediately via subscribeActiveFamilyChange
    act(() => {
      setActiveFamilyMemberId(maya.id);
    });
    await waitFor(() => {
      expect(within(mayaCard).getByText(/active for scans/i)).toBeInTheDocument();
    });
  });

  it('edits an existing family member allergies and medications cleanly', async () => {
    await createFamilyMember({
      name: 'Maya',
      relationship: 'Child',
      avatarColor: 'rose',
      age: 7,
      weight: 50,
      height: "4'0\"",
      allergies: 'Peanuts',
      medications: 'Amoxicillin',
      dislikedFoods: 'Mushrooms',
      activityLevel: 'Very Active',
      goal: 'General Health',
    });

    render(<FamilyMembersSection primaryName="Jordan" />);

    const mayaCard = await screen.findByRole('listitem', { name: /maya family profile/i });
    fireEvent.click(within(mayaCard).getByRole('button', { name: /edit maya/i }));

    const form = screen.getByRole('form', { name: /edit family member form/i });
    expect(within(form).getByLabelText(/name/i)).toHaveValue('Maya');

    // Add Dairy allergy
    fireEvent.click(within(form).getByRole('button', { name: /^dairy$/i }));

    // Remove Amoxicillin and add Albuterol
    fireEvent.click(within(form).getByRole('button', { name: /remove family medication amoxicillin/i }));
    fireEvent.change(within(form).getByPlaceholderText(/add family medication/i), {
      target: { value: 'Albuterol' },
    });
    fireEvent.click(within(form).getByRole('button', { name: /add family medication/i }));

    fireEvent.click(within(form).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      const updatedCard = screen.getByRole('listitem', { name: /maya family profile/i });
      expect(within(updatedCard).getByText(/peanuts, dairy/i)).toBeInTheDocument();
      expect(within(updatedCard).getByText(/albuterol/i)).toBeInTheDocument();
      expect(within(updatedCard).queryByText(/amoxicillin/i)).not.toBeInTheDocument();
    });

    const saved = await listFamilyMembers();
    expect(saved[0].allergies).toBe('Peanuts, Dairy');
    expect(saved[0].medications).toBe('Albuterol');
    // Unedited fields like weight/height/activityLevel are preserved
    expect(saved[0].weight).toBe(50);
    expect(saved[0].height).toBe("4'0\"");
    expect(saved[0].activityLevel).toBe('Very Active');
  });

  it('removes an active family member via inline confirm without window.confirm and falls back to Self', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    const maya = await createFamilyMember({
      name: 'Maya',
      relationship: 'Child',
      avatarColor: 'teal',
      age: 6,
      weight: '',
      height: '',
      allergies: 'Peanuts',
      medications: 'None',
      dislikedFoods: 'None',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });
    setActiveFamilyMemberId(maya.id);

    render(<FamilyMembersSection primaryName="Jordan" />);

    const mayaCard = await screen.findByRole('listitem', { name: /maya family profile/i });
    expect(within(mayaCard).getByText(/active for scans/i)).toBeInTheDocument();

    // Open inline confirm
    fireEvent.click(within(mayaCard).getByRole('button', { name: /remove maya/i }));
    expect(confirmSpy).not.toHaveBeenCalled();

    const confirmRegion = within(mayaCard).getByRole('region', { name: /confirm remove maya/i });
    expect(within(confirmRegion).getByText(/scans will switch back to me \(self\)/i)).toBeInTheDocument();

    fireEvent.click(within(confirmRegion).getByRole('button', { name: /confirm remove/i }));

    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: /maya family profile/i })).not.toBeInTheDocument();
    });

    expect(getActiveFamilyMemberId()).toBeNull();
    const selfCard = screen.getByLabelText(/me \(self\) profile/i);
    expect(within(selfCard).getByText(/active for scans/i)).toBeInTheDocument();
    expect(await listFamilyMembers()).toEqual([]);
  });

  it('keeps ProfileTab editing the primary owner profile even when a family member is active', async () => {
    await saveUserProfile({
      email: 'jordan@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.PASS,
      age: 36,
      weight: 180,
      height: "5'11\"",
      allergies: 'Shellfish',
      medications: 'Lisinopril',
      dislikedFoods: 'Olives',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });

    const maya = await createFamilyMember({
      name: 'Maya',
      relationship: 'Child',
      avatarColor: 'sky',
      age: 7,
      weight: 50,
      height: "4'1\"",
      allergies: 'Peanuts',
      medications: 'Amoxicillin',
      dislikedFoods: 'Mushrooms',
      activityLevel: 'Very Active',
      goal: 'General Health',
    });

    // Activate Maya for scans
    setActiveFamilyMemberId(maya.id);
    const activeOverlay = await getUserProfile();
    expect(activeOverlay.username).toBe('Maya');
    expect(activeOverlay.activeFamilyMemberId).toBe(maya.id);

    // Even if an overlaid active profile is passed as initialProfile, ProfileTab must load the owner via getPrimaryUserProfile()
    render(
      <ProfileTab
        onShowSubscription={vi.fn()}
        onLogout={vi.fn()}
        initialProfile={activeOverlay}
      />
    );

    const nameInput = await screen.findByLabelText(/your name/i);
    await waitFor(() => {
      expect(nameInput).toHaveValue('Jordan Rivera');
    });

    // Owner's own allergies/meds are shown in My Profile, NOT Maya's
    expect(screen.getByRole('button', { name: /remove shellfish/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove lisinopril/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove peanuts/i })).not.toBeInTheDocument();

    // FamilyMembersSection is mounted inside ProfileTab and reflects Maya as Active for Scans
    const mayaCard = await screen.findByRole('listitem', { name: /maya family profile/i });
    expect(within(mayaCard).getByText(/active for scans/i)).toBeInTheDocument();

    // Saving an edit in ProfileTab updates the owner's record, leaving Maya's profile intact
    fireEvent.change(nameInput, { target: { value: 'Jordan R.' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByText(/profile saved for jordan/i)).toBeInTheDocument();
    });

    const primaryAfterSave = await getPrimaryUserProfile();
    expect(primaryAfterSave.username).toBe('Jordan R.');
    expect(primaryAfterSave.allergies).toBe('Shellfish');
    expect(primaryAfterSave.medications).toBe('Lisinopril');

    // Active scan profile is still Maya with Peanuts & Amoxicillin
    const activeAfterSave = await getUserProfile();
    expect(activeAfterSave.username).toBe('Maya');
    expect(activeAfterSave.allergies).toBe('Peanuts');
    expect(activeAfterSave.medications).toBe('Amoxicillin');
  });
});
