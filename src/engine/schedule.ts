import { addDays, daysBetween, weekday, weekStart } from './dates';
import { clearance } from './safety';
import { MOVES, buildSession, isLighterWeek } from './training';
import type { CheckIn, PainPause, Profile, Session, SessionResult, Sport } from './types';

const MAX_SESSIONS_PER_WEEK = 5;
const GOAL_SPORT: Partial<Record<Profile['goal'], Sport>> = { ride20: 'cycling', run5k: 'running', stronger: 'lifting' };
/** Sports that need a rest day between two sessions of the same kind. */
const NEEDS_GAP: Sport[] = ['lifting', 'running'];

export interface Slot {
  sport: Sport;
  day: number;
  n: number;
}

/** Which sport goes on which weekday. One session a day, goal sport first. */
export function weekTemplate(p: Profile): Slot[] {
  const days = [...new Set(p.days)].sort((a, b) => a - b);
  if (!days.length || !p.sports.length) return [];
  const goalSport = GOAL_SPORT[p.goal];
  const sports = [...p.sports].sort((a, b) => Number(b === goalSport) - Number(a === goalSport));
  const total = Math.min(days.length, MAX_SESSIONS_PER_WEEK, sports.length * 2);
  const wanted: Sport[] = [];
  for (let i = 0; wanted.length < total; i++) wanted.push(sports[i % sports.length]);

  // Try every placement and keep the one that uses the most sessions with the best spacing.
  let best: { score: number; slots: (Sport | null)[] } = { score: -Infinity, slots: [] };
  const slots: (Sport | null)[] = days.map(() => null);
  const count: Record<Sport, number> = { cycling: 0, lifting: 0, running: 0 };
  for (const s of wanted) count[s]++;

  const gap = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  const score = () => {
    let total = 0;
    for (let i = 0; i < days.length; i++) {
      const s = slots[i];
      if (!s) continue;
      total += 100 + (sports.length - sports.indexOf(s));
      for (let j = i + 1; j < days.length; j++) if (slots[j] === s) total += gap(days[i], days[j]) * 3;
      // Longer outdoor sessions suit weekends.
      if (s === 'cycling' && days[i] >= 5) total += 2;
      // Earlier days get the goal sport.
      if (s === sports[0]) total += (7 - days[i]) * 0.1;
    }
    return total;
  };
  const place = (i: number) => {
    if (i === days.length) {
      const sc = score();
      if (sc > best.score) best = { score: sc, slots: [...slots] };
      return;
    }
    for (const s of sports) {
      if (count[s] === 0) continue;
      const clash = NEEDS_GAP.includes(s) && slots.some((x, j) => x === s && gap(days[i], days[j]) < 2);
      if (clash) continue;
      slots[i] = s;
      count[s]--;
      place(i + 1);
      count[s]++;
      slots[i] = null;
    }
    place(i + 1);
  };
  place(0);

  const n: Record<Sport, number> = { cycling: 0, lifting: 0, running: 0 };
  const out: Slot[] = [];
  best.slots.forEach((sport, i) => {
    if (sport) out.push({ sport, day: days[i], n: n[sport]++ });
  });
  return out;
}

export interface Records {
  results: Record<string, SessionResult>;
  /** Sessions the user moved, by id. */
  moves: Record<string, string>;
  checkIns: Record<string, CheckIn>;
  pain: PainPause | null;
}

/** Weeks before `monday` that count as progress: not a lighter week, the sport was done and no pain was reported. */
export function progressSteps(p: Profile, records: Records, sport: Sport, monday: string): number {
  const first = weekStart(p.startDate);
  const weeks = Math.floor(daysBetween(first, monday) / 7);
  let steps = 0;
  for (let w = 0; w < weeks; w++) {
    if (isLighterWeek(w)) continue;
    const start = addDays(first, w * 7);
    const inWeek = (d: string) => d >= start && d < addDays(start, 7);
    const done = Object.values(records.results).some((r) => r.sport === sport && r.status === 'done' && inWeek(r.date));
    const hurt = Object.entries(records.checkIns).some(([d, c]) => c.body === 'pain' && inWeek(d));
    if (done && !hurt) steps++;
  }
  return steps;
}

export interface PlannedSession extends Session {
  status: 'planned' | 'done' | 'skipped';
  /** Set when the session is not on its original day. */
  movedFrom: string | null;
}

/**
 * The plan for the week containing `date`. Missed sessions move to the next free training day
 * in the same week. If there is none, they are dropped, never stacked.
 */
