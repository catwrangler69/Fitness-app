import { ACTIVITY_FACTOR, restingEnergy, workoutCalories, type WorkoutEffort } from './burn';
import { MIN_CALORIES, calorieDeficit } from './safety';
import type { Macros, Profile } from './types';

export type Load = 'rest' | 'light' | 'moderate' | 'heavy';

export const PROTEIN_PER_KG = 1.8;
export const CARBS_PER_KG: Record<Load, number> = { rest: 3, light: 4.3, moderate: 5.5, heavy: 7 };
const MAX_CARBS_PER_KG = 10;
const MIN_FAT_PER_KG = 0.7;
const MIN_FAT_SHARE = 0.2;
const MAX_FAT_SHARE = 0.35;
/** Gram targets for very heavy people are based on the weight at this BMI, so they stay sensible. */
const REFERENCE_BMI_CAP = 30;

const to5 = (n: number) => Math.round(n / 5) * 5;
const up5 = (n: number) => Math.ceil(n / 5) * 5;

export function dayLoad(workouts: WorkoutEffort[]): Load {
  const minutes = workouts.reduce((a, w) => a + w.minutes, 0);
  if (minutes <= 0) return 'rest';
  if (minutes > 150) return 'heavy';
  if (minutes > 75) return 'moderate';
  return 'light';
}

export interface DayTargets extends Macros {
  resting: number;
  dailyBurn: number;
  workoutBurn: number;
  deficit: number;
  floor: number;
  load: Load;
  why: string;
}

export function dayTargets(p: Profile, weightKg: number, workouts: WorkoutEffort[]): DayTargets {
  const resting = restingEnergy(weightKg, p.heightCm, p.age, p.sex);
  const dailyBurn = resting * ACTIVITY_FACTOR[p.activity];
  const workoutBurn = workouts.reduce((a, w) => a + workoutCalories(w, weightKg, p.age, p.sex), 0);
  const deficit = calorieDeficit(p, weightKg);
  // Never set a target below the sex minimum or below resting energy.
  const floor = Math.max(MIN_CALORIES[p.sex], Math.round(resting));
  const goalKcal = Math.max(floor, dailyBurn + workoutBurn - deficit);
  const load = dayLoad(workouts);

  const refKg = Math.min(weightKg, REFERENCE_BMI_CAP * (p.heightCm / 100) ** 2);
  const protein = to5(PROTEIN_PER_KG * refKg);
  let carbs = to5(CARBS_PER_KG[load] * refKg);
  const minFat = Math.max(MIN_FAT_PER_KG * refKg, (MIN_FAT_SHARE * goalKcal) / 9);
  let fat = (goalKcal - protein * 4 - carbs * 4) / 9;

  const maxFat = (MAX_FAT_SHARE * goalKcal) / 9;
  if (fat > maxFat) {
    // Big training days: put the extra into carbs before fat.
    carbs = Math.min(to5(MAX_CARBS_PER_KG * refKg), to5((goalKcal - protein * 4 - maxFat * 9) / 4));
    fat = (goalKcal - protein * 4 - carbs * 4) / 9;
  }
  if (fat < minFat) {
    fat = minFat;
    carbs = Math.max(0, to5((goalKcal - protein * 4 - fat * 9) / 4));
  }
  fat = to5(fat);
  // Rounding must not take the total under the floor.
  let kcal = protein * 4 + carbs * 4 + fat * 9;
  if (kcal < floor) {
    carbs += up5((floor - kcal) / 4);
    kcal = protein * 4 + carbs * 4 + fat * 9;
  }

  const why =
    workoutBurn > 0
      ? `Your training adds about ${workoutBurn} calories today${deficit ? `, minus ${deficit} to trim weight slowly` : ''}.`
      : `No training burn today${deficit ? `, minus ${deficit} to trim weight slowly` : ''}.`;

  return { kcal, protein, carbs, fat, resting: Math.round(resting), dailyBurn: Math.round(dailyBurn), workoutBurn, deficit, floor, load, why };
}
