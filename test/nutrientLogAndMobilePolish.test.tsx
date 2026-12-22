// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import NutrientLogTab from '../views/NutrientLogTab';
import { normalizeDayAnalysis } from '../services/geminiService';

vi.mock('../services/geminiService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/geminiService')>();
  return {
    ...actual,
    runMealPhotoAgent: vi.fn().mockResolvedValue({
      meal_description: 'Grilled salmon fillet (6 oz), steamed broccoli, brown rice',
      detected_items: ['Grilled salmon fillet', 'Steamed broccoli', 'Brown rice'],
    }),
    runIngredientParserAgent: vi.fn().mockResolvedValue({
      breakfast: ['Oatmeal'],
      lunch: ['Grilled salmon', 'Broccoli'],
      dinner: [],
      snack: [],
    }),
    runNutrientLogAgent: vi.fn().mockResolvedValue({
      calories_total_approx: 1450,
      macro_breakdown: { protein: '88g', carbs: '140g', fats: '48g' },
      nutrients_received: [
        { name: 'Omega-3', amount: 'High' },
        { name: 'Vitamin C', amount: '~80 mg' },
      ],
      nutrients_missing: [
        { name: 'Magnesium', importance: 'Supports muscle recovery and sleep.' },
      ],
      recommendations: [
        {
          nutrient: 'Magnesium',
          food_to_eat: 'Spinach or pumpkin seeds',
          reason: 'Helps close today’s magnesium gap.',
        },
      ],
      overall_quality_score: 82,
      summary: 'Strong protein and omega-3 intake today.',
    }),
  };
});

vi.mock('../services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/authService')>();
  return {
    ...actual,
    canPerformAction: vi.fn().mockResolvedValue({
      allowed: true,
      limit: 3,
      current: 0,
      tier: 'FREE',
    }),
    incrementUsage: vi.fn().mockResolvedValue(undefined),
  };
});

describe('Nutrient Log Fixes, Meal Photo Capture & Mobile Contrast Polish', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('normalizeDayAnalysis rescues legacy string-array AI payloads so Deficiency Warnings and Nutrients never render blank', () => {
    const normalized = normalizeDayAnalysis({
      calories_total_approx: 1200,
      macro_breakdown: { protein: '50g', carbs: '120g', fats: '40g' },
      nutrients_received: ['Vitamin C', 'Iron', { nutrient: 'Fiber', level: '18g' }],
      nutrients_missing: ['Vitamin D', 'Potassium'],
      recommendations: ['Salmon or fortified eggs', 'Bananas or avocado'],
      overall_quality_score: 71,
      summary: 'Good start.',
    });

    expect(normalized.nutrients_received).toEqual([
      { name: 'Vitamin C', amount: '' },
      { name: 'Iron', amount: '' },
      { name: 'Fiber', amount: '18g' },
    ]);
    expect(normalized.recommendations[0]).toEqual({
      nutrient: 'Vitamin D',
      food_to_eat: 'Salmon or fortified eggs',
      reason: '',
    });
    expect(normalized.recommendations[1]).toEqual({
      nutrient: 'Potassium',
      food_to_eat: 'Bananas or avocado',
      reason: '',
    });
  });

  it('renders clear Deficiency Warnings with nutrient names, Nutrients You Got Today without empty (), and supports meal photo capture', async () => {
    const today = new Date().toISOString().split('T')[0];
    // Pre-populate a legacy broken analysis in localStorage to verify graceful rendering
    localStorage.setItem(
      'fci_food_log',
      JSON.stringify({
        [today]: {
          date: today,
          breakfast: 'Oatmeal with blueberries',
          lunch: '',
          dinner: '',
          snack: '',
          waterIntake: 4,
          analysis: {
            calories_total_approx: 350,
            macro_breakdown: { protein: '12g', carbs: '58g', fats: '7g' },
            nutrients_received: ['Fiber', 'Antioxidants'],
            nutrients_missing: ['Vitamin D', 'Magnesium'],
            recommendations: ['Fortified eggs', 'Pumpkin seeds'],
            overall_quality_score: 68,
            summary: 'Light breakfast logged so far.',
          },
        },
      })
    );

    render(<NutrientLogTab onShowSubscription={vi.fn()} />);

    // Clear named deficiency warnings & human-friendly nutrients heading
    expect(await screen.findByText(/low in: vitamin d/i)).toBeInTheDocument();
    expect(screen.getByText(/low in: magnesium/i)).toBeInTheDocument();
    expect(screen.getByText(/try eating: fortified eggs/i)).toBeInTheDocument();
    expect(screen.getByText(/nutrients you got today/i)).toBeInTheDocument();
    expect(screen.getByText('Fiber')).toBeInTheDocument();
    expect(screen.queryByText(/bio-assets acquired/i)).not.toBeInTheDocument();
    expect(screen.queryByText('()')).not.toBeInTheDocument();

    // Test snapping/uploading a lunch photo
    const lunchFileInput = screen.getByLabelText(/upload lunch photo/i) as HTMLInputElement;
    const mockPhoto = new File(['fake-jpeg-bytes'], 'lunch.jpg', { type: 'image/jpeg' });
    fireEvent.change(lunchFileInput, { target: { files: [mockPhoto] } });

    await waitFor(
      () => {
        expect(
          screen.getByDisplayValue(/grilled salmon fillet \(6 oz\), steamed broccoli, brown rice/i)
        ).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
    expect(screen.getByText(/meal photo identified and added/i)).toBeInTheDocument();
  });

  it('meets WCAG 2 AA contrast classes on Navigation/AdBanner and prevents mobile header wrapping in App.tsx', () => {
    const navSrc = readFileSync(resolve(process.cwd(), 'components/Navigation.tsx'), 'utf8');
    expect(navSrc).not.toContain('text-slate-500');
    expect(navSrc).toContain('text-slate-400');

    const adSrc = readFileSync(resolve(process.cwd(), 'components/AdBanner.tsx'), 'utf8');
    expect(adSrc).not.toMatch(/(?<![:\w-])bg-emerald-600/);
    expect(adSrc).toContain('bg-emerald-700');
    expect(adSrc).not.toContain('text-slate-500');

    const appSrc = readFileSync(resolve(process.cwd(), 'App.tsx'), 'utf8');
    expect(appSrc).toContain('Health-In-Check');
    expect(appSrc).toContain('whitespace-nowrap');
  });
});
