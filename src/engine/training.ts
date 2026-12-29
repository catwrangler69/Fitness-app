import { clearance } from './safety';
import { climbUnit, kgToLb, showClimb } from './units';
import type { Equipment, LiftResult, Profile, Session, Sport } from './types';

/** Every fourth week is lighter. */
export const isLighterWeek = (weekIndex: number) => weekIndex % 4 === 3;
export const LIGHTER_SHARE = 0.8;
export const EASY_MPH = 11;
const CLIMB_FT_PER_MILE = 40;
export const GOAL_MILES = 20;

const floorHalf = (n: number) => Math.floor(n * 2) / 2;

export function startMiles(p: Profile): number {
  return p.experience === 'new' ? 10 : 14;
}

/** Ride distance after `steps` completed build weeks. Each step adds at most 10%. */
export function rideMiles(p: Profile, steps: number): number {
  const cap = p.goal === 'ride20' ? GOAL_MILES : 30;
  let miles = Math.min(startMiles(p), cap);
  for (let i = 0; i < steps; i++) miles = Math.min(cap, floorHalf(miles * 1.1));
  return miles;
}

export interface RunStage {
  runs: number[];
  walk: number;
}

/** Walk-run stages. Each adds no more than 1 minute or 10% of running, whichever is larger. */
export const RUN_STAGES: RunStage[] = [
  { runs: [1, 1, 1, 1, 1], walk: 2 },
  { runs: [1, 1, 1, 1, 1, 1], walk: 2 },
  { runs: [1, 1, 1, 1, 1, 1, 1], walk: 1.5 },
  { runs: [2, 2, 1, 1, 1, 1], walk: 1.5 },
  { runs: [2, 2, 2, 1, 1, 1], walk: 1.5 },
  { runs: [2, 2, 2, 2, 2], walk: 1.5 },
  { runs: [3, 2, 2, 2, 2], walk: 1.5 },
  { runs: [3, 3, 2, 2, 2], walk: 1.5 },
  { runs: [3, 3, 3, 2, 2], walk: 1.5 },
  { runs: [3, 3, 3, 3, 2], walk: 1.5 },
  { runs: [3, 3, 3, 3, 3], walk: 1.5 },
  { runs: [4, 4, 3, 3, 2.5], walk: 1.5 },
  { runs: [5, 4, 4, 3, 2], walk: 1.5 },
  { runs: [5, 5, 5, 4.5], walk: 1.5 },
  { runs: [7, 7, 7], walk: 2 },
  { runs: [8, 8, 7], walk: 2 },
  { runs: [9, 8, 8], walk: 2 },
  { runs: [10, 9, 8], walk: 2 },
  { runs: [12, 10, 7.5], walk: 2 },
  { runs: [15, 10, 7], walk: 2 },
  { runs: [16, 10, 8], walk: 2 },
  { runs: [22, 13], walk: 2 },
  { runs: [30, 8], walk: 2 },
];

interface Move {
  id: string;
  title: string;
  area: 'lower' | 'upper' | 'core';
  reps: string;
  note: string;
  weighted: boolean;
}

