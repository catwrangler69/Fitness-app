import { dayTargets, type DayTargets } from './nutrition';
import type { WorkoutEffort } from './burn';
import { adjustForToday, weekPlan, type Records, type PlannedSession } from './schedule';
import type { Profile } from './types';

export interface DayView {
  /** The session to show, after any adjustment. Null on rest days and when training is paused. */
  session: PlannedSession | null;
  notes: string[];
  targets: DayTargets;
}

/** Everything about one day: the training plan decides the food targets. */
export function dayView(p: Profile, weightKg: number, records: Records, today: string): DayView {
  const plan = weekPlan(p, records, today, today);
  const todays = plan.find((s) => s.date === today) ?? null;
  const { session, notes } = adjustForToday(p, records, todays);

  // Food follows what was actually done. Planned work counts until it is done or skipped.
  const efforts: WorkoutEffort[] = Object.values(records.results)
    .filter((r) => r.date === today && r.status === 'done')
    .map((r) => ({ sport: r.sport, minutes: r.minutes ?? 0, avgHr: r.avgHr, avgWatts: r.avgWatts }));
  if (session && session.status === 'planned') efforts.push({ sport: session.sport, minutes: session.minutes });

  return { session, notes, targets: dayTargets(p, weightKg, efforts) };
}
