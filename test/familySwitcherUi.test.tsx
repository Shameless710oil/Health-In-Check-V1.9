// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import FamilyProfileSwitcher from '../components/FamilyProfileSwitcher';
import ScannerTab from '../views/ScannerTab';
import RecallsTab from '../views/RecallsTab';
import FitnessTab from '../views/FitnessTab';
import Report from '../components/Report';
import {
  clearFamilyProfileState,
  createFamilyMember,
  getActiveFamilyMemberId,
  setActiveFamilyMemberId,
  subscribeActiveFamilyChange,
} from '../services/familyProfileService';
import { saveReport, saveUserProfile } from '../services/storageService';
import { clearRecallCache } from '../services/recallService';
import { AnalysisReport, FamilyMemberInput, UserTier } from '../types';

const MAYA_CHILD: FamilyMemberInput = {
  name: 'Maya',
  relationship: 'Child',
  avatarColor: 'violet',
  age: 8,
  weight: 58,
  height: "4'3\"",
  allergies: 'Peanuts, Tree Nuts',
  medications: 'Albuterol',
  dislikedFoods: 'Olives',
  activityLevel: 'Very Active',
  goal: 'General Health',
};

const SAM_PARTNER: FamilyMemberInput = {
  name: 'Sam',
  relationship: 'Partner',
  avatarColor: 'sky',
  age: 34,
  weight: 175,
  height: "5'10\"",
  allergies: 'Shellfish',
  medications: 'None',
  dislikedFoods: 'Cilantro',
  activityLevel: 'Moderately Active',
  goal: 'Endurance',
};

const SAMPLE_REPORT: AnalysisReport = {
  product_name: 'Crunchy Granola Bar',
  nova_group: 3,
  overall_score: 68,
  summary: 'Contains declared allergen for active profile.',
  ingredients_detected: ['Rolled Oats', 'Peanuts', 'Honey'],
  allergy_warnings: ['Contains declared allergen: Peanuts'],
  drug_interactions: [],
  recalls: [],
  hazards: [],
  positives: [],
  blockers: [],
  substitutions: [],
  exercise_tip: 'Walk 10 minutes after eating.',
};