export const MOVES: Record<Equipment, Move[]> = {
  dumbbells: [
    { id: 'goblet-squat', title: 'Goblet squat', area: 'lower', reps: '8', note: 'stop with 2–3 reps left', weighted: true },
    { id: 'db-bench', title: 'Dumbbell bench press', area: 'upper', reps: '8', note: 'control the way down', weighted: true },
    { id: 'db-row', title: 'One-arm row', area: 'upper', reps: '10 each side', note: 'keep your back flat', weighted: true },
    { id: 'plank', title: 'Plank', area: 'core', reps: '20–30 seconds', note: 'straight line, keep breathing', weighted: false },
  ],
  gym: [
    { id: 'leg-press', title: 'Leg press', area: 'lower', reps: '10', note: 'stop with 2–3 reps left', weighted: true },
    { id: 'chest-press', title: 'Chest press machine', area: 'upper', reps: '8', note: 'control the way back', weighted: true },
    { id: 'cable-row', title: 'Seated cable row', area: 'upper', reps: '10', note: 'pull to your ribs', weighted: true },
    { id: 'plank', title: 'Plank', area: 'core', reps: '20–30 seconds', note: 'straight line, keep breathing', weighted: false },
  ],
  bodyweight: [
    { id: 'chair-squat', title: 'Squat to a chair', area: 'lower', reps: '10', note: 'touch the seat, stand tall', weighted: false },
    { id: 'incline-pushup', title: 'Incline push-up', area: 'upper', reps: '8', note: 'hands on a sturdy counter', weighted: false },
    { id: 'glute-bridge', title: 'Glute bridge', area: 'lower', reps: '12', note: 'squeeze at the top', weighted: false },
    { id: 'plank', title: 'Plank', area: 'core', reps: '20–30 seconds', note: 'straight line, keep breathing', weighted: false },
  ],
};

export const findMove = (id: string): Move | undefined => Object.values(MOVES).flat().find((m) => m.id === id);

/** Suggested weight in the user's units: a small step up only if every rep felt solid last time. */
export function nextWeight(moveId: string, last: LiftResult | undefined, units: 'imperial' | 'metric'): number | null {
  if (!last || last.weightKg <= 0) return null;
  // Round to a quarter kilo or half pound, so 1.25 kg steps do not drift.
  const grain = units === 'metric' ? 0.25 : 0.5;
  const shown = Math.round((units === 'metric' ? last.weightKg : kgToLb(last.weightKg)) / grain) * grain;
  if (!last.solid) return shown;
  const smallStep = units === 'metric' ? 1.25 : 2.5;
  return shown + (findMove(moveId)?.area === 'lower' ? smallStep * 2 : smallStep);
}

export interface SessionInput {
  id: string;
  sport: Sport;
  date: string;
  weekIndex: number;
  /** Earlier build weeks in which this sport was actually done. */
  progressSteps: number;
  /** Most this session may ask for, based on what was really done lately: miles, or an index in RUN_STAGES. */
  limit?: number;
  /** Lighter than usual after time off or recent pain. */
  easeBack?: 'break' | 'pain';
}

export const startStage = (p: Profile) => (p.experience === 'new' ? 0 : 5);
/** Running time in one stage, without the walking. */
export const stageRunning = (index: number) => RUN_STAGES[index].runs.reduce((a, r) => a + r, 0);
/** Whole session time: runs, walks and 5 minutes of walking at each end. */
export const stageMinutes = (index: number) => 10 + stageRunning(index) + RUN_STAGES[index].runs.length * RUN_STAGES[index].walk;

const EASE_WHY = {
  break: 'You have had some weeks off, so this starts lower and builds back up.',
  pain: 'You reported pain in the last week, so this one is lighter.',
};

