import { describe, expect, it } from 'vitest';
import { restingEnergy, workoutCalories, type WorkoutEffort } from '../src/engine/burn';
import { addDays, daysBetween, toISO, weekStart, weekday } from '../src/engine/dates';
import { dayView } from '../src/engine/day';
import { fitnessScore } from '../src/engine/fitness';
import { allowedIdea, suggestMeals, total } from '../src/engine/food';
import { dayTargets } from '../src/engine/nutrition';
import { MAX_DEFICIT, calorieDeficit, clearance, lossBlockedReason } from '../src/engine/safety';
import { adjustForToday, liftSuggestion, moveOptions, progressSteps, weekPlan, weekTemplate, type PlannedSession, type Records } from '../src/engine/schedule';
import { RUN_STAGES, buildSession, nextWeight, rideMiles } from '../src/engine/training';
import type { Profile, Screening, Session, Sport } from '../src/engine/types';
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
    expect(adjusted.steps.map((s) => s.moveId)).toEqual(['db-bench']);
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

// ---------------------------------------------------------------------------
// Independent review: property tests over many bodies, settings and months.
// ---------------------------------------------------------------------------

const with_ = (p: Partial<Profile>): Profile => ({ ...rider, trimWeight: false, ...p });
const flag = (s: Partial<Screening>): Screening => ({ ...clear, ...s });
const MONDAY = '2027-01-04';
const random = (seed: number) => {
  let x = seed * 7919;
  return () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
};

interface Sim { p: Profile; r: Records; today: string }
/** Live one day at a time: do today's session exactly as shown when `trains` says so. */
function live(p: Profile, days: number, trains: (date: string, i: number) => boolean, hooks: { before?: (s: Sim) => void; after?: (s: Sim, did: PlannedSession | null) => void } = {}): Sim {
  const s: Sim = { p, r: empty(), today: p.startDate };
  for (let i = 0; i < days; i++) {
    hooks.before?.(s);
    const { session } = dayView(s.p, 80, s.r, s.today);
    let did: PlannedSession | null = null;
    if (session?.status === 'planned' && trains(s.today, i)) {
      s.r.results[session.id] = { status: 'done', sport: session.sport, date: s.today, minutes: session.minutes, miles: session.miles, stage: session.stage };
      did = session;
    }
    hooks.after?.(s, did);
    s.today = addDays(s.today, 1);
  }
  return s;
}
const runMinutes = (s: Session) => {
  const same = s.steps[1]?.title.match(/^Run ([\d.]+) min, walk/);
  if (same) return Number(same[1]) * Number(s.steps[1].note.match(/(\d+) times/)![1]);
  return (s.steps[1]?.title.match(/^Run ([\d., ]+) min/)?.[1] ?? '0').split(',').reduce((a, n) => a + Number(n), 0);
};
const amount = (s: Session) => (s.sport === 'running' ? runMinutes(s) : (s.miles ?? 0));
const only = (sport: Sport, o: Partial<Profile> = {}) =>
  with_({ sports: [sport], goal: sport === 'running' ? 'run5k' : 'ride20', startDate: MONDAY, ...o });

