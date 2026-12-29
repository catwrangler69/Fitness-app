import { addDays, daysBetween, weekday, weekStart } from './dates';
import { clearance } from './safety';
import { MOVES, buildSession, isLighterWeek, lastStage, mph, nextWeight, rideMiles, stageMinutes, stageRunning, startMiles, startStage } from './training';
import type { CheckIn, LiftResult, PainPause, Profile, Session, SessionResult, Sport } from './types';

const MAX_SESSIONS_PER_WEEK = 5;
/** People who already train still get one full rest day. */
const MAX_SESSIONS_REGULAR = 6;
const GOAL_SPORT: Partial<Record<Profile['goal'], Sport>> = { ride20: 'cycling', ride50: 'cycling', run5k: 'running', run10k: 'running', stronger: 'lifting' };
/** Sports that need a rest day between two sessions of the same kind. */
const NEEDS_GAP: Sport[] = ['lifting', 'running'];

export interface Slot {
  sport: Sport;
  day: number;
  n: number;
}

const templates = new Map<string, Slot[]>();

/** Which sport goes on which weekday. One session a day, goal sport first. */
export function weekTemplate(p: Profile): Slot[] {
  const key = JSON.stringify([p.days, p.sports, p.goal, p.experience, p.current]);
  let slots = templates.get(key);
  if (!slots) templates.set(key, (slots = makeTemplate(p)));
  return slots;
}

function makeTemplate(p: Profile): Slot[] {
  const days = [...new Set(p.days)].sort((a, b) => a - b);
  if (!days.length || !p.sports.length) return [];
  const goalSport = GOAL_SPORT[p.goal];
  const sports = [...p.sports].sort((a, b) => Number(b === goalSport) - Number(a === goalSport));
  const regular = p.experience === 'regular';
  const most: Record<Sport, number> = {
    cycling: (regular && p.current?.ridesPerWeek) || 2,
    running: (regular && p.current?.runsPerWeek) || 2,
    lifting: 2,
  };
  const available = sports.reduce((a, s) => a + most[s], 0);
  const total = Math.min(days.length, regular ? MAX_SESSIONS_REGULAR : MAX_SESSIONS_PER_WEEK, available);
  const wanted: Sport[] = [];
  for (let i = 0; wanted.length < total; i++) {
    const s = sports[i % sports.length];
    if (wanted.filter((x) => x === s).length < most[s]) wanted.push(s);
  }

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
  if (regular) {
    // The last ride or run of the week is the long one (0), and the middle one is the harder one (1).
    for (const sport of ['cycling', 'running'] as const) {
      const own = out.filter((s) => s.sport === sport);
      const long = own.pop();
      if (!long) continue;
      long.n = 0;
      const [middle] = own.splice(Math.floor(own.length / 2), 1);
      if (middle) middle.n = 1;
      own.forEach((s, i) => (s.n = i + 2));
    }
  }
  return out;
}

export interface Records {
  results: Record<string, SessionResult>;
  /** Sessions the user moved, by id. */
  moves: Record<string, string>;
  checkIns: Record<string, CheckIn>;
  pain: PainPause | null;
}

const isHurt = (c: CheckIn) => c.body === 'pain' || !!c.hurt;

/** Mondays of the weeks with pain. A pain that has not cleared counts for every week since it began. */
function hurtWeeks(records: Records): (monday: string) => boolean {
  const weeks = new Set(Object.entries(records.checkIns).filter(([, c]) => isHurt(c)).map(([d]) => weekStart(d)));
  const since = records.pain ? weekStart(records.pain.since) : null;
  return (monday) => weeks.has(monday) || (since !== null && monday >= since);
}

/** Work done in one sport before `monday`, by week, oldest first. */
function doneWeeks(records: Records, sport: Sport, monday: string): [string, SessionResult[]][] {
  const weeks = new Map<string, SessionResult[]>();
  for (const r of Object.values(records.results)) {
    if (r.sport !== sport || r.status !== 'done' || r.date >= monday) continue;
    const week = weekStart(r.date);
    weeks.set(week, [...(weeks.get(week) ?? []), r]);
  }
  return [...weeks].sort(([a], [b]) => a.localeCompare(b));
}

