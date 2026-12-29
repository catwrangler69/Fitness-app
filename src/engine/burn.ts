import type { Activity, Sex, Sport } from './types';

export const ACTIVITY_FACTOR: Record<Activity, number> = { sitting: 1.4, onFeet: 1.55, physical: 1.7 };

/**
 * Metabolic equivalents for the easy efforts this app prescribes. 2024 Adult Compendium of Physical Activities:
 * cycling 10-11.9 mph (01020), jog/walk combination (12010), resistance training with several exercises (02054).
 */
export const MET: Record<Sport, number> = { cycling: 6.8, running: 6.0, lifting: 3.5 };
/** Readings outside this range of effort are treated as typing or sensor errors. */
const MIN_READING_MET = 3;
const MAX_READING_MET = 12;

/** Mifflin-St Jeor. */
export function restingEnergy(kg: number, cm: number, age: number, sex: Sex): number {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export interface WorkoutEffort {
  sport: Sport;
  minutes: number;
  miles?: number;
  avgWatts?: number;
  avgHr?: number;
}

/**
 * Extra calories a workout burns on top of normal daily living.
 * Uses power first, then heart rate, then an estimate from the type of workout.
 */
export function workoutCalories(w: WorkoutEffort, kg: number, age: number, sex: Sex): number {
  if (!(w.minutes > 0)) return 0;
  const restingShare = kg * (w.minutes / 60); // 1 MET
  let gross: number;
  if (w.sport === 'cycling' && w.avgWatts && w.avgWatts > 0) {
    // For cycling, kilojoules of work are close to calories burned.
    gross = (w.avgWatts * w.minutes * 60) / 1000;
  } else if (w.avgHr && w.avgHr >= 90 && w.sport !== 'lifting') {
    // Keytel et al. (2005), from people of 47-120 kg at 57-90% of maximum heart rate.
    // Not reliable at low heart rates or for lifting.
    const hr = Math.min(w.avgHr, 220 - age);
    const perMinute =
      sex === 'male'
        ? (-55.0969 + 0.6309 * hr + 0.1988 * kg + 0.2017 * age) / 4.184
        : (-20.4022 + 0.4472 * hr - 0.1263 * kg + 0.074 * age) / 4.184;
    gross = Math.max(MIN_READING_MET * restingShare, perMinute * w.minutes);
  } else {
    // The Compendium lists 8.0 for 12-13.9 mph and more above that. Faster rides stay at 8, because group
    // riding and downhills make speed overstate effort. Power or heart rate gives a better number.
    const fast = w.sport === 'cycling' && !!w.miles && w.miles / (w.minutes / 60) >= 12;
    gross = (fast ? 8 : MET[w.sport]) * restingShare;
  }
  return Math.max(0, Math.round(Math.min(gross, MAX_READING_MET * restingShare) - restingShare));
}
