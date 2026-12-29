import { describe, expect, it } from 'vitest';
import { restingEnergy, workoutCalories } from '../src/engine/burn';
import { addDays, weekStart, weekday } from '../src/engine/dates';
import { dayView } from '../src/engine/day';
import { allowedIdea, suggestMeals, total } from '../src/engine/food';
import { dayTargets } from '../src/engine/nutrition';
import { MAX_DEFICIT, calorieDeficit, clearance, lossBlockedReason } from '../src/engine/safety';
import { adjustForToday, progressSteps, weekPlan, weekTemplate, type Records } from '../src/engine/schedule';
import { RUN_STAGES, buildSession, nextWeight, rideMiles } from '../src/engine/training';
import type { Profile, Screening, Sport } from '../src/engine/types';
import { KG_PER_LB } from '../src/engine/units';
import { MEAL_IDEAS } from '../src/data/meals';

const clear: Screening = {
  heart: false, chestPain: false, dizziness: false, bloodPressureMeds: false,
  jointProblem: false, doctorLimit: false, pregnant: false, eatingConcern: false,
};

/** The design plan's example rider. 2026-12-29 is a Tuesday. */
const rider: Profile = {
  sports: ['cycling', 'lifting'], goal: 'ride20', targetDate: null, experience: 'new',
  days: [1, 3, 5], minutesPerSession: 120, equipment: 'dumbbells', units: 'imperial',
  heightCm: 180, weightKg: 80, age: 35, sex: 'male', activity: 'sitting', trimWeight: true,
  diet: 'any', allergies: [], screening: clear, doctorCleared: false, tone: 'encouraging', startDate: '2026-12-29',
};
const empty = (): Records => ({ results: {}, moves: {}, checkIns: {}, pain: null });

describe('energy', () => {
  it('matches the plan example for resting energy', () => {
    expect(restingEnergy(80, 180, 35, 'male')).toBe(1755);
  });
  it('matches the plan example for a ride day', () => {
    const t = dayTargets(rider, 80, [{ sport: 'cycling', minutes: 55 }]);
    expect([t.kcal, t.protein, t.carbs, t.fat]).toEqual([2590, 145, 345, 70]);
  });
  it('prefers power, then heart rate, then an estimate', () => {
    const base = { sport: 'cycling' as Sport, minutes: 60 };
    expect(workoutCalories({ ...base, avgWatts: 150, avgHr: 130 }, 80, 35, 'male')).toBe(460);
    expect(workoutCalories({ ...base, avgHr: 130 }, 80, 35, 'male')).toBeGreaterThan(500);
    expect(workoutCalories(base, 80, 35, 'male')).toBe(464);
  });
});

describe('safety rules', () => {
  it('turns weight loss off for minors, pregnancy, eating concerns and low weight', () => {
    expect(calorieDeficit({ ...rider, age: 17 }, 80)).toBe(0);
    expect(calorieDeficit({ ...rider, screening: { ...clear, pregnant: true } }, 80)).toBe(0);
    expect(calorieDeficit({ ...rider, screening: { ...clear, eatingConcern: true } }, 80)).toBe(0);
    expect(calorieDeficit(rider, 58)).toBe(0);
    expect(lossBlockedReason(rider, 80)).toBeNull();
  });
  it('never exceeds the deficit cap or goes under the calorie floor, across many bodies', () => {
    for (const sex of ['female', 'male'] as const)
      for (const kg of [40, 50, 65, 80, 100, 130, 180])
        for (const cm of [145, 165, 180, 200])
          for (const age of [18, 35, 60, 85])
            for (const minutes of [0, 55, 200]) {
              const p = { ...rider, sex, heightCm: cm, age };
              const t = dayTargets(p, kg, minutes ? [{ sport: 'cycling', minutes }] : []);
              expect(t.deficit).toBeLessThanOrEqual(MAX_DEFICIT);
              expect(t.deficit).toBeLessThanOrEqual(Math.round((kg * 0.005 * 7700) / 7));
              expect(t.kcal).toBeGreaterThanOrEqual(sex === 'male' ? 1500 : 1200);
              expect(t.kcal).toBeGreaterThanOrEqual(t.resting);
              expect(t.carbs).toBeGreaterThan(0);
              expect(t.fat).toBeGreaterThanOrEqual(20);
              expect(t.kcal).toBe(t.protein * 4 + t.carbs * 4 + t.fat * 9);
            }
  });
  it('holds training after screening until a doctor clears it', () => {
    const chest = { ...rider, screening: { ...clear, chestPain: true } };
    expect(clearance(chest)).toBe('stop');
    expect(dayView(chest, 80, empty(), '2026-12-29').session).toBeNull();
    expect(clearance({ ...chest, doctorCleared: true })).toBe('ok');
    const heart = { ...rider, screening: { ...clear, heart: true } };
    expect(clearance(heart)).toBe('easyOnly');
    const s = buildSession(heart, { id: 'x', sport: 'cycling', date: '2027-02-01', weekIndex: 4, progressSteps: 4 });
    expect(s.miles).toBe(10);
    expect(s.climbFt).toBe(0);
  });
});