const weekNumber = (p: Profile, monday: string) => Math.floor(daysBetween(weekStart(p.startDate), monday) / 7);

/**
 * Weeks before `monday` that count as progress: not a lighter week, no pain was reported, and the sport
 * was done at close to the recent level. A cut-short week holds the level instead of raising it.
 */
export function progressSteps(p: Profile, records: Records, sport: Sport, monday: string): number {
  return readiness(p, records, sport, monday, monday).steps;
}

/** How much of the old level is left after this many days without the sport. */
function keptAfter(days: number): number {
  if (days <= 14) return 1;
  if (days <= 21) return 0.8;
  if (days <= 28) return 0.65;
  return 0.5;
}
const LONG_BREAK_DAYS = 84;
const RECENT_DAYS = 28;

const snapHalf = (n: number) => Math.round(n * 2) / 2;
/** At most 10% more, or half a mile on very short rides. */
const growMiles = (n: number) => Math.max(n + 0.5, Math.floor(n * 1.1 * 2 + 1e-9) / 2);

interface Ready {
  /** Build weeks completed. */
  steps: number;
  /** Most a session may ask for: miles, or an index in RUN_STAGES. Undefined when nothing was done yet. */
  limit?: number;
  /** Most sessions a week done lately. */
  usual: number;
  backFromBreak: boolean;
}

/**
 * What the body is used to, from the work really done, so missed weeks, short sessions, time off
 * and changed settings never lead to a jump.
 */
function readiness(p: Profile, records: Records, sport: Sport, monday: string, today: string): Ready {
  const hurt = hurtWeeks(records);
  let recent: { week: string; amount: number; count: number }[] = [];
  let last = '';
  let steps = 0;
  /** Whether the latest build week reached the recent level. */
  let full = true;
  const size = (amount: number) => (sport === 'running' ? stageRunning(amount) : amount);

  const limitFor = (week: string, gap: number): number | undefined => {
    if (!recent.length || sport === 'lifting') return undefined;
    const best = Math.max(...recent.map((r) => r.amount));
    const kept = keptAfter(gap);
    const grows = kept === 1 && full && !hurt(addDays(week, -7));
    if (sport === 'cycling') {
      if (kept === 1) return grows ? growMiles(best) : best;
      const back = Math.max(1, Math.floor(best * kept * 2) / 2);
      return gap >= LONG_BREAK_DAYS ? Math.min(back, startMiles(p)) : back;
    }
    if (kept === 1) return Math.min(lastStage(p), best + (grows ? 1 : 0));
    let index = best;
    while (index > 0 && stageRunning(index) > stageRunning(best) * kept) index--;
    return gap >= LONG_BREAK_DAYS ? Math.min(index, startStage(p)) : index;
  };

  /** Build weeks that match a level, so a break also takes back the progress it cost. */
  const stepsAt = (limit: number) => {
    if (sport === 'running') return Math.max(0, limit - startStage(p));
    let n = 0;
    while (n < steps && rideMiles(p, n + 1) <= limit) n++;
    return n;
  };

  for (const [week, done] of doneWeeks(records, sport, monday)) {
    const gap = last ? daysBetween(last, week) : 0;
    const limit = limitFor(week, gap);
    // After a break, only what was done since counts.
    if (keptAfter(gap) < 1) {
      recent = [];
      if (limit !== undefined) steps = Math.min(steps, stepsAt(limit));
    }
    const w = weekNumber(p, week);
    const build = w >= 0 && !isLighterWeek(w);
    const planned = sport === 'cycling'
      ? Math.min(rideMiles(p, steps), limit ?? Infinity)
      : Math.min(lastStage(p), startStage(p) + steps, limit ?? Infinity);
    const amounts = done.map((r) => {
      if (sport === 'cycling') return snapHalf(r.miles || (r.minutes ? (r.minutes / 60) * mph(p) : planned));
      // The stage that was done, or the highest one that fits in the time logged.
      const minutes = r.minutes ?? Infinity;
      if (r.stage !== undefined && minutes >= stageMinutes(r.stage) * 0.9) return r.stage;
      let index = r.stage ?? (build ? planned : Math.max(0, planned - 2));
      while (index > 0 && stageMinutes(index) > minutes + 1.5) index--;
      return index;
    });
    const amount = Math.max(...amounts);
    if (build) full = !recent.length || size(amount) >= 0.9 * Math.max(...recent.map((r) => size(r.amount)));
    recent.push({ week, amount, count: done.length });
    recent = recent.filter((r) => daysBetween(r.week, week) < RECENT_DAYS);
    last = done.reduce((a, r) => (r.date > a ? r.date : a), last);
    if (build && full && !hurt(week)) steps++;
  }
  // For a week still to come, assume this week's work gets done.
  const thisMonday = weekStart(today);
  const gap = last ? daysBetween(last, monday < thisMonday ? monday : thisMonday) : 0;
  const limit = limitFor(monday, gap);
  const backFromBreak = keptAfter(gap) < 1;
  if (backFromBreak && limit !== undefined) steps = Math.min(steps, stepsAt(limit));
  return {
    steps,
    limit,
    usual: recent.length ? Math.max(...recent.map((r) => r.count)) : Infinity,
    backFromBreak,
  };
}

