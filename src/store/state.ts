import type { Food, FoodEntry } from '../engine/food';
import { addDays } from '../engine/dates';
import type { Records } from '../engine/schedule';
import type { CheckIn, PainArea, Profile, SessionResult, Tone } from '../engine/types';

export interface AppState extends Records {
  version: 1;
  profile: Profile | null;
  weights: { date: string; kg: number }[];
  entries: FoodEntry[];
  favorites: Food[];
}

export const initialState: AppState = {
  version: 1,
  profile: null,
  weights: [],
  entries: [],
  favorites: [],
  results: {},
  moves: {},
  checkIns: {},
  pain: null,
};

export type Action =
  | { type: 'load'; state: AppState }
  | { type: 'saveProfile'; profile: Profile; today: string; injury: PainArea | null }
  | { type: 'setTone'; tone: Tone }
  | { type: 'setUnits'; units: Profile['units'] }
  | { type: 'setDoctorCleared'; cleared: boolean }
  | { type: 'logWeight'; date: string; kg: number }
  | { type: 'addFood'; date: string; food: Food; servings: number; id: string }
  | { type: 'removeFood'; id: string }
  | { type: 'toggleFavorite'; food: Food }
  | { type: 'checkIn'; date: string; checkIn: CheckIn }
  | { type: 'reportPain'; date: string; area: PainArea }
  | { type: 'clearPain'; date: string }
  | { type: 'recordSession'; id: string; result: SessionResult }
  | { type: 'undoSession'; id: string }
  | { type: 'moveSession'; id: string; date: string }
  | { type: 'reset' };

export const currentWeight = (s: AppState): number =>
  s.weights.length ? s.weights[s.weights.length - 1].kg : (s.profile?.weightKg ?? 0);

export const isFavorite = (s: AppState, food: Food) => s.favorites.some((f) => f.name === food.name && f.serving === food.serving);

const plainFood = ({ name, serving, kcal, protein, carbs, fat }: Food): Food => ({ name, serving, kcal, protein, carbs, fat });

function withWeight(list: AppState['weights'], date: string, kg: number) {
  return [...list.filter((w) => w.date !== date), { date, kg }].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * `hurt` stays on the day even if the user later taps Fresh, so that week never counts as progress.
 * Chest pain is never replaced by a milder area; only clearing it ends the stop.
 */
function withPain(s: AppState, date: string, area: PainArea): Pick<AppState, 'pain' | 'checkIns'> {
  return {
    pain: s.pain?.area === 'chest' ? s.pain : { area, since: s.pain?.since ?? date },
    checkIns: { ...s.checkIns, [date]: { ...s.checkIns[date], body: 'pain', hurt: true } },
  };
}

export function reducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'load':
      return a.state;
    case 'saveProfile': {
      const changed = !s.profile || a.profile.weightKg !== currentWeight(s);
      return {
        ...s,
        profile: a.profile,
        weights: changed ? withWeight(s.weights, a.today, a.profile.weightKg) : s.weights,
        ...(a.injury && withPain(s, a.today, a.injury)),
      };
    }
    case 'setTone':
      return s.profile ? { ...s, profile: { ...s.profile, tone: a.tone } } : s;
    case 'setUnits':
      return s.profile ? { ...s, profile: { ...s.profile, units: a.units } } : s;
    case 'setDoctorCleared':
      return s.profile ? { ...s, profile: { ...s.profile, doctorCleared: a.cleared } } : s;
    case 'logWeight':
      return { ...s, weights: withWeight(s.weights, a.date, a.kg) };
    case 'addFood':
      return { ...s, entries: [...s.entries, { ...plainFood(a.food), id: a.id, date: a.date, servings: a.servings }] };
    case 'removeFood':
      return { ...s, entries: s.entries.filter((e) => e.id !== a.id) };
    case 'toggleFavorite':
      return {
        ...s,
        favorites: isFavorite(s, a.food)
          ? s.favorites.filter((f) => !(f.name === a.food.name && f.serving === a.food.serving))
          : [...s.favorites, plainFood(a.food)],
      };
    case 'checkIn':
      return { ...s, checkIns: { ...s.checkIns, [a.date]: { ...s.checkIns[a.date], ...a.checkIn } } };
    case 'reportPain':
      return { ...s, ...withPain(s, a.date, a.area) };
    case 'clearPain': {
      if (!s.pain) return s;
      // Mark every day the pain lasted, so none of those weeks counts towards progression.
      const checkIns = { ...s.checkIns };
      for (let d = s.pain.since; d <= a.date; d = addDays(d, 1)) checkIns[d] = { ...checkIns[d], hurt: true };
      return { ...s, pain: null, checkIns };
    }
    case 'recordSession':
      return { ...s, results: { ...s.results, [a.id]: a.result } };
    case 'undoSession': {
      const results = { ...s.results };
      delete results[a.id];
      return { ...s, results };
    }
    case 'moveSession':
      return { ...s, moves: { ...s.moves, [a.id]: a.date } };
    case 'reset':
      return initialState;
  }
}

/** Reads saved data. Throws on anything unrecognised, so it is never silently overwritten. */
export function parseSaved(raw: string): AppState {
  const data = JSON.parse(raw);
  if (!data || data.version !== 1) throw new Error('Unrecognised saved data');
  return { ...initialState, ...data };
}
