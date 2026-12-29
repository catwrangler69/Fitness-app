import { ACTIVITY_FACTOR, restingEnergy, workoutCalories, type WorkoutEffort } from './burn';
import { MIN_CALORIES, calorieDeficit, maxDeficitByRate } from './safety';
import type { Macros, Profile } from './types';

export type Load = 'rest' | 'light' | 'moderate' | 'heavy';

export const PROTEIN_PER_KG = 1.8;
export const CARBS_PER_KG: Record<Load, number> = { rest: 3, light: 4.3, moderate: 5.5, heavy: 7 };
/** Allowed range for each load, from the design plan. */
const CARB_BAND: Record<Load, [number, number]> = { rest: [3, 5], light: [3, 5], moderate: [5, 7], heavy: [6, 10] };
const MIN_PROTEIN_PER_KG = 1.6;
/** Most workout calories credited in one day, as a multiple of resting energy. Guards against mistyped times. */
const MAX_WORKOUT_SHARE = 2.5;
const MIN_FAT_PER_KG = 0.7;
const MIN_FAT_SHARE = 0.2;
const MAX_FAT_SHARE = 0.35;
/** Gram targets for very heavy people are based on the weight at this BMI, so they stay sensible. */
const REFERENCE_BMI_CAP = 30;

const to5 = (n: number) => Math.round(n / 5) * 5;
const down5 = (n: number) => Math.floor(n / 5) * 5;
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
  // Heart medicine lowers heart rate, so those readings would underestimate the work.
  const trusted = p.screening.bloodPressureMeds ? workouts.map((w) => ({ ...w, avgHr: undefined })) : workouts;
  const workoutBurn = Math.min(
    trusted.reduce((a, w) => a + workoutCalories(w, weightKg, p.age, p.sex), 0),
    Math.round(resting * MAX_WORKOUT_SHARE),
  );
  const burn = dailyBurn + workoutBurn;
  const wanted = calorieDeficit(p, weightKg);
  // Never set a target below the sex minimum or below resting energy.
  const floor = Math.max(MIN_CALORIES[p.sex], Math.round(resting));
  let goalKcal = Math.max(floor, burn - wanted);
  const load = dayLoad(workouts);

  const refKg = Math.min(weightKg, REFERENCE_BMI_CAP * (p.heightCm / 100) ** 2);
  const [minCarbs, maxCarbs] = [up5(CARB_BAND[load][0] * refKg), down5(CARB_BAND[load][1] * refKg)];
  let protein = to5(PROTEIN_PER_KG * refKg);
  let carbs = to5(CARBS_PER_KG[load] * refKg);
  const restOf = () => (goalKcal - protein * 4 - carbs * 4) / 9;
  let fat = restOf();

  const maxFat = (MAX_FAT_SHARE * goalKcal) / 9;
  if (fat > maxFat) {
    // Put the extra into carbs before fat, up to the top of the range for this load.
    carbs = Math.max(carbs, Math.min(maxCarbs, to5((goalKcal - protein * 4 - maxFat * 9) / 4)));
    fat = restOf();
  }
  const minFat = () => up5(Math.max(MIN_FAT_PER_KG * refKg, (MIN_FAT_SHARE * goalKcal) / 9));
  if (fat < minFat()) {
    fat = minFat();
    const room = () => to5((goalKcal - protein * 4 - fat * 9) / 4);
    carbs = room();
    if (carbs < minCarbs) {
      // Fuel the training: first less protein within its range, then a smaller deficit.
      protein = up5(MIN_PROTEIN_PER_KG * refKg);
      const base = protein * 4 + minCarbs * 4;
      const fuelFat = up5(Math.max(MIN_FAT_PER_KG * refKg, (base * MIN_FAT_SHARE) / (1 - MIN_FAT_SHARE) / 9));
      goalKcal = Math.max(goalKcal, Math.min(burn, base + fuelFat * 9));
      fat = minFat();
      goalKcal = Math.max(goalKcal, Math.min(burn, base + fat * 9));
      carbs = Math.max(0, room());
    }
  }
  fat = to5(fat);
  // Rounding must not take the total under the floor or past the weekly loss limit.
  const least = Math.max(floor, wanted ? burn - maxDeficitByRate(weightKg) : 0);
  let kcal = protein * 4 + carbs * 4 + fat * 9;
  if (kcal < least) {
    const extra = up5((least - kcal) / 4);
    if (carbs + extra <= maxCarbs) carbs += extra;
    else fat += up5((least - kcal) / 9);
    kcal = protein * 4 + carbs * 4 + fat * 9;
  }

  // Say the deficit that is really in the target, which can be smaller than the one wanted.
  const deficit = Math.min(wanted, Math.max(0, Math.round(burn - goalKcal)));
  const trim = deficit ? `, minus ${deficit} to trim weight slowly` : '';
  const held = burn - wanted < floor ? ` Held at ${floor}, the lowest this app will set for you.` : '';
  const why = `${workoutBurn > 0 ? `Your training adds about ${workoutBurn} calories today` : 'No training burn today'}${trim}.${held}`;

  return { kcal, protein, carbs, fat, resting: Math.round(resting), dailyBurn: Math.round(dailyBurn), workoutBurn, deficit, floor, load, why };
}