/** Sessions beyond the usual number a week start at the starting distance, or half the main session. */
function extraSessionLimit(p: Profile, sport: Sport, limit: number): number {
  if (sport === 'cycling') return Math.min(limit, Math.max(startMiles(p), Math.floor(limit) / 2));
  let half = limit;
  while (half > 0 && stageRunning(half) > stageRunning(limit) / 2) half--;
  return Math.min(limit, Math.max(startStage(p), half));
}

const hurtLately = (records: Records, date: string) =>
  Array.from({ length: 8 }, (_, i) => records.checkIns[addDays(date, -i)]).some((c) => c && isHurt(c));

/** Suggested weight for a move in the user's units. Lower after time off; no step up with recent pain or before a doctor clears training. */
export function liftSuggestion(p: Profile, records: Records, moveId: string, date: string): number | null {
  let last: { date: string; lift: LiftResult } | null = null;
  for (const r of Object.values(records.results)) {
    const lift = r.status === 'done' ? r.lifts?.find((l) => l.moveId === moveId && l.weightKg > 0) : undefined;
    if (lift && (!last || r.date >= last.date)) last = { date: r.date, lift };
  }
  if (!last) return null;
  const kept = keptAfter(daysBetween(last.date, date));
  if (kept < 1) {
    const step = p.units === 'metric' ? 1.25 : 2.5;
    const now = nextWeight(moveId, { ...last.lift, solid: false }, p.units)!;
    return Math.min(now, Math.max(step, Math.floor((now * kept) / step) * step));
  }
  const hold = clearance(p) !== 'ok' || hurtLately(records, date) || !!records.pain;
  return nextWeight(moveId, { ...last.lift, solid: last.lift.solid && !hold }, p.units);
}

export interface PlannedSession extends Session {
  status: 'planned' | 'done' | 'skipped';
  /** Set when the session is not on its original day. */
  movedFrom: string | null;
}

interface Wanted {
  id: string;
  sport: Sport;
  n: number;
  original: string;
  /** The day the user picked, if it is in the same week. */
  picked?: string;
}

/** Sessions of one week on the days they were planned for, before anything has to give way. */
function wantedSessions(p: Profile, records: Records, monday: string): Wanted[] {
  return weekTemplate(p)
    .map((slot): Wanted => {
      const id = `${monday}:${slot.sport}:${slot.n}`;
      const move = records.moves[id];
      const picked = move && weekStart(move) === monday ? move : undefined;
      return { id, sport: slot.sport, n: slot.n, original: addDays(monday, slot.day), picked };
    })
    .filter((s) => s.original >= p.startDate || records.results[s.id]);
}

/**
 * The plan for the week containing `date`. Missed sessions move to the next free training day
 * in the same week. If there is none, they are dropped, never stacked. Finished work comes first,
 * then days the user picked, then the usual days.
 */
