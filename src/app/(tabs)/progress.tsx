import { useState } from 'react';
import { View } from 'react-native';
import { addDays, daysBetween, weekStart } from '../../engine/dates';
import { weekPlan } from '../../engine/schedule';
import { GOAL_MILES, isLighterWeek, rideMiles } from '../../engine/training';
import { distanceUnit, readWeight, showDistance, showWeight, weightUnit } from '../../engine/units';
import { useDay } from '../../store/store';
import { Bar, Button, Card, Field, Screen, T, toNumber } from '../../ui/components';
import { colors } from '../../ui/theme';

const GOAL_NAME = { ride20: 'first 20-mile ride', run5k: 'first 5K run', stronger: 'get stronger', loseWeight: 'lose some weight' };
const RUN_GOAL_MINUTES = 35;

export default function Progress() {
  const { state, dispatch, today, profile, weightKg } = useDay();
  const units = profile.units;
  const [weight, setWeight] = useState('');
  const done = Object.values(state.results).filter((r) => r.status === 'done');
  const longest = (from: string, to: string) =>
    Math.max(0, ...done.filter((r) => r.sport === 'cycling' && r.date >= from && r.date < to).map((r) => r.miles ?? 0));

  const firstWeek = weekStart(profile.startDate);
  const weekCount = Math.floor(daysBetween(firstWeek, weekStart(today)) / 7) + 1;
  const weeks = Array.from({ length: Math.min(5, weekCount) }, (_, i) => {
    const index = weekCount - Math.min(5, weekCount) + i;
    const start = addDays(firstWeek, index * 7);
    return { index, miles: longest(start, addDays(start, 7)) };
  });
  const top = Math.max(1, ...weeks.map((w) => w.miles));

  // Sessions up to today, over the whole plan.
  let due = 0;
  let completed = 0;
  for (let w = 0; w < weekCount; w++) {
    const monday = addDays(firstWeek, w * 7);
    for (const s of weekPlan(profile, state, monday, today)) {
      if (s.status === 'done') completed++;
      if (s.status !== 'planned' || s.date < today) due++;
    }
  }

  const goal = (() => {
    if (profile.goal === 'ride20') {
      const best = longest(profile.startDate, addDays(today, 1));
      return { line: `Longest ride: ${showDistance(best, units)} ${distanceUnit(units)}`, share: best / GOAL_MILES };
    }
    if (profile.goal === 'run5k') {
      const best = Math.max(0, ...done.filter((r) => r.sport === 'running').map((r) => r.minutes ?? 0));
      return { line: `Longest run session: ${best} min`, share: best / RUN_GOAL_MINUTES };
    }
    if (profile.goal === 'stronger') {
      const lifts = done.filter((r) => r.sport === 'lifting').length;
      return { line: `${lifts} lifting sessions done`, share: null };
    }
    return { line: `Weight now: ${showWeight(weightKg, units)} ${weightUnit(units)}`, share: null };
  })();

  const pace = (() => {
    if (profile.goal !== 'ride20' || !profile.targetDate) return null;
    const left = Math.max(0, Math.floor(daysBetween(today, profile.targetDate) / 7));
    // Build weeks still to come, assuming none are missed.
    const steps = Array.from({ length: weekCount - 1 + left }, (_, i) => i).filter((i) => !isLighterWeek(i)).length;
    return rideMiles(profile, steps) >= GOAL_MILES
      ? `On pace: ${left} weeks to go.`
      : `Tight: ${left} weeks may not be enough at a safe build. Consider a later date.`;
  })();

  const first = state.weights[0]?.kg ?? weightKg;
  const change = showWeight(weightKg, units) - showWeight(first, units);
  const logged = new Set(state.entries.filter((e) => e.date >= weekStart(today)).map((e) => e.date)).size;
  const entered = toNumber(weight);
  const enteredKg = entered === null ? null : readWeight(entered, units);

  const stat = (value: string, label: string) => (
    <Card style={{ flexGrow: 1, flexBasis: '45%' }}>
      <T size={24} weight="display">{value}</T>
      <T size={13} tone="muted">{label}</T>
    </Card>
  );

  return (
    <Screen>
      <T size={28} weight="display">Your progress</T>
      <Card dark>
        <T tone="lightMuted">Goal: {GOAL_NAME[profile.goal]}</T>
        <T size={24} weight="display" tone="light">{goal.line}</T>
        {goal.share !== null && <Bar dark share={goal.share} />}
        {pace && <T tone="lime">{pace}</T>}
      </Card>

      {profile.sports.includes('cycling') && (
        <Card>
          <T size={15} weight="bold">Longest ride by week ({distanceUnit(units)})</T>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 130 }}>
            {weeks.map((w) => (
              <View key={w.index} accessible accessibilityLabel={`Week ${w.index + 1}: ${showDistance(w.miles, units)}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <T size={12}>{showDistance(w.miles, units)}</T>
                <View style={{ width: '100%', maxWidth: 40, borderRadius: 6, height: 4 + (w.miles / top) * 76, backgroundColor: isLighterWeek(w.index) ? colors.border : colors.green }} />
                <T size={12}>{isLighterWeek(w.index) ? 'Easy' : `W${w.index + 1}`}</T>
              </View>
            ))}
          </View>
        </Card>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {stat(`${completed} of ${Math.max(due, completed)}`, 'workouts done')}
        {stat(`${change > 0 ? '+' : ''}${Math.round(change * 10) / 10} ${weightUnit(units)}`, 'weight change')}
        {stat(`${logged} ${logged === 1 ? 'day' : 'days'}`, 'food logged this week')}
      </View>

      <Card>
        <Field label={`Today's weight, ${weightUnit(units)}`} keyboardType="decimal-pad" value={weight}
          placeholder={String(showWeight(weightKg, units))} onChangeText={setWeight} />
        <Button label="Save weight" disabled={enteredKg === null || enteredKg < 35 || enteredKg > 300}
          onPress={() => {
            dispatch({ type: 'logWeight', date: today, kg: enteredKg! });
            setWeight('');
          }} />
        <T size={12} tone="muted">Your food targets use your latest weight.</T>
      </Card>
    </Screen>
  );
}
