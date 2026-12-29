import { expect, it } from 'vitest';
import { COMMON_FOODS } from '../src/data/foods';
import { MEAL_IDEAS } from '../src/data/meals';
import { addDays, weekStart } from '../src/engine/dates';
import { dayView } from '../src/engine/day';
import { fitnessScore } from '../src/engine/fitness';
import { clearance } from '../src/engine/safety';
import { remaining, suggestMeals, total } from '../src/engine/food';
import { weekPlan } from '../src/engine/schedule';
import { RUN_STAGES } from '../src/engine/training';
import { currentWeight, initialState, parseSaved, reducer, type Action, type AppState } from '../src/store/state';
import { makePerson, random } from './sim/people';

/** 100 varied people use the app every day for 12 weeks. Checks are written against the plan's rules, not the engine's own constants. */
const PEOPLE = Number(process.env.SIM_PEOPLE ?? 100);
const FIRST = Number(process.env.SIM_FIRST ?? 0);
const DAYS = 84;

it('100 simulated people can use the app for 12 weeks without breaking a rule', () => {
  const problems: string[] = [];
  const count = { days: 0, meals: 0, workouts: 0, skipped: 0, moved: 0, pain: 0, paused: 0 };

  for (let id = FIRST; id < FIRST + PEOPLE; id++) {
    const person = makePerson(id, addDays('2026-12-28', id % 7));
    const r = random(id + 5000);
    const start = person.profile.startDate;
    let s: AppState = initialState;
    const act = (a: Action) => { s = reducer(s, a); };
    act({ type: 'saveProfile', profile: person.profile, today: start, injury: null });
    // Regular riders and runners already do what they reported in setup.
    let bestRide = person.profile.current?.rideMiles ?? 0;
    let bestRun = person.profile.current?.runMinutes ?? 0;

    for (let d = 0; d < DAYS; d++) {
      const today = addDays(start, d);
      const p = s.profile!;
      const bad = (text: string) => problems.push(`person ${id} (${p.sports.join('+')}, ${p.goal}) ${today}: ${text}`);
      count.days++;

      // Morning: check in, sometimes weigh in, sometimes see a doctor.
      if (r.chance(0.8)) act({ type: 'checkIn', date: today, checkIn: { sleep: r.pick(['good', 'good', 'okay', 'poor']), body: r.pick(['fresh', 'fresh', 'sore']) } });
      if (r.chance(person.painChance)) { act({ type: 'reportPain', date: today, area: r.pick(['lower', 'upper', 'chest']) }); count.pain++; }
      else if (s.pain && r.chance(0.2)) act({ type: 'clearPain', date: today });
      if (d === 21 && r.chance(0.5)) act({ type: 'setDoctorCleared', cleared: true });
      if (r.chance(0.25)) act({ type: 'logWeight', date: today, kg: Math.max(36, currentWeight(s) + (person.appetite - 1) * 0.8 + (r.next() - 0.5) * 0.6) });

      const kg = currentWeight(s);
      const view = dayView(p, kg, s, today);
      const t = view.targets;
      const numbers = [t.kcal, t.protein, t.carbs, t.fat];
      if (numbers.some((n) => !Number.isFinite(n) || n < 0)) bad(`broken targets ${numbers}`);
      if (t.kcal < (p.sex === 'male' ? 1500 : 1200)) bad(`target ${t.kcal} is under the minimum`);
      if (Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) > 1) bad('macros do not add up to calories');
      const bmi = kg / (p.heightCm / 100) ** 2;
      if (t.deficit > 0 && (p.screening.pregnant || p.screening.eatingConcern || bmi < 18.5 || (!p.trimWeight && p.goal !== 'loseWeight'))) bad('weight-loss target where it must be off');
      if ((t.deficit * 7) / 7700 > kg * 0.0101) bad('weight loss faster than 1% a week');

      const flagged = !p.doctorCleared && (p.screening.chestPain || p.screening.dizziness);
      const open = view.session?.status === 'planned' ? view.session : null;
      if (open && flagged) bad('workout offered before a doctor cleared chest pain or fainting');
      if (open && s.pain?.area === 'chest') bad('workout offered with chest pain');
      if (open && s.pain?.area === 'lower' && open.sport !== 'lifting') bad(`${open.sport} offered with leg pain`);
      if (!open && (flagged || s.pain)) count.paused++;

      const plan = weekPlan(p, s, today, today);
      if (plan.length > 6) bad('no rest day in the week');
      if (plan.filter((x) => x.hard).length > 1) bad('more than one hard ride in a week');
      if (open?.hard && (p.experience !== 'regular' || clearance(p) !== 'ok' || s.pain || s.checkIns[today]?.sleep === 'poor')) bad('hard ride offered when it should be easy');
      const score = fitnessScore(p, Object.values(s.results), today);
      if (!Number.isFinite(score) || score < 0 || score > 300) bad(`fitness score ${score}`);
      const upcoming = plan.filter((x) => x.status === 'planned' && x.date >= today).map((x) => x.date);
      if (new Set(upcoming).size !== upcoming.length) bad(`two workouts on one day: ${upcoming}`);
      if (new Set(plan.map((x) => x.id)).size !== plan.length) bad('duplicate session');
      if (plan.some((x) => weekStart(x.date) !== weekStart(today))) bad('session moved out of its week');
      for (const x of plan) if (x.minutes > p.minutesPerSession) bad(`${x.sport} takes ${x.minutes} min, only ${p.minutesPerSession} available`);

      // Do, move, skip or forget today's workout.
      if (open) {
        if (!open.minutes || !open.steps.length || JSON.stringify(open).includes('NaN')) bad('empty workout');
        if (open.miles !== undefined && bestRide && open.miles > Math.max(bestRide * 1.1, bestRide + 0.5) + 0.01) bad(`ride jumped from ${bestRide} to ${open.miles} miles`);
        const running = open.stage === undefined ? 0 : RUN_STAGES[open.stage].runs.reduce((a, b) => a + b, 0);
        if (bestRun && running > Math.max(bestRun * 1.1, bestRun + 1) + 0.01) bad(`run jumped from ${bestRun} to ${running} minutes of running`);
        if (r.chance(person.adherence)) {
          const minutes = Math.max(5, Math.round(open.minutes * (0.85 + r.next() * 0.3)));
          act({
            type: 'recordSession', id: open.id,
            result: {
              status: 'done', sport: open.sport, date: today, minutes, miles: open.miles, stage: open.stage,
              avgHr: open.sport !== 'lifting' && r.chance(0.5) ? r.int(105, 160) : undefined,
              avgWatts: open.sport === 'cycling' && r.chance(0.2) ? r.int(70, 180) : undefined,
              lifts: open.sport === 'lifting' ? open.steps.filter((x) => x.moveId && x.moveId !== 'plank').map((x) => ({ moveId: x.moveId!, weightKg: r.int(4, 30), solid: r.chance(0.6) })) : undefined,
            },
          });
          bestRide = Math.max(bestRide, open.miles ?? 0);
          bestRun = Math.max(bestRun, running);
          count.workouts++;
          const after = dayView(p, kg, s, today);
          if (after.session?.status !== 'done') bad('finished workout does not show as done');
          if (Math.abs(after.targets.kcal - t.kcal) > Math.max(900, t.workoutBurn)) bad(`target moved ${after.targets.kcal - t.kcal} after logging the planned workout`);
        } else if (r.chance(0.4)) {
          act({ type: 'recordSession', id: open.id, result: { status: 'skipped', sport: open.sport, date: today } });
          count.skipped++;
        } else if (r.chance(0.4)) {
          const taken = new Set(plan.map((x) => x.date));
          const free = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).filter((x) => weekStart(x) === weekStart(today) && !taken.has(x));
          if (free.length) { act({ type: 'moveSession', id: open.id, date: r.pick(free) }); count.moved++; }
        }
      }

      // Eat through the day: search results, meal ideas and typed-in foods.
      if (r.chance(person.logsFood)) {
        const target = dayView(p, kg, s, today).targets;
        const goalKcal = target.kcal * person.appetite * (0.9 + r.next() * 0.2);
        for (let n = 0; n < 25; n++) {
          const eaten = total(s.entries.filter((e) => e.date === today));
          if (eaten.kcal >= goalKcal) break;
          const ideas = suggestMeals(MEAL_IDEAS, remaining(target, eaten), p.diet, p.allergies);
          for (const i of ideas) {
            if (i.allergens.some((a) => p.allergies.includes(a))) bad(`suggested ${i.name} despite an allergy`);
            if ((p.diet === 'vegan' && i.diet !== 'vegan') || (p.diet === 'vegetarian' && i.diet === 'any')) bad(`suggested ${i.name} to a ${p.diet}`);
          }
          const own = { name: 'Homemade dish', serving: '1 plate', protein: r.int(5, 50), carbs: r.int(10, 90), fat: r.int(2, 30), kcal: 0 };
          own.kcal = own.protein * 4 + own.carbs * 4 + own.fat * 9;
          const food = ideas.length && r.chance(0.4) ? r.pick(ideas) : r.chance(0.3) ? own : r.pick(COMMON_FOODS);
          act({ type: 'addFood', date: today, food, servings: r.pick([0.5, 1, 1, 1.5, 2]), id: `${id}-${d}-${n}` });
          count.meals++;
        }
        const list = s.entries.filter((e) => e.date === today);
        const byHand = list.reduce((a, e) => a + e.kcal * e.servings, 0);
        if (Math.abs(total(list).kcal - byHand) > 1) bad('food total is wrong');
      }
      if (d % 14 === 0 && JSON.stringify(parseSaved(JSON.stringify(s))) !== JSON.stringify(s)) bad('data changed after saving and reopening');
    }
  }
  console.log('Simulated', JSON.stringify(count), 'problems:', problems.length);
  const kinds = new Map<string, string[]>();
  for (const x of problems) {
    const kind = x.split(': ').slice(1).join(': ').replace(/[\d.,-]+/g, '#');
    kinds.set(kind, [...(kinds.get(kind) ?? []), x]);
  }
  for (const [kind, list] of kinds) console.log(`${list.length} x ${kind}\n   e.g. ${list[0]}`);
  expect(problems).toEqual([]);
}, 300_000);
