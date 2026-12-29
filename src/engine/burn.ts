import type { Activity, Sex, Sport } from './types';

export const ACTIVITY_FACTOR: Record<Activity, number> = { sitting: 1.4, onFeet: 1.55, physical: 1.7 };

/** Metabolic equivalents for the easy efforts this app prescribes. */
export const MET: Record<Sport, number> = { cycling: 6.8, running: 7.0, lifting: 3.5 };

/** Mifflin-St Jeor. */
export function restingEnergy(kg: number, cm: number, age: number, sex: Sex): number {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export interface WorkoutEffort {
  sport: Sport;
  minutes: number;
  avgWatts?: number;
  avgHr?: number;
}

/**
 * Extra calories a workout burns on top of normal daily living.
 * Uses power first, then heart rate, then an estimate from the type of workout.
 */
export function workoutCalories(w: WorkoutEffort, kg: number, age: number, sex: Sex): number {
  if (w.minutes <= 0) return 0;
  const restingShare = kg * (w.minutes / 60); // 1 MET
  let net: number;
  if (w.sport === 'cycling' && w.avgWatts && w.avgWatts > 0) {
    // For cycling, kilojoules of work are close to calories burned.
    net = (w.avgWatts * w.minutes * 60) / 1000 - restingShare;
  } else if (w.avgHr && w.avgHr >= 90 && w.sport !== 'lifting') {
    // Keytel et al. (2005). Not reliable at low heart rates or for lifting.
    const perMinute =
      sex === 'male'
        ? (-55.0969 + 0.6309 * w.avgHr + 0.1988 * kg + 0.2017 * age) / 4.184
        : (-20.4022 + 0.4472 * w.avgHr - 0.1263 * kg + 0.074 * age) / 4.184;
    net = perMinute * w.minutes - restingShare;
  } else {
    net = (MET[w.sport] - 1) * restingShare;
  }
  return Math.max(0, Math.round(net));
}