export function buildSession(p: Profile, s: SessionInput): Session {
  const easyOnly = clearance(p) !== 'ok';
  const lighter = isLighterWeek(s.weekIndex);
  const less = lighter || s.easeBack === 'pain';
  const steps = easyOnly ? 0 : s.progressSteps;
  const limit = s.limit ?? Infinity;
  // Share of the age-based maximum: easy talking pace, or light effort until a doctor clears more.
  const [low, high] = easyOnly ? [0.57, 0.63] : [0.65, 0.73];
  const maxHr = 220 - p.age;
  // Blood pressure and heart medicine can hold heart rate down, so no number is given.
  const heartRate: [number, number] | undefined = p.screening.bloodPressureMeds ? undefined : [Math.round(maxHr * low), Math.round(maxHr * high)];
  const pace = `Talking pace${heartRate ? `, heart rate ${heartRate[0]}–${heartRate[1]}` : ''}`;
  const base = { id: s.id, sport: s.sport, date: s.date, lighterWeek: lighter };

  if (s.sport === 'cycling') {
    let miles = Math.min(rideMiles(easyOnly ? { ...p, experience: 'new' } : p, steps), limit);
    if (less) miles = Math.max(0.5, floorHalf(miles * LIGHTER_SHARE));
    miles = Math.min(miles, floorHalf((p.minutesPerSession / 60) * EASY_MPH));
    const minutes = Math.max(5, Math.round(((miles / EASY_MPH) * 60) / 5) * 5);
    const climbFt = easyOnly ? 0 : Math.round((miles * CLIMB_FT_PER_MILE) / 50) * 50;
    const warm = Math.min(10, Math.round(minutes / 5));
    const steady = Math.max(0, minutes - warm * 2);
    return {
      ...base,
      title: lighter ? 'Lighter ride' : 'Easy ride',
      minutes,
      miles,
      climbFt,
      heartRate,
      steps: [
        { title: `Warm up, ${warm} min`, note: 'Spin lightly on flat road' },
        { title: `Steady riding, ${steady} min`, note: pace },
        climbFt
          ? { title: 'Include gentle climbs', note: `About ${showClimb(climbFt, p.units)} ${climbUnit(p.units)} total, shift down early` }
          : { title: 'Stay on flat ground', note: 'Keep it gentle until your doctor clears harder work' },
        { title: `Cool down, ${warm} min`, note: 'Easy spin, then drink water' },
      ],
      why: s.easeBack
        ? EASE_WHY[s.easeBack]
        : lighter
        ? 'A lighter week lets your body catch up, so next week can build.'
        : 'Easy miles build your base. Distance goes up at most 10% after a week you actually ride.',
    };
  }

  if (s.sport === 'running') {
    if (easyOnly)
      return {
        ...base,
        title: 'Easy walk',
        minutes: 25,
        stage: 0,
        heartRate,
        steps: [
          { title: 'Walk, 25 min', note: `${pace}. No running until your doctor clears it` },
          { title: 'Check in', note: 'Any pain? Record it on Today' },
        ],
        why: 'Walking keeps you moving safely until a doctor clears you to run.',
      };
    let index = Math.min(RUN_STAGES.length - 1, startStage(p) + steps, limit);
    if (less) index = Math.max(0, index - 2);
    while (index > 0 && stageMinutes(index) > p.minutesPerSession) index--;
    const stage = RUN_STAGES[index];
    const same = stage.runs.every((r) => r === stage.runs[0]);
    return {
      ...base,
      title: 'Run and walk',
      minutes: Math.round(stageMinutes(index)),
      stage: index,
      heartRate,
      steps: [
        { title: 'Walk, 5 min', note: 'Brisk but relaxed' },
        same
          ? { title: `Run ${stage.runs[0]} min, walk ${stage.walk} min`, note: `Repeat ${stage.runs.length} times` }
          : { title: `Run ${stage.runs.join(', ')} min`, note: `Walk ${stage.walk} min after each` },
        { title: 'Walk, 5 min', note: 'Let your breathing settle' },
        { title: 'Check in', note: 'Any pain? Record it on Today' },
      ],
      why: s.easeBack ? EASE_WHY[s.easeBack] : 'Walking breaks let your shins and tendons adapt before longer running.',
    };
  }

  // Three sets of every move take about 35 minutes.
  const sets = less || s.easeBack || easyOnly || p.minutesPerSession < 35 ? 2 : 3;
  const moves = MOVES[p.equipment];
  return {
    ...base,
    title: lighter ? 'Full body, lighter week' : 'Full body, beginner',
    minutes: Math.min(p.minutesPerSession, sets === 3 ? 35 : 25),
    steps: moves.map((m) => ({
      moveId: m.id,
      title: m.title,
      note: `${sets} sets of ${m.reps} · ${m.note}`,
    })),
    why: s.easeBack ? EASE_WHY[s.easeBack] : 'Simple moves done well come first. Weight goes up once every rep feels solid.',
  };
}