describe('training progression', () => {
  it('never raises ride distance more than 10% per step and stops at the goal', () => {
    for (let i = 1; i < 20; i++) expect(rideMiles(rider, i) / rideMiles(rider, i - 1)).toBeLessThanOrEqual(1.1 + 1e-9);
    expect(rideMiles(rider, 30)).toBe(20);
  });
  it('limits weekly running jumps', () => {
    const sum = (i: number) => RUN_STAGES[i].runs.reduce((a, b) => a + b, 0);
    for (let i = 1; i < RUN_STAGES.length; i++) {
      expect(sum(i)).toBeGreaterThan(sum(i - 1));
      expect(sum(i) - sum(i - 1)).toBeLessThanOrEqual(Math.max(1, sum(i - 1) * 0.1) + 1e-9);
    }
  });
  it('makes every fourth week lighter and fits the time available', () => {
    const at = (weekIndex: number, p = rider) => buildSession(p, { id: 'x', sport: 'cycling', date: '2027-01-19', weekIndex, progressSteps: 3 });
    expect(at(3).miles!).toBeLessThan(at(2).miles!);
    expect(at(2, { ...rider, minutesPerSession: 30 }).minutes).toBeLessThanOrEqual(30);
  });
  it('only progresses after weeks that were actually done without pain', () => {
    const r = empty();
    expect(progressSteps(rider, r, 'cycling', '2027-01-11')).toBe(0);
    r.results.a = { status: 'done', sport: 'cycling', date: '2026-12-29', minutes: 55 };
    r.results.b = { status: 'skipped', sport: 'cycling', date: '2027-01-05' };
    expect(progressSteps(rider, r, 'cycling', '2027-01-11')).toBe(1);
    r.checkIns['2026-12-30'] = { body: 'pain' };
    expect(progressSteps(rider, r, 'cycling', '2027-01-11')).toBe(0);
  });
  it('raises a lift only when every rep was solid', () => {
    const lb = (n: number) => n * KG_PER_LB;
    expect(nextWeight('goblet-squat', { moveId: 'goblet-squat', weightKg: lb(25), solid: true }, 'imperial')).toBe(30);
    expect(nextWeight('db-bench', { moveId: 'db-bench', weightKg: lb(20), solid: false }, 'imperial')).toBe(20);
    expect(nextWeight('db-bench', { moveId: 'db-bench', weightKg: 10, solid: true }, 'metric')).toBe(11.25);
    expect(nextWeight('db-bench', undefined, 'imperial')).toBeNull();
  });
});