describe('review: food targets', () => {
  const bodies = function* () {
    for (const sex of ['female', 'male'] as const)
      for (const kg of [35, 45, 60, 80, 110, 160, 300])
        for (const heightCm of [120, 150, 170, 190, 230])
          for (const age of [18, 40, 70, 100])
            for (const activity of ['sitting', 'onFeet', 'physical'] as const)
              for (const trimWeight of [true, false]) yield { p: with_({ sex, heightCm, age, activity, trimWeight }), kg };
  };
  const workouts: WorkoutEffort[][] = [
    [], [{ sport: 'lifting', minutes: 35 }],
    ...[30, 55, 90, 160, 600].flatMap((minutes) => [
      [{ sport: 'cycling' as Sport, minutes }], [{ sport: 'running' as Sport, minutes, avgHr: 130 }],
      [{ sport: 'cycling' as Sport, minutes, avgHr: 250 }], [{ sport: 'cycling' as Sport, minutes, avgWatts: 2000 }],
    ]),
  ];
  it('keeps the floor, the loss rate, the macro bands and an honest reason for every allowed body', () => {
    const bands = { rest: [3, 5], light: [3, 5], moderate: [5, 7], heavy: [6, 10] };
    for (const { p, kg } of bodies())
      for (const w of workouts) {
        const t = dayTargets(p, kg, w);
        const ref = Math.min(kg, 30 * (p.heightCm / 100) ** 2);
        const burn = t.dailyBurn + t.workoutBurn;
        const checks = {
          floor: t.kcal >= t.floor && t.floor >= t.resting && t.floor >= (p.sex === 'male' ? 1500 : 1200),
          lossRate: burn - t.kcal <= (kg * 0.005 * 7700) / 7 + 1 && burn - t.kcal <= MAX_DEFICIT,
          protein: t.protein / ref >= 1.6 && t.protein / ref <= 2.2,
          carbsHigh: t.carbs / ref <= bands[t.load][1] + 0.01,
          // Carbs only fall under the band when eating to full maintenance still leaves no room for them.
          carbsLow: t.carbs / ref >= bands[t.load][0] - 0.01 || (t.deficit === 0 && t.kcal >= burn - 60),
          fat: t.fat >= 0.7 * ref - 0.01 && t.fat * 9 >= 0.2 * t.kcal - 25,
          honest: t.deficit === 0 || Math.abs(burn - t.kcal - t.deficit) <= 60,
          adds: t.kcal === t.protein * 4 + t.carbs * 4 + t.fat * 9,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
        if (failed.length) throw new Error(`${failed} ${JSON.stringify({ kg, cm: p.heightCm, age: p.age, sex: p.sex, act: p.activity, trim: p.trimWeight, w, t })}`);
      }
  });
  it('does not turn typing mistakes into huge food targets', () => {
    const base = { sport: 'cycling' as Sport, minutes: 60 };
    const top = 11 * 80; // 12 times resting effort for an hour, less the resting part
    expect(workoutCalories({ ...base, avgHr: 999 }, 80, 35, 'male')).toBeLessThanOrEqual(top);
    expect(workoutCalories({ ...base, avgWatts: 1500 }, 80, 35, 'male')).toBeLessThanOrEqual(top);
    expect(workoutCalories({ ...base, minutes: NaN }, 80, 35, 'male')).toBe(0);
    for (const minutes of [600, 60000]) expect(dayTargets(rider, 80, [{ sport: 'running', minutes, avgHr: 200 }]).kcal).toBeLessThan(7500);
  });
  it('does not under-feed heavy women because of the heart rate formula', () => {
    // Keytel subjects weighed 47-120 kg; outside that range the formula falls to zero.
    for (const kg of [100, 150, 220, 300])
      expect(workoutCalories({ sport: 'cycling', minutes: 60, avgHr: 110 }, kg, 40, 'female')).toBeGreaterThanOrEqual(2 * kg - 1);
  });
  it('ignores heart rate when medicine makes it misleading', () => {
    const p = with_({ screening: flag({ bloodPressureMeds: true }), doctorCleared: true });
    const w = { sport: 'cycling' as Sport, minutes: 60 };
    expect(dayTargets(p, 80, [{ ...w, avgHr: 95 }])).toEqual(dayTargets(p, 80, [w]));
    for (const sport of ['cycling', 'running'] as const) {
      const s = buildSession(p, { id: 'x', sport, date: MONDAY, weekIndex: 0, progressSteps: 0 });
      expect(s.heartRate).toBeUndefined();
      expect(JSON.stringify(s.steps)).not.toMatch(/heart rate/i);
    }
  });
  it('takes the workout out of the food target when training is stopped', () => {
    const rest = dayTargets(rider, 80, []).kcal;
    expect(dayView({ ...rider, screening: flag({ dizziness: true }) }, 80, empty(), '2026-12-29').targets.kcal).toBe(rest);
    for (const area of ['lower', 'chest'] as const)
      expect(dayView(rider, 80, { ...empty(), pain: { area, since: '2026-12-29' } }, '2026-12-29').targets.kcal).toBe(rest);
  });
});

describe('review: tone', () => {
  it('never changes a number', () => {
    for (let i = 0; i < 60; i++) {
      const date = addDays('2026-12-29', i);
      const views = (['encouraging', 'tough', 'numbers'] as const).map((tone) => dayView({ ...rider, tone }, 80, empty(), date));
      expect(views[1]).toEqual(views[0]);
      expect(views[2]).toEqual(views[0]);
    }
  });
});

describe('review: screening and pain', () => {
  const sports: Sport[] = ['cycling', 'running', 'lifting'];
  it('gives less than the normal plan until a doctor clears it, at any experience level', () => {
    for (const experience of ['new', 'some'] as const)
      for (const key of ['heart', 'bloodPressureMeds', 'jointProblem', 'doctorLimit', 'pregnant'] as const)
        for (const sport of sports) {
          const p = with_({ experience, sports: [sport], screening: flag({ [key]: true }) });
          const at = (q: Profile) => buildSession(q, { id: 'x', sport, date: MONDAY, weekIndex: 0, progressSteps: 6 });
          const held = at(p);
          if (sport === 'cycling') expect(held.miles).toBeLessThanOrEqual(10);
          if (sport === 'running') expect(JSON.stringify(held.steps)).not.toMatch(/Run \d/);
          if (held.heartRate) expect(held.heartRate[1]).toBeLessThan(at({ ...p, doctorCleared: true }).heartRate![1]);
        }
  });
  it('does not jump when the doctor clears someone after months of easy work', () => {
    for (const sport of ['cycling', 'running'] as const) {
      const p = only(sport, { screening: flag({ heart: true }) });
      const s = live(p, 7 * 10, () => true);
      const next = weekPlan({ ...p, doctorCleared: true }, s.r, s.today, s.today)[0];
      expect(amount(next)).toBeLessThanOrEqual(sport === 'cycling' ? 11 : 6);
    }
  });
  it('reduces or stops every session for every pain area, moved and future ones too', () => {
    for (const equipment of ['gym', 'dumbbells', 'bodyweight'] as const)
      for (const minutesPerSession of [30, 60, 120])
        for (const area of ['lower', 'upper', 'chest'] as const) {
          const p = with_({ equipment, minutesPerSession, sports, days: [0, 1, 2, 4, 5], startDate: MONDAY });
          const r: Records = { ...empty(), moves: { [`${MONDAY}:cycling:0`]: addDays(MONDAY, 3) } };
          for (const w of [0, 7])
            for (const s of weekPlan(p, r, addDays(MONDAY, w), MONDAY)) {
              const a = adjustForToday(p, { ...r, pain: { area, since: MONDAY } }, s);
              expect(a.notes.length).toBeGreaterThan(0);
              if (area === 'chest' || (area === 'lower' && s.sport !== 'lifting')) expect(a.session).toBeNull();
              else if (a.session) expect(a.session.minutes).toBeLessThan(s.minutes);
            }
        }
  });
  it('does not load a sore back or a sore shoulder with lifting', () => {
    const ids = (equipment: Profile['equipment'], area: 'lower' | 'upper') => {
      const p = with_({ equipment, sports: ['lifting'], startDate: MONDAY });
      const s = weekPlan(p, empty(), MONDAY, MONDAY)[0];
      return adjustForToday(p, { ...empty(), pain: { area, since: MONDAY } }, s).session?.steps.map((x) => x.moveId) ?? [];
    };
    // "Legs, hips or back" is one choice on screen, so rows stop too. A goblet squat hangs from the arms.
    expect(ids('dumbbells', 'lower')).toEqual(['db-bench']);
    expect(ids('gym', 'lower')).toEqual(['chest-press']);
    expect(ids('dumbbells', 'upper')).toEqual([]);
    expect(ids('gym', 'upper')).toEqual(['leg-press']);
  });
  it('makes every sport shorter after a poor night or when sore', () => {
    for (const sport of sports)
      for (const minutesPerSession of [30, 60])
        for (const c of [{ sleep: 'poor' }, { body: 'sore' }] as const)
          for (const week of [0, 21]) {
            const p = with_({ sports: [sport], minutesPerSession, startDate: MONDAY });
            const date = addDays(MONDAY, week + 1);
            const normal = dayView(p, 80, empty(), date).session!;
            const easy = dayView(p, 80, { ...empty(), checkIns: { [date]: c } }, date).session!;
            expect(easy.minutes).toBeLessThan(normal.minutes);
            if (sport === 'cycling') expect(easy.miles!).toBeLessThan(normal.miles!);
            expect(easy.climbFt ?? 0).toBe(0);
          }
  });
  it('eases back in the week after pain clears, and an unresolved pain never counts as progress', () => {
    const p = only('cycling');
    const s = live(p, 14, () => true);
    const next = () => weekPlan(p, s.r, s.today, s.today)[0];
    const normal = next();
    s.r.checkIns[addDays(s.today, -2)] = { body: 'pain' };
    expect(next().miles!).toBeLessThanOrEqual(normal.miles! * 0.8);
    expect(next().why).toMatch(/pain/);
    // Pain reported on day one and never cleared.
    s.r.checkIns = {};
    s.r.pain = { area: 'upper', since: MONDAY };
    expect(progressSteps(p, s.r, 'cycling', s.today)).toBe(0);
    // A later "fresh" answer on the same day must not erase the report.
    s.r.pain = null;
    s.r.checkIns[MONDAY] = { body: 'fresh', hurt: true };
    expect(progressSteps(p, s.r, 'cycling', s.today)).toBe(1);
  });
});

describe('review: progression', () => {
  const allowed = (sport: Sport, before: number) => (sport === 'running' ? Math.max(before + 1, before * 1.1) : Math.max(before + 0.5, before * 1.1)) + 1e-9;

  it('never plans more than 10% above the recent best, whatever is missed or changed in settings', () => {
    for (const sport of ['cycling', 'running'] as const)
      for (let seed = 1; seed <= 60; seed++) {
        const rnd = random(seed);
        const log: { date: string; n: number }[] = [];
        live(only(sport, { minutesPerSession: 30, startDate: addDays(MONDAY, seed % 7) }), 7 * 26, () => rnd() < 0.75, {
          before: (s) => {
            if (rnd() < 0.03) s.p = { ...s.p, minutesPerSession: [30, 45, 60, 90, 120][Math.floor(rnd() * 5)] };
            if (rnd() < 0.02) s.p = { ...s.p, days: [[1], [1, 3, 5], [0, 1, 2, 3, 4, 5, 6], [5, 6]][Math.floor(rnd() * 4)] };
            if (rnd() < 0.02) s.p = { ...s.p, experience: rnd() < 0.5 ? 'new' : 'some' };
            if (rnd() < 0.02) s.p = { ...s.p, goal: rnd() < 0.5 ? 'loseWeight' : 'ride20' };
          },
          after: (s, did) => {
            if (!did) return;
            expect(did.minutes).toBeLessThanOrEqual(s.p.minutesPerSession);
            const before = log.filter((l) => l.date < weekStart(s.today));
            if (before.length)
              expect(amount(did), `${sport} seed ${seed} ${s.today}`).toBeLessThanOrEqual(allowed(sport, Math.max(...before.slice(-12).map((l) => l.n))));
            log.push({ date: s.today, n: amount(did) });
          },
        });
      }
  }, 60_000);
  it('still reaches the goals when the work is done', () => {
    const best: Record<string, number[]> = { cycling: [], running: [] };
    for (const [sport, weeks] of [['cycling', 16], ['running', 34]] as const)
      live(only(sport), 7 * weeks, () => true, {
        after: (s, did) => {
          const w = Math.floor(daysBetween(MONDAY, s.today) / 7);
          if (did) best[sport][w] = Math.max(best[sport][w] ?? 0, amount(did));
        },
      });
    expect(best.cycling.slice(0, 5)).toEqual([10, 11, 12, 10, 13]);
    expect(Math.max(...best.cycling)).toBe(20);
    expect(Math.max(...best.running)).toBe(38);
  });
  it('starts again well below the old level after a long break, then builds up', () => {
    for (const sport of ['cycling', 'running'] as const)
      for (const off of [3, 4, 6, 10, 30]) {
        const s = live(only(sport), 7 * 14, () => true);
        const before = Math.max(...weekPlan(s.p, s.r, addDays(s.today, -7), s.today).map(amount));
        const back = addDays(s.today, off * 7);
        const plan = weekPlan(s.p, s.r, back, back);
        expect(Math.max(...plan.map(amount)) / before, `${sport} ${off} weeks`).toBeLessThanOrEqual(off >= 4 ? 0.5 : 0.8);
        expect(plan[0].why).toMatch(/weeks off/);
        if (off >= 4) expect(progressSteps(s.p, s.r, sport, weekStart(back))).toBeLessThan(progressSteps(s.p, s.r, sport, weekStart(s.today)) / 2);
        expect(amount(plan[0])).toBeGreaterThan(0);
        // The first session back does not unlock the old distance.
        s.r.results[plan[0].id] = { status: 'done', sport, date: plan[0].date, minutes: plan[0].minutes, miles: plan[0].miles, stage: plan[0].stage };
        const nextWeek = addDays(back, 7);
        expect(Math.max(...weekPlan(s.p, s.r, nextWeek, nextWeek).map(amount))).toBeLessThanOrEqual(allowed(sport, amount(plan[0])));
      }
  });
  it('starts a beginner lower too after six weeks off', () => {
    const s = live(only('cycling'), 7, () => true);
    const back = addDays(s.today, 35);
    expect(weekPlan(s.p, s.r, back, back)[0]).toMatchObject({ miles: 5, lighterWeek: false });
  });
  it('starts an added training day at the starting distance, not the long one', () => {
    const s = live(only('cycling', { days: [1] }), 7 * 12, () => true);
    const plan = weekPlan({ ...s.p, days: [1, 3, 5] }, s.r, s.today, s.today);
    expect(plan[0].miles!).toBeGreaterThan(14);
    expect(plan[1].miles!).toBeLessThanOrEqual(plan[0].miles! * 0.6);
  });
  it('follows what was ridden, not what was planned', () => {
    const p = only('cycling', { days: [1] });
    const ride = (week: number, miles: number | undefined, minutes: number) =>
      ({ [`${addDays(MONDAY, week * 7)}:cycling:0`]: { status: 'done' as const, sport: 'cycling' as Sport, date: addDays(MONDAY, week * 7 + 1), minutes, miles } });
    const week = (n: number, results: Records['results']) => weekPlan(p, { ...empty(), results }, addDays(MONDAY, n * 7), addDays(MONDAY, n * 7))[0].miles;
    expect(week(1, ride(0, 6.5, 35))).toBe(7);
    expect(week(2, { ...ride(0, 4, 25), ...ride(1, 4, 25) })).toBe(4.5);
    // One short ride after a poor night does not undo the week before it.
    expect(week(2, { ...ride(0, 10, 55), ...ride(1, 6.5, 35) })).toBe(10);
    // 16 km logged for a 10 mile ride is the same ride. Without a distance, minutes are used.
    expect(week(1, ride(0, 16 / 1.609344, 55))).toBe(11);
    expect(week(1, ride(0, undefined, 55))).toBe(11);
    expect(week(1, ride(0, undefined, 30))).toBe(6);
  });
  it('fits the time available for every sport, level and week', () => {
    for (const sport of ['cycling', 'running', 'lifting'] as const)
      for (const minutesPerSession of [30, 45, 60, 90, 120])
        for (const experience of ['new', 'some'] as const)
          for (let progress = 0; progress < 30; progress++)
            for (const weekIndex of [0, 3]) {
              const s = buildSession(with_({ minutesPerSession, experience }), { id: 'x', sport, date: MONDAY, weekIndex, progressSteps: progress });
              expect(s.minutes).toBeLessThanOrEqual(minutesPerSession);
              // Three sets of four moves take about 35 minutes.
              if (sport === 'lifting' && minutesPerSession < 35) expect(s.steps[0].note).toMatch(/^2 sets/);
            }
  });
  it('suggests lifting weights that respect breaks, pain and screening', () => {
    const p = with_({ sports: ['lifting'], units: 'metric', startDate: MONDAY });
    const r = empty();
    r.results.a = { status: 'done', sport: 'lifting', date: MONDAY, lifts: [{ moveId: 'goblet-squat', weightKg: 20, solid: true }] };
    const on = (n: number, q = p, rec = r) => liftSuggestion(q, rec, 'goblet-squat', addDays(MONDAY, n));
    expect(on(3)).toBe(22.5);
    expect(on(42)).toBe(10);
    expect(on(18)).toBe(15);
    expect(on(3, { ...p, screening: flag({ heart: true }) })).toBe(20);
    expect(on(3, p, { ...r, checkIns: { [addDays(MONDAY, 1)]: { body: 'pain' } } })).toBe(20);
    expect(liftSuggestion(p, r, 'db-bench', MONDAY)).toBeNull();
    // Small metric steps do not drift from rounding.
    expect(nextWeight('db-bench', { moveId: 'db-bench', weightKg: 11.25, solid: true }, 'metric')).toBe(12.5);
  });
});

describe('review: schedule', () => {
  const apart = (a: string, b: string) => Math.abs(daysBetween(a, b));
  const key = (monday: string, sport: Sport, n = 0) => `${monday}:${sport}:${n}`;

  it('holds its rules over months of random life: one a day, rest between same sports, training days only', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const rnd = random(seed);
      const pick = <V,>(list: V[]) => list[Math.floor(rnd() * list.length)];
      const done: { date: string; sport: Sport }[] = [];
      // Starts on every weekday, runs over New Year and both daylight saving changes.
      live(with_({ sports: ['running', 'lifting', 'cycling'].slice(0, 1 + (seed % 3)) as Sport[], goal: 'loseWeight', days: [0, 2, 4, 6], startDate: addDays('2026-10-19', seed % 7) }), 170, () => rnd() < 0.6, {
        before: (s) => {
          if (rnd() < 0.03) s.p = { ...s.p, days: pick([[0, 6], [1, 3, 5], [0, 1, 2, 3, 4, 5, 6], [5, 6], [2]]) };
          const plan = weekPlan(s.p, s.r, s.today, s.today).filter((e) => e.status === 'planned' && e.date >= s.today);
          if (plan.length && rnd() < 0.15)
            s.r.moves[pick(plan).id] = pick([0, 1, 2, 3, 4, 5, 6].map((d) => addDays(weekStart(s.today), d)).filter((d) => d >= s.today));
          if (plan.length && rnd() < 0.05) {
            const e = pick(plan);
            s.r.results[e.id] = { status: 'skipped', sport: e.sport, date: s.today };
          }
        },
        after: (s, did) => {
          if (did) {
            for (const d of done) {
              expect(d.date).not.toBe(s.today);
              if (did.sport !== 'cycling' && d.sport === did.sport) expect(apart(d.date, s.today), `seed ${seed} ${s.today}`).toBeGreaterThan(1);
            }
            done.push({ date: s.today, sport: did.sport });
          }
          const two = [...weekPlan(s.p, s.r, s.today, s.today), ...weekPlan(s.p, s.r, addDays(s.today, 7), s.today)];
          expect(new Set(two.map((e) => e.id)).size).toBe(two.length);
          const open = two.filter((e) => e.status === 'planned' && e.date >= s.today);
          expect(new Set(open.map((e) => e.date)).size).toBe(open.length);
          for (const e of open) {
            expect(s.p.days.includes(weekday(e.date)) || s.r.moves[e.id] === e.date).toBe(true);
            expect(weekStart(e.date)).toBe(e.id.slice(0, 10));
            if (e.sport !== 'cycling')
              for (const o of [...open.filter((x) => x !== e), ...done])
                if (o.sport === e.sport) expect(apart(o.date, e.date), `seed ${seed} ${s.today} ${e.id}`).toBeGreaterThan(1);
            for (const d of done) expect(d.date).not.toBe(e.date);
          }
        },
      });
    }
  }, 60_000);
  it('shows today’s workout when another session is skipped or done today', () => {
    const p = with_({ days: [0, 1, 3], startDate: MONDAY });
    const plan = weekPlan(p, empty(), MONDAY, MONDAY);
    const r = empty();
    const later = plan[2];
    r.results[later.id] = { status: 'skipped', sport: later.sport, date: MONDAY };
    expect(dayView(p, 80, r, MONDAY).session?.id).toBe(plan[0].id);
    // Doing Thursday's session today does not stack today's on top of it.
    r.results[later.id] = { status: 'done', sport: later.sport, date: MONDAY, minutes: 40 };
    const v = dayView(p, 80, r, MONDAY);
    expect(v.session?.id).toBe(later.id);
    expect(v.targets.workoutBurn).toBe(workoutCalories({ sport: later.sport, minutes: 40 }, 80, 35, 'male'));
  });
  it('counts a session done early from next week as today’s work', () => {
    const p = with_({ days: [0, 6], sports: ['cycling'], startDate: MONDAY });
    const sunday = addDays(MONDAY, 6);
    const r = empty();
    r.results[key(addDays(MONDAY, 7), 'cycling')] = { status: 'done', sport: 'cycling', date: sunday, minutes: 55 };
    expect(weekPlan(p, r, sunday, sunday).some((s) => s.status === 'planned' && s.date === sunday)).toBe(false);
  });
  it('keeps finished sessions when training days or sports change', () => {
    const p = with_({ days: [0, 1, 2, 3, 4, 5], startDate: MONDAY });
    const r = empty();
    for (const s of weekPlan(p, r, MONDAY, MONDAY)) r.results[s.id] = { status: 'done', sport: s.sport, date: s.date, minutes: 30 };
    const total = Object.keys(r.results).length;
    for (const change of [{ days: [1] }, { sports: ['running'] as Sport[], goal: 'run5k' as const }])
      expect(weekPlan({ ...p, ...change }, r, MONDAY, addDays(MONDAY, 5)).filter((s) => s.status === 'done').length).toBe(total);
  });
  it('gives a manual move the day it asked for and never stacks two on it', () => {
    const p = with_({ days: [0, 2, 4], sports: ['cycling', 'lifting'], startDate: MONDAY });
    const [first, second] = weekPlan(p, empty(), MONDAY, MONDAY);
    const plan = weekPlan(p, { ...empty(), moves: { [first.id]: second.date } }, MONDAY, MONDAY);
    expect(plan.find((s) => s.id === first.id)?.date).toBe(second.date);
    expect(new Set(plan.map((s) => s.date)).size).toBe(plan.length);
    // A move outside its own week is ignored.
    const out = weekPlan(p, { ...empty(), moves: { [first.id]: addDays(MONDAY, 9) } }, MONDAY, MONDAY);
    expect(out.find((s) => s.id === first.id)?.date).toBe(first.date);
  });
  it('offers only days that a move can really use', () => {
    const p = with_({ days: [0, 3], sports: ['lifting'], goal: 'stronger', startDate: MONDAY });
    const id = key(MONDAY, 'lifting');
    // Not Wednesday to Friday (next to Thursday's lifting), not Sunday (next to Monday's).
    const days = moveOptions(p, empty(), id, MONDAY);
    expect(days).toEqual([addDays(MONDAY, 1), addDays(MONDAY, 5)]);
    for (const d of days) expect(weekPlan(p, { ...empty(), moves: { [id]: d } }, MONDAY, MONDAY).find((s) => s.id === id)?.date).toBe(d);
  });
  it('counts days correctly over year ends, leap days and clock changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    let d = '2026-01-01';
    for (let i = 0; i < 1500; i++, d = addDays(d, 1)) {
      expect(weekday(addDays(d, 1))).toBe((weekday(d) + 1) % 7);
      expect(daysBetween(d, addDays(d, 7))).toBe(7);
      const [y, m, day] = d.split('-').map(Number);
      expect(toISO(new Date(y, m - 1, day, 0, 30))).toBe(d);
      expect(toISO(new Date(y, m - 1, day, 23, 30))).toBe(d);
    }
  });
});

