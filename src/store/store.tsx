import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from 'react';
import { AppState as Lifecycle, Text, View } from 'react-native';
import { toISO } from '../engine/dates';
import { dayView } from '../engine/day';
import { total, remaining } from '../engine/food';
import type { Profile } from '../engine/types';
import { currentWeight, initialState, parseSaved, reducer, type Action, type AppState } from './state';

const KEY = 'coach:state';

const Context = createContext<{ state: AppState; dispatch: (a: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) dispatch({ type: 'load', state: parseSaved(raw) });
        setReady(true);
      })
      .catch(() => setError('Your saved data could not be read. Nothing was changed. Close the app and open it again.'));
  }, []);

  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => setError('Your latest change could not be saved.'));
  }, [state, ready]);

  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text style={{ textAlign: 'center' }}>{error ?? 'Loading…'}</Text>
      </View>
    );
  }
  return (
    <Context.Provider value={{ state, dispatch }}>
      {children}
      {error ? <Text style={{ padding: 12, backgroundColor: '#FFF1D6' }}>{error}</Text> : null}
    </Context.Provider>
  );
}

export function useStore() {
  const value = useContext(Context);
  if (!value) throw new Error('StoreProvider is missing');
  return value;
}

/** Today's date, refreshed when the app comes back to the screen and once a minute. */
export function useToday(): string {
  const [today, setToday] = useState(() => toISO(new Date()));
  useEffect(() => {
    const update = () => setToday(toISO(new Date()));
    const sub = Lifecycle.addEventListener('change', update);
    const timer = setInterval(update, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  return today;
}

/** Today's plan, targets and food in one place. Only use on screens that require a profile. */
export function useDay() {
  const { state, dispatch } = useStore();
  const today = useToday();
  const profile = state.profile as Profile;
  const weightKg = currentWeight(state);
  const view = dayView(profile, weightKg, state, today);
  const entries = state.entries.filter((e) => e.date === today);
  const eaten = total(entries);
  const left = remaining(view.targets, eaten);
  return { state, dispatch, today, profile, weightKg, entries, eaten, left, ...view };
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