export function weekPlan(p: Profile, records: Records, date: string, today: string): PlannedSession[] {
  const monday = weekStart(date);
  const first = weekStart(p.startDate);
  if (monday < first) return [];
  const weekIndex = weekNumber(p, monday);
  const sunday = addDays(monday, 6);

  const wanted = wantedSessions(p, records, monday);
  // Finished sessions stay, even when the training days or sports have changed since.
  for (const [id, r] of Object.entries(records.results)) {
    if (r.status !== 'done' || !id.startsWith(`${monday}:`) || wanted.some((s) => s.id === id)) continue;
    wanted.push({ id, sport: r.sport, n: Number(id.split(':')[2]) || 0, original: r.date });
  }

  const busy = Object.values(records.results).filter((r) => r.status === 'done').map((r) => ({ sport: r.sport, date: r.date }));
  const stillOpen = (offset: number) =>
    wantedSessions(p, records, addDays(monday, offset))
      .filter((s) => !records.results[s.id])
      .map((s) => ({ sport: s.sport, date: s.picked ?? s.original }))
      .filter((s) => s.date >= today);
  const lastWeek = stillOpen(-7);
  const nextWeek = stillOpen(7);
  const near = (list: { sport: Sport; date: string }[], sport: Sport, d: string) =>
    NEEDS_GAP.includes(sport) && list.some((o) => o.sport === sport && Math.abs(daysBetween(o.date, d)) < 2);
  const fits = (sport: Sport, d: string) => !busy.some((o) => o.date === d) && !near(busy, sport, d) && !near(lastWeek, sport, d);

  const placed = new Map<string, string>();
  const place = (s: Wanted, d: string) => {
    placed.set(s.id, d);
    busy.push({ sport: s.sport, date: d });
  };
  const open = wanted.filter((s) => !records.results[s.id]);
  const dayOf = (s: Wanted) => s.picked ?? s.original;
  const ahead = open.filter((s) => dayOf(s) >= today).sort((a, b) => Number(!!b.picked) - Number(!!a.picked) || dayOf(a).localeCompare(dayOf(b)));
  for (const s of ahead) if (fits(s.sport, dayOf(s))) place(s, dayOf(s));
  // Everything else needs another day: missed sessions, and those whose day is taken or too close.
  for (const s of open) {
    if (placed.has(s.id)) continue;
    const missed = dayOf(s) < today;
    for (let d = missed ? (today > monday ? today : monday) : dayOf(s); d <= sunday; d = addDays(d, 1)) {
      if (!p.days.includes(weekday(d)) || !fits(s.sport, d) || near(nextWeek, s.sport, d)) continue;
      place(s, d);
      break;
    }
    // A missed session with no free day stays on its past day. One still ahead is dropped.
    if (!placed.has(s.id) && missed) placed.set(s.id, dayOf(s));
  }

  const ready = new Map<Sport, Ready>();
  const out: PlannedSession[] = [];
  for (const s of wanted) {
    const result = records.results[s.id];
    const when = result?.status === 'done' ? result.date : result ? dayOf(s) : placed.get(s.id);
    if (!when) continue;
    let r = ready.get(s.sport);
    if (!r) {
      r = readiness(p, records, s.sport, monday, today);
      if (r.limit === undefined && s.sport !== 'lifting') {
        // In the first week there is no earlier work to go by, so a short or easy first session limits the next one.
        const done = Object.values(records.results).filter((x) => x.sport === s.sport && x.status === 'done' && x.date >= monday && x.date <= sunday);
        const miles = done.flatMap((x) => (x.miles ? [x.miles] : []));
        const stages = done.flatMap((x) => (x.stage === undefined ? [] : [x.stage]));
        if (s.sport === 'cycling' && miles.length) r = { ...r, limit: growMiles(snapHalf(Math.max(...miles))) };
        if (s.sport === 'running' && stages.length) r = { ...r, limit: Math.min(lastStage(p), Math.max(...stages) + 1) };
      }
      ready.set(s.sport, r);
    }
    const session = buildSession(p, {
      id: s.id,
      sport: s.sport,
      date: when,
      weekIndex,
      n: s.n,
      progressSteps: r.steps,
      limit: r.limit !== undefined && s.n >= r.usual ? extraSessionLimit(p, s.sport, r.limit) : r.limit,
      easeBack: !result && hurtLately(records, when) ? 'pain' : r.backFromBreak ? 'break' : undefined,
    });
    out.push({ ...session, status: result?.status ?? 'planned', movedFrom: when !== s.original ? s.original : null });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Days this week the user can move a session to without stacking it or losing a rest day. */
export function moveOptions(p: Profile, records: Records, id: string, today: string): string[] {
  const monday = id.slice(0, 10);
  const now = weekPlan(p, records, monday, today);
  const self = now.find((s) => s.id === id);
  if (!self || self.status !== 'planned') return [];
  const others = now.filter((s) => s.id !== id && s.status !== 'skipped' && (s.status === 'done' || s.date >= today));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => {
    if (d < today || d < p.startDate || d === self.date) return false;
    const records2 = { ...records, moves: { ...records.moves, [id]: d } };
    const after = weekPlan(p, records2, monday, today);
    // The session lands there, and no other session, this week or next, has to give way.
    const following = (r: Records) => JSON.stringify(weekPlan(p, r, addDays(monday, 7), today).map((s) => [s.id, s.date]));
    return after.find((s) => s.id === id)?.date === d && others.every((o) => after.some((s) => s.id === o.id && s.date === o.date)) && following(records) === following(records2);
  });
}

export interface Adjusted {
  session: PlannedSession | null;
  /** Messages explaining any change for today. */
  notes: string[];
}

const SHORT_MINUTES = 35;

function shorten(s: PlannedSession): PlannedSession {
  if (s.sport === 'lifting') {
    const three = s.steps.some((x) => x.note.startsWith('3 sets'));
    return {
      ...s,
      minutes: Math.min(s.minutes, three ? 25 : 15),
      steps: s.steps.map((x) => ({ ...x, note: x.note.replace(/^3 sets/, '2 sets').replace(/^2 sets/, three ? '2 sets' : '1 set') })),
    };
  }
  const minutes = Math.max(5, Math.min(SHORT_MINUTES, Math.floor((s.minutes * 0.8) / 5) * 5));
  return {
    ...s,
    minutes,
    title: s.hard ? 'Very easy ride' : s.title,
    hard: undefined,
    heartRate: s.hard ? undefined : s.heartRate,
    miles: s.miles === undefined ? undefined : Math.max(0.5, Math.floor(((s.miles * minutes) / s.minutes) * 2) / 2),
    climbFt: s.climbFt === undefined ? undefined : 0,
    steps: [{ title: `Very easy, ${minutes} min`, note: s.sport === 'running' ? 'Walk more than you run' : 'Flat road, gentle spin' }],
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
    const sore = pain.area;
    const advice = 'If it is sharp, swollen or lasts more than a few days, see a doctor or physical therapist.';
    if (s && s.sport === 'lifting') {
      const steps = s.steps.filter((x) => {
        const area = x.moveId ? MOVE_AREA[x.moveId] : undefined;
        return area !== sore && area !== 'core' && !ALSO_LOADS[sore].includes(x.moveId ?? '');
      });
      s = steps.length ? { ...s, steps, minutes: Math.min(s.minutes, 20) } : null;
      notes.push(`${pain.area === 'lower' ? 'Leg and back' : 'Upper-body'} moves are paused because of pain. ${advice}`);
    } else if (s && pain.area === 'lower') {
      s = null;
      notes.push(`Riding and running are paused because of pain. ${advice}`);
    } else if (s) {
      if (s.status === 'planned') s = shorten(s);
      notes.push(`This is shorter and easier because of pain. Only train if it does not hurt. ${advice}`);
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

/** Moves from another area that still load the sore one: rows load the back, a goblet squat hangs from the arms. */
const ALSO_LOADS: Record<'lower' | 'upper', string[]> = { lower: ['db-row', 'cable-row'], upper: ['goblet-squat'] };

const MOVE_AREA: Record<string, 'lower' | 'upper' | 'core'> = Object.fromEntries(
  Object.values(MOVES)
    .flat()
    .map((m) => [m.id, m.area]),
);