describe('first week', () => {
  it('does not go back to full distance right after a shortened first ride', () => {
    const r = empty();
    const p = { ...rider, sports: ['cycling' as Sport], experience: 'some' as const };
    const [first] = weekPlan(p, r, '2026-12-29', '2026-12-29');
    r.results[first.id] = { status: 'done', sport: 'cycling', date: first.date, minutes: 35, miles: 6.5 };
    const next = weekPlan(p, r, '2026-12-30', '2026-12-30').find((s) => s.status === 'planned')!;
    expect(next.miles).toBeLessThanOrEqual(7);
  });
});

describe('people who already train', () => {
  /** Rides 20 miles in 80 minutes, every day. */
  const avid: Profile = {
    ...rider, sports: ['cycling'], goal: 'fitness', trimWeight: false, experience: 'regular',
    current: { rideMiles: 20, mph: 15, ridesPerWeek: 7 }, days: [0, 1, 2, 3, 4, 5, 6], minutesPerSession: 180, startDate: '2026-12-28',
  };
  it('starts from their usual riding, with one long ride, one tempo ride and a rest day', () => {
    const plan = weekPlan(avid, empty(), '2026-12-28', '2026-12-28');
    expect(plan).toHaveLength(6);
    expect(plan.every((s) => s.miles === 20 && s.minutes === 80)).toBe(true);
    expect(plan.filter((s) => s.title === 'Tempo ride')).toHaveLength(1);
    expect(plan.at(-1)!.title).toBe('Long ride');
    expect(weekday(plan.at(-1)!.date)).toBeGreaterThanOrEqual(5);
  });
  it('grows the long ride at most 10% a week, the others more slowly, and raises the fitness score', () => {
    const r = empty();
    const longs: number[] = [];
    for (let d = 0; d < 84; d++) {
      const today = addDays('2026-12-28', d);
      const s = weekPlan(avid, r, today, today).find((x) => x.date === today && x.status === 'planned');
      if (!s) continue;
      if (s.title === 'Long ride') longs.push(s.miles!);
      else if (!s.lighterWeek && longs.length) expect(s.miles).toBeLessThanOrEqual(longs.at(-1)! * 1.1 + 0.01);
      r.results[s.id] = { status: 'done', sport: 'cycling', date: today, minutes: s.minutes, miles: s.miles, hard: s.hard };
    }
    const week = (n: number) => Object.values(r.results).filter((x) => x.date >= addDays('2026-12-28', n * 7) && x.date < addDays('2026-12-28', n * 7 + 7)).reduce((a, x) => a + x.miles!, 0);
    const build = [0, 1, 2, 4, 5, 6, 8, 9, 10].map(week);
    for (let i = 1; i < build.length; i++) expect(build[i]).toBeLessThanOrEqual(build[i - 1] * 1.1 + 0.01);
    for (let i = 1; i < longs.length; i++) expect(longs[i]).toBeLessThanOrEqual(longs[i - 1] * 1.1 + 0.01);
    expect(longs.at(-1)!).toBeGreaterThan(30);
    const score = (day: string) => fitnessScore(avid, Object.values(r.results), day);
    expect(score('2027-03-21')).toBeGreaterThan(score('2026-12-28'));
    expect(score('2027-05-01')).toBeLessThan(score('2027-03-21'));
  });
  it('stays easy until a doctor clears a flagged health answer', () => {
    const p = { ...avid, screening: { ...clear, heart: true } };
    for (const s of weekPlan(p, empty(), '2026-12-28', '2026-12-28')) {
      expect(s.miles).toBeLessThanOrEqual(10);
      expect(s.hard).toBeUndefined();
    }
  });
  it('gives regular runners continuous runs at their usual length', () => {
    const p = { ...avid, sports: ['running' as Sport], goal: 'run10k' as const, current: { runMinutes: 45, runsPerWeek: 3 }, days: [0, 2, 5] };
    const plan = weekPlan(p, empty(), '2026-12-28', '2026-12-28');
    expect(plan.map((s) => s.title)).toEqual(['Easy run', 'Easy run', 'Long run']);
    expect(plan[0].steps[1].title).toBe('Run 44 min');
  });
});
