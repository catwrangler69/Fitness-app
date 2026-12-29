import type { Profile, Sex } from './types';

/**
 * Safety rules. These are starting values from common guidance. The design plan asks for a
 * certified coach and a registered dietitian to review them before public launch.
 */
export const MIN_AGE = 18;
export const MIN_CALORIES: Record<Sex, number> = { female: 1200, male: 1500 };
export const DEFAULT_DEFICIT = 300;
export const MAX_DEFICIT = 500;
/** Fastest weight loss allowed, as a share of body weight per week. */
export const MAX_WEEKLY_LOSS = 0.005;
export const KCAL_PER_KG = 7700;
export const MIN_BMI_FOR_LOSS = 18.5;

export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;

/** Why weight-loss targets are off, or null when they are allowed. */
export function lossBlockedReason(p: Profile, weightKg: number): string | null {
  if (p.age < MIN_AGE) return 'Weight-loss targets are for adults only.';
  if (p.screening.pregnant) return 'Weight-loss targets are off during pregnancy and breastfeeding. Ask your clinician how much to eat.';
  if (p.screening.eatingConcern) return 'Weight-loss targets are off because of your health check. A doctor or dietitian can help with food goals.';
  if (bmi(weightKg, p.heightCm) < MIN_BMI_FOR_LOSS) return 'Weight-loss targets are off because your weight is already low for your height.';
  return null;
}

/** Largest daily deficit that stays inside the weekly loss limit. */
export const maxDeficitByRate = (weightKg: number) => (weightKg * MAX_WEEKLY_LOSS * KCAL_PER_KG) / 7;

export function calorieDeficit(p: Profile, weightKg: number): number {
  const wantsLoss = p.trimWeight || p.goal === 'loseWeight';
  if (!wantsLoss || lossBlockedReason(p, weightKg)) return 0;
  return Math.round(Math.min(DEFAULT_DEFICIT, MAX_DEFICIT, maxDeficitByRate(weightKg)));
}

/**
 * ok: follow the plan. easyOnly: very easy sessions with no progression until a doctor clears you.
 * stop: no training until a doctor clears you.
 */
export type Clearance = 'ok' | 'easyOnly' | 'stop';

export function clearance(p: Profile): Clearance {
  if (p.doctorCleared) return 'ok';
  const s = p.screening;
  if (s.chestPain || s.dizziness) return 'stop';
  if (s.heart || s.bloodPressureMeds || s.jointProblem || s.doctorLimit || s.pregnant) return 'easyOnly';
  return 'ok';
}

export const DISCLAIMER = 'This app does not give medical advice. Check with a doctor before starting or changing exercise or diet.';
