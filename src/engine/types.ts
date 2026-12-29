export type Sport = 'cycling' | 'lifting' | 'running';
export type Goal = 'ride20' | 'run5k' | 'stronger' | 'loseWeight';
export type Sex = 'female' | 'male';
export type Activity = 'sitting' | 'onFeet' | 'physical';
export type Equipment = 'gym' | 'dumbbells' | 'bodyweight';
export type Diet = 'any' | 'vegetarian' | 'vegan';
export type Allergen = 'dairy' | 'eggs' | 'peanuts' | 'treeNuts' | 'gluten' | 'soy' | 'fish' | 'shellfish';
export type Tone = 'encouraging' | 'tough' | 'numbers';
export type PainArea = 'lower' | 'upper' | 'chest';

export interface Screening {
  heart: boolean;
  chestPain: boolean;
  dizziness: boolean;
  bloodPressureMeds: boolean;
  jointProblem: boolean;
  doctorLimit: boolean;
  pregnant: boolean;
  eatingConcern: boolean;
}

export interface Profile {
  sports: Sport[];
  goal: Goal;
  /** Date the user wants to reach the goal, or null. */
  targetDate: string | null;
  experience: 'new' | 'some';
  /** Weekdays available, 0 = Monday. */
  days: number[];
  minutesPerSession: number;
  equipment: Equipment;
  units: 'imperial' | 'metric';
  heightCm: number;
  weightKg: number;
  age: number;
  sex: Sex;
  activity: Activity;
  trimWeight: boolean;
  diet: Diet;
  allergies: Allergen[];
  screening: Screening;
  doctorCleared: boolean;
  tone: Tone;
  startDate: string;
}

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Session {
  id: string;
  sport: Sport;
  date: string;
  title: string;
  minutes: number;
  /** Cycling only. */
  miles?: number;
  climbFt?: number;
  heartRate?: [number, number];
  /** Running only: index in RUN_STAGES. */
  stage?: number;
  steps: { title: string; note: string; moveId?: string }[];
  why: string;
  lighterWeek: boolean;
}

export interface LiftResult {
  moveId: string;
  weightKg: number;
  solid: boolean;
}

export interface SessionResult {
  status: 'done' | 'skipped';
  sport: Sport;
  /** The day it was done, or the day the skip was recorded. */
  date: string;
  minutes?: number;
  miles?: number;
  /** Running only: the stage of the session that was done, copied from the session. */
  stage?: number;
  avgHr?: number;
  avgWatts?: number;
  lifts?: LiftResult[];
}

export interface CheckIn {
  sleep?: 'good' | 'okay' | 'poor';
  body?: 'fresh' | 'sore' | 'pain';
  /** Pain was reported this day. Stays set when `body` is answered again later. */
  hurt?: boolean;
}

export interface PainPause {
  area: PainArea;
  since: string;
}
