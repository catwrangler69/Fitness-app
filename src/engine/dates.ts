/** Dates are local calendar days written as YYYY-MM-DD. Arithmetic is done in UTC so daylight saving never shifts a day. */

export function toISO(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function utc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(iso: string, n: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday. */
export function weekday(iso: string): number {
  return (utc(iso).getUTCDay() + 6) % 7;
}

const mondays = new Map<string, string>();

/** The Monday of this week. Remembered, because the plan looks up every logged day many times. */
export function weekStart(iso: string): string {
  let monday = mondays.get(iso);
  if (!monday) mondays.set(iso, (monday = addDays(iso, -weekday(iso))));
  return monday;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function longLabel(iso: string): string {
  const d = utc(iso);
  return `${DAY_NAMES[weekday(iso)]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
