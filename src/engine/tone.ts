import type { Sport, Tone } from './types';

/** Tone changes the wording only. Targets and safety rules stay the same. */
export const TONES: Record<Tone, { label: string; note: string }> = {
  encouraging: { label: 'Encouraging', note: 'Supportive, celebrates progress' },
  tough: { label: 'Tough', note: 'Direct, holds you to it' },
  numbers: { label: 'Just the numbers', note: 'Data only, no pep talk' },
};

const NOUN: Record<Sport, string> = { cycling: 'ride', lifting: 'lifting', running: 'run' };

export function movedMessage(tone: Tone, sport: Sport, from: string, to: string): string {
  const noun = NOUN[sport];
  if (tone === 'tough') return `You missed ${from}'s ${noun}. ${to}, no excuses. Get it done.`;
  if (tone === 'numbers') return `${noun[0].toUpperCase()}${noun.slice(1)}: ${from} moved to ${to}.`;
  return `No worries, life happens. Your ${noun} from ${from} works just as well on ${to}.`;
}
