import type { Allergen, Goal, Profile, Screening, Sport } from '../../src/engine/types';

/** Small seeded generator, so the same 100 people appear on every run. */
export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: (p: number) => next() < p,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <V,>(list: readonly V[]): V => list[Math.floor(next() * list.length)],
  };
}
export type Random = ReturnType<typeof random>;

export interface Person {
  id: number;
  profile: Profile;
  /** How reliably they do planned workouts, 0 to 1. */
  adherence: number;
  /** How much they eat compared with the target. */
  appetite: number;
  logsFood: number;
  painChance: number;
}

const SPORT_SETS: Sport[][] = [
  ['cycling'], ['running'], ['lifting'],
  ['cycling', 'lifting'], ['running', 'lifting'], ['cycling', 'running'],
  ['cycling', 'lifting', 'running'],
];
const ALLERGENS: Allergen[] = ['dairy', 'eggs', 'peanuts', 'treeNuts', 'gluten', 'soy', 'fish', 'shellfish'];

export function makePerson(id: number, startDate: string): Person {
  const r = random(id * 7919 + 17);
  const sports = SPORT_SETS[id % SPORT_SETS.length];
  const experience = r.pick(['new', 'some', 'regular'] as const);
  const goals: Goal[] = ['loseWeight', 'fitness'];
  if (sports.includes('cycling')) goals.push(...({ new: ['ride20'], some: ['ride20', 'ride50'], regular: ['ride50'] } as const)[experience]);
  if (sports.includes('running')) goals.push(...({ new: ['run5k'], some: ['run5k', 'run10k'], regular: ['run10k'] } as const)[experience]);
  const rideMiles = r.pick([8, 15, 20, 30, 45]);
  const rideMinutes = Math.round((rideMiles / r.pick([11, 13, 15, 17])) * 60);
  const current = {
    ...(sports.includes('cycling') && { rideMiles, mph: rideMiles / (rideMinutes / 60), ridesPerWeek: r.int(1, 7) }),
    ...(sports.includes('running') && { runMinutes: r.pick([20, 30, 45, 60]), runsPerWeek: r.int(1, 6) }),
  };
  if (sports.includes('lifting')) goals.push('stronger');
  const sex = id % 2 ? 'female' : 'male';
  const dayCount = r.int(1, 7);
  const days = [0, 1, 2, 3, 4, 5, 6].sort(() => r.next() - 0.5).slice(0, dayCount).sort((a, b) => a - b);
  const flag = (p: number) => r.chance(p);
  const screening: Screening = {
    heart: flag(0.05), chestPain: flag(0.03), dizziness: flag(0.03), bloodPressureMeds: flag(0.08),
    jointProblem: flag(0.08), doctorLimit: flag(0.03), pregnant: sex === 'female' && flag(0.08), eatingConcern: flag(0.08),
  };
  const heightCm = sex === 'female' ? r.int(148, 185) : r.int(160, 203);
  const bmi = r.pick([17.5, 20, 22, 25, 27, 30, 34, 39]);
  const goal = r.pick(goals);
  return {
    id,
    adherence: r.pick([0.2, 0.5, 0.7, 0.9, 1]),
    appetite: r.pick([0.7, 0.9, 1, 1.05, 1.25]),
    logsFood: r.pick([0.4, 0.8, 1]),
    painChance: r.pick([0, 0, 0.01, 0.04]),
    profile: {
      sports, goal, targetDate: null, experience, current: experience === 'regular' ? current : undefined, days,
      minutesPerSession: r.pick([30, 45, 60, 90, 120, 180]), equipment: r.pick(['gym', 'dumbbells', 'bodyweight']),
      units: r.pick(['imperial', 'imperial', 'metric']), heightCm,
      weightKg: Math.max(38, Math.round(bmi * (heightCm / 100) ** 2)), age: r.int(18, 78), sex,
      activity: r.pick(['sitting', 'sitting', 'onFeet', 'physical']),
      trimWeight: goal === 'loseWeight' || r.chance(0.3), diet: r.pick(['any', 'any', 'any', 'vegetarian', 'vegan']),
      allergies: ALLERGENS.filter(() => r.chance(0.1)), screening, doctorCleared: false,
      tone: r.pick(['encouraging', 'tough', 'numbers']), startDate,
    },
  };
}
