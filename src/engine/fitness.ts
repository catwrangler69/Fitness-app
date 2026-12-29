import { addDays, daysBetween } from './dates';
import type { Profile, SessionResult } from './types';

/** Easy riding or running earns about 50 points an hour, harder work more, lifting less. */
export function trainingPoints(p: Profile, r: SessionResult): number {
  if (r.status !== 'done' || !r.minutes) return 0;
  let intensity = r.sport === 'lifting' ? 0.6 : r.hard ? 0.8 : 0.7;
  if (r.avgHr && r.sport !== 'lifting' && !p.screening.bloodPressureMeds) {
    // 87% of maximum heart rate counts as full effort for an hour.
    intensity = Math.min(1.1, Math.max(0.5, r.avgHr / (0.87 * (220 - p.age))));
  }
  return (r.minutes / 60) * intensity ** 2 * 100;
}

const DAYS = 42;

/**
 * Fitness score: a six-week rolling average of daily training points. It rises with steady training and
 * falls with time off. People who already train start from the week they described in setup.
 */
export function fitnessScore(p: Profile, results: SessionResult[], date: string): number {
  const c = p.experience === 'regular' ? p.current : undefined;
  const hours = c ? ((c.rideMiles ?? 0) / (c.mph ?? 1)) * (c.ridesPerWeek ?? 0) + ((c.runMinutes ?? 0) / 60) * (c.runsPerWeek ?? 0) : 0;
  let score = (hours * 49) / 7;
  const byDay = new Map<string, number>();
  for (const r of results) byDay.set(r.date, (byDay.get(r.date) ?? 0) + trainingPoints(p, r));
  const span = daysBetween(p.startDate, date);
  for (let i = 0; i <= span; i++) {
    const day = addDays(p.startDate, i);
    // Today only counts once something is logged, so the score does not dip every morning.
    if (i === span && !byDay.has(day)) break;
    score += ((byDay.get(day) ?? 0) - score) / DAYS;
  }
  return Math.round(score);
}