describe('FamilyProfileSwitcher & Active Screening UI', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearFamilyProfileState();
    clearRecallCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders Me (Self) + family members, switches active member in 1 tap, fires subscribers, handles Escape, and invokes onManageFamily', async () => {
    const maya = await createFamilyMember(MAYA_CHILD);
    await createFamilyMember(SAM_PARTNER);

    const onManageFamily = vi.fn();
    const subscriber = vi.fn();
    const unsub = subscribeActiveFamilyChange(subscriber);

    render(
      <FamilyProfileSwitcher
        isSignedIn={true}
        primaryName="Jordan Rivera"
        primaryAllergiesCount={1}
        primaryMedicationsCount={0}
        onManageFamily={onManageFamily}
      />
    );

    const trigger = screen.getByRole('button', { name: /switch active family profile/i });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('Jordan');

    // Open menu
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Scanning & Screening For/i)).toBeInTheDocument();

    // Verify Self row and saved family members
    expect(await screen.findByText('Maya')).toBeInTheDocument();
    expect(screen.getByText('Child')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
    expect(screen.getByText('Partner')).toBeInTheDocument();
    expect(screen.getByText('Self')).toBeInTheDocument();
    expect(screen.getByText(/2 allergies · 1 med/i)).toBeInTheDocument();

    // 1-tap switch to Maya
    fireEvent.click(screen.getByRole('menuitemradio', { name: /maya/i }));

    expect(getActiveFamilyMemberId()).toBe(maya.id);
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('Maya');
    expect(trigger.className).toContain('ring-violet-400');

    // Open again and press Escape to close
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Open again and click "+ Add / Manage Family"
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: /\+ add \/ manage family/i }));
    expect(onManageFamily).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Open again and switch back to Self
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /jordan/i }));
    expect(getActiveFamilyMemberId()).toBeNull();
    expect(trigger).toHaveTextContent('Jordan');

    unsub();
  });

  it('shows empty-state hint when no family members exist yet', async () => {
    render(
      <FamilyProfileSwitcher
        isSignedIn={true}
        primaryName="Me"
        onManageFamily={vi.fn()}
      />
    );

    const trigger = screen.getByRole('button', { name: /switch active family profile/i });
    fireEvent.click(trigger);

    expect(
      await screen.findByText(/Add kids, partner, or parents to switch allergies & meds in 1 tap\./i)
    ).toBeInTheDocument();
  });

  it('renders null when signed out in strict cloud privacy mode', async () => {
    vi.resetModules();

    vi.doMock('../services/supabaseClient', () => ({
      isSupabaseConfigured: true,
      supabaseUrl: 'https://pakdaprtlaokufychmcx.supabase.co',
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
        from: vi.fn(),
      },
    }));

    const { default: StrictSwitcher } = await import('../components/FamilyProfileSwitcher');
    const { container } = render(
      <StrictSwitcher
        isSignedIn={false}
        primaryName="Private Owner"
        primaryAllergiesCount={2}
        onManageFamily={vi.fn()}
      />
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('button', { name: /switch active family profile/i })).not.toBeInTheDocument();

    vi.doUnmock('../services/supabaseClient');
    vi.resetModules();
  });

  it('updates ScannerTab live when switching active family member and supports 1-tap Switch back to Me', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ recalls: [] }),
      })
    );

    await saveUserProfile({
      email: 'jordan@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.FREE,
      age: 35,
      weight: 170,
      height: "5'9\"",
      allergies: 'Dairy',
      medications: 'None',
      dislikedFoods: '',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });

    const maya = await createFamilyMember(MAYA_CHILD);

    render(<ScannerTab onShowSubscription={vi.fn()} />);

    // Initially shows Self greeting
    expect(await screen.findByText(/Welcome back, Jordan/i)).toBeInTheDocument();
    expect(screen.queryByTestId('scanner-active-family-banner')).not.toBeInTheDocument();

    // Switch active family member to Maya live
    act(() => {
      setActiveFamilyMemberId(maya.id);
    });

    const banner = await screen.findByTestId('scanner-active-family-banner');
    expect(banner).toHaveTextContent(/Screening for Maya \(Child\) · 2 allergies · 1 medication/i);

    // 1-tap Switch back to Me restores Jordan's greeting
    fireEvent.click(screen.getByRole('button', { name: /switch back to me/i }));
    expect(getActiveFamilyMemberId()).toBeNull();
    expect(await screen.findByText(/Welcome back, Jordan/i)).toBeInTheDocument();
  });

  it('updates RecallsTab live when switching active family member and personalizes allergy match banners', async () => {
    await saveUserProfile({
      email: 'jordan@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.FREE,
      age: 35,
      weight: 170,
      height: "5'9\"",
      allergies: 'Dairy',
      medications: 'None',
      dislikedFoods: '',
      activityLevel: 'Moderately Active',
      goal: 'General Health',
    });

    const maya = await createFamilyMember(MAYA_CHILD);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          recalls: [
            {
              id: 'R-PEANUT',
              date: 'Dec 22, 2026',
              product_type: 'Food',
              brand_names: 'Nutty Crunch Co',
              hazard: 'Undeclared Peanuts',
              risk_level: 'Critical',
              description: 'Granola snacks packaged without peanut allergen warning.',
              action_required: 'Do not consume if allergic to peanuts.',
            },
            {
              id: 'R-DAIRY',
              date: 'Dec 21, 2026',
              product_type: 'Food',
              brand_names: 'Creamy Bakehouse',
              hazard: 'Undeclared Milk',
              risk_level: 'High',
              description: 'Dark chocolate bites containing undeclared milk.',
              action_required: 'Return to store.',
            },
          ],
        }),
      })
    );

    render(<RecallsTab />);

    // Self (Jordan) has Dairy allergy -> matches Creamy Bakehouse under "Your Allergy Profile"
    expect(await screen.findByText('Nutty Crunch Co')).toBeInTheDocument();
    expect(
      await screen.findByText(/Allergy Profile Alert: 1 live FDA recall matches your profile/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Matches Your Allergy Profile/i)).toBeInTheDocument();

    // Switch live to Maya (Peanuts, Tree Nuts) -> now matches Nutty Crunch Co under Maya's Allergy Profile
    act(() => {
      setActiveFamilyMemberId(maya.id);
    });

    expect(await screen.findByTestId('recalls-active-family-banner')).toHaveTextContent(
      /Screening recalls for Maya \(Child\)/i
    );
    expect(
      await screen.findByText(/Allergy Profile Alert: 1 live FDA recall matches Maya's profile/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Matches Maya's Allergy Profile/i)).toBeInTheDocument();
    expect(screen.queryByText(/Matches Your Allergy Profile/i)).not.toBeInTheDocument();
  });

  it('displays Screened for badge in Report header when screenedForLabel is passed', () => {
    const { rerender } = render(<Report report={SAMPLE_REPORT} />);
    expect(screen.queryByTestId('report-screened-for-badge')).not.toBeInTheDocument();

    rerender(<Report report={SAMPLE_REPORT} screenedForLabel="Maya (Child)" />);
    expect(screen.getByTestId('report-screened-for-badge')).toHaveTextContent(
      /Screened for Maya \(Child\)/i
    );
  });

  it('omits Screened for badge when opening a historical Self scan while a family member is active', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ recalls: [] }),
      })
    );

    await saveReport({
      ...SAMPLE_REPORT,
      product_name: 'Historical Peanut Bar',
      allergy_warnings: [],
    });

    const maya = await createFamilyMember(MAYA_CHILD);
    setActiveFamilyMemberId(maya.id);

    render(<ScannerTab onShowSubscription={vi.fn()} />);

    const historyButton = await screen.findByRole('button', { name: /Historical Peanut Bar/i });
    fireEvent.click(historyButton);

    expect(await screen.findByText(/Metabolic Integrity Index/i)).toBeInTheDocument();
    expect(screen.queryByTestId('report-screened-for-badge')).not.toBeInTheDocument();
    expect(screen.queryByText(/Screened for Maya/i)).not.toBeInTheDocument();
  });

  it('refreshes FitnessTab goal and activity level live when switching active family member', async () => {
    await saveUserProfile({
      email: 'jordan@example.com',
      username: 'Jordan Rivera',
      tier: UserTier.FREE,
      age: 35,
      weight: 170,
      height: "5'9\"",
      allergies: 'Dairy',
      medications: 'None',
      dislikedFoods: '',
      activityLevel: 'Sedentary',
      goal: 'Weight Loss',
    });

    const sam = await createFamilyMember(SAM_PARTNER);

    render(<FitnessTab onShowSubscription={vi.fn()} />);

    expect((await screen.findAllByText('Weight Loss')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Sedentary')).toBeInTheDocument();

    act(() => {
      setActiveFamilyMemberId(sam.id);
    });

    expect((await screen.findAllByText('Endurance')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Moderately Active')).toBeInTheDocument();
  });
});