export function weekPlan(p: Profile, records: Records, date: string, today: string): PlannedSession[] {
  const monday = weekStart(date);
  const first = weekStart(p.startDate);
  if (monday < first) return [];
  const weekIndex = Math.floor(daysBetween(first, monday) / 7);
  const sunday = addDays(monday, 6);

  const planned = weekTemplate(p)
    .map((slot) => ({ id: `${monday}:${slot.sport}:${slot.n}`, sport: slot.sport, original: addDays(monday, slot.day) }))
    .filter((s) => s.original >= p.startDate || records.results[s.id])
    .map((s) => ({ ...s, date: records.results[s.id]?.date ?? records.moves[s.id] ?? s.original }));

  const taken = new Set(planned.filter((s) => records.results[s.id] || s.date >= today).map((s) => s.date));
  const freeDay = (sport: Sport, from: string): string | null => {
    for (let d = from; d <= sunday; d = addDays(d, 1)) {
      if (!p.days.includes(weekday(d)) || taken.has(d)) continue;
      const tooClose =
        NEEDS_GAP.includes(sport) &&
        planned.some((o) => o.sport === sport && (records.results[o.id] || o.date >= today) && Math.abs(daysBetween(o.date, d)) < 2);
      if (!tooClose) return d;
    }
    return null;
  };

  const out: PlannedSession[] = [];
  for (const s of planned) {
    const result = records.results[s.id];
    let when = s.date;
    if (!result && when < today && monday <= today) {
      const next = today <= sunday ? freeDay(s.sport, today) : null;
      if (next) {
        when = next;
        s.date = next;
        taken.add(next);
      }
    }
    const session = buildSession(p, {
      id: s.id,
      sport: s.sport,
      date: when,
      weekIndex,
      progressSteps: progressSteps(p, records, s.sport, monday),
    });
    out.push({ ...session, status: result?.status ?? 'planned', movedFrom: when !== s.original ? s.original : null });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface Adjusted {
  session: PlannedSession | null;
  /** Messages explaining any change for today. */
  notes: string[];
}

const SHORT_MINUTES = 35;

function shorten(s: PlannedSession): PlannedSession {
  if (s.sport === 'lifting') {
    return {
      ...s,
      minutes: Math.min(s.minutes, 25),
      steps: s.steps.map((x) => ({ ...x, note: x.note.replace(/^3 sets/, '2 sets') })),
    };
  }
  if (s.minutes <= SHORT_MINUTES) return s;
  const share = SHORT_MINUTES / s.minutes;
  return {
    ...s,
    minutes: SHORT_MINUTES,
    miles: s.miles === undefined ? undefined : Math.round(s.miles * share * 2) / 2,
    climbFt: s.climbFt === undefined ? undefined : Math.round((s.climbFt * share) / 50) * 50,
    steps: [{ title: `Very easy, ${SHORT_MINUTES} min`, note: s.sport === 'running' ? 'Walk more than you run' : 'Flat road, gentle spin' }],
  };
}

/** Apply today's health status to the session: screening, pain, then sleep and soreness. */
export function adjustForToday(p: Profile, records: Records, session: PlannedSession | null): Adjusted {
  const notes: string[] = [];
  const status = clearance(p);
  if (status === 'stop') {
    return { session: null, notes: ['Training is paused. You reported chest pain or fainting, so see a doctor before exercising. Then confirm it in Settings.'] };
  }
  if (status === 'easyOnly') notes.push('Keep it very easy until a doctor clears you. You can confirm that in Settings.');

  let s = session;
  const pain = records.pain;
  if (pain) {
    if (pain.area === 'chest') {
      return { session: null, notes: ['Stop exercising. For chest pain, trouble breathing or fainting, call emergency services. See a doctor before training again.'] };
    }
    const advice = 'If it is sharp, swollen or lasts more than a few days, see a doctor or physical therapist.';
    if (s && s.sport === 'lifting') {
      const steps = s.steps.filter((x) => {
        const area = x.moveId ? MOVE_AREA[x.moveId] : undefined;
        return area !== pain.area && area !== 'core';
      });
      s = steps.length ? { ...s, steps, minutes: Math.min(s.minutes, 20) } : null;
      notes.push(`${pain.area === 'lower' ? 'Leg' : 'Upper-body'} moves are paused because of pain. ${advice}`);
    } else if (s && pain.area === 'lower') {
      s = null;
      notes.push(`Riding and running are paused because of pain. ${advice}`);
    } else if (s) {
      notes.push(`Only train if it does not hurt. ${advice}`);
    } else {
      notes.push(`You reported pain. ${advice}`);
    }
  }

  const check = records.checkIns[session?.date ?? ''];
  if (s && s.status === 'planned' && (check?.sleep === 'poor' || check?.body === 'sore')) {
    s = shorten(s);
    notes.push(
      check.sleep === 'poor'
        ? 'Rough night. Keep it very easy and shorter today.'
        : 'Some soreness is normal when you start. Today is shorter and easier.',
    );
  }
  return { session: s, notes };
}

const MOVE_AREA: Record<string, 'lower' | 'upper' | 'core'> = Object.fromEntries(
  Object.values(MOVES)
    .flat()
    .map((m) => [m.id, m.area]),
);