describe('schedule', () => {
  it('gives one session per day with rest between lifting or running days', () => {
    const sets: Sport[][] = [['cycling'], ['lifting'], ['running', 'lifting'], ['cycling', 'lifting', 'running']];
    for (let mask = 1; mask < 128; mask++) {
      const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d));
      for (const sports of sets) {
        const slots = weekTemplate({ ...rider, days, sports });
        expect(slots.length).toBeGreaterThan(0);
        expect(new Set(slots.map((s) => s.day)).size).toBe(slots.length);
        for (const s of slots) {
          expect(days).toContain(s.day);
          if (s.sport !== 'cycling')
            for (const o of slots)
              if (o !== s && o.sport === s.sport) expect(Math.min(Math.abs(o.day - s.day), 7 - Math.abs(o.day - s.day))).toBeGreaterThan(1);
        }
      }
    }
  });
  it('starts on the setup day with the goal sport', () => {
    const plan = weekPlan(rider, empty(), '2026-12-29', '2026-12-29');
    expect(plan[0]).toMatchObject({ sport: 'cycling', date: '2026-12-29', miles: 10, minutes: 55, climbFt: 400, heartRate: [120, 135] });
  });
  it('moves a missed session to a free training day and never stacks two', () => {
    const monday = '2027-01-04';
    for (let d = 0; d < 7; d++) {
      const today = addDays(monday, d);
      const plan = weekPlan({ ...rider, days: [0, 1, 2, 3, 4] }, empty(), today, today);
      const upcoming = plan.filter((s) => s.date >= today).map((s) => s.date);
      expect(new Set(upcoming).size).toBe(upcoming.length);
      for (const s of plan.filter((x) => x.movedFrom)) expect(weekStart(s.date)).toBe(monday);
    }
    const wed = weekPlan(rider, empty(), '2027-01-06', '2027-01-06');
    expect(wed.some((s) => s.movedFrom === '2027-01-05' && s.date > '2027-01-06' && rider.days.includes(weekday(s.date)))).toBe(false);
  });
  it('honours a manual move', () => {
    const r = empty();
    r.moves['2026-12-28:cycling:0'] = '2026-12-30';
    expect(dayView(rider, 80, r, '2026-12-29').session).toBeNull();
    expect(dayView(rider, 80, r, '2026-12-30').session?.sport).toBe('cycling');
  });
});

describe('today', () => {
  it('lets training set the food targets', () => {
    const planned = dayView(rider, 80, empty(), '2026-12-29');
    expect(planned.targets.kcal).toBe(2590);
    const r = empty();
    r.results['2026-12-28:cycling:0'] = { status: 'skipped', sport: 'cycling', date: '2026-12-29' };
    expect(dayView(rider, 80, r, '2026-12-29').targets.kcal).toBeLessThan(planned.targets.kcal);
    r.results['2026-12-28:cycling:0'] = { status: 'done', sport: 'cycling', date: '2026-12-29', minutes: 110 };
    expect(dayView(rider, 80, r, '2026-12-29').targets.kcal).toBeGreaterThan(planned.targets.kcal);
  });
  it('shortens after a poor night', () => {
    const r = empty();
    r.checkIns['2026-12-29'] = { sleep: 'poor' };
    expect(dayView(rider, 80, r, '2026-12-29').session?.minutes).toBe(35);
  });
  it('pauses riding for leg pain and everything for chest pain', () => {
    const r = empty();
    r.pain = { area: 'lower', since: '2026-12-29' };
    expect(dayView(rider, 80, r, '2026-12-29').session).toBeNull();
    const lift = weekPlan(rider, r, '2026-12-31', '2026-12-29').find((s) => s.sport === 'lifting')!;
    const adjusted = adjustForToday(rider, r, lift).session!;
    expect(adjusted.steps.map((s) => s.moveId)).toEqual(['db-bench', 'db-row']);
    r.pain = { area: 'chest', since: '2026-12-29' };
    expect(adjustForToday(rider, r, lift).session).toBeNull();
  });
});

describe('food', () => {
  it('adds up servings', () => {
    expect(total([{ kcal: 105, protein: 1, carbs: 27, fat: 0, servings: 2 }]).kcal).toBe(210);
  });
  it('never suggests an allergen or a food outside the diet', () => {
    const left = { kcal: 2000, protein: 120, carbs: 200, fat: 60 };
    for (const idea of suggestMeals(MEAL_IDEAS, left, 'vegan', ['soy', 'peanuts'])) {
      expect(idea.diet).toBe('vegan');
      expect(idea.allergens).not.toContain('soy');
      expect(idea.allergens).not.toContain('peanuts');
    }
    expect(MEAL_IDEAS.filter((i) => allowedIdea(i, 'any', ['dairy'])).every((i) => !i.allergens.includes('dairy'))).toBe(true);
    expect(suggestMeals(MEAL_IDEAS, { ...left, kcal: 100 }, 'any', [])).toEqual([]);
  });
});
