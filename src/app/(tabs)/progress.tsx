import { useState } from 'react';
import { View } from 'react-native';
import { addDays, daysBetween, weekStart } from '../../engine/dates';
import { progressSteps, weekPlan } from '../../engine/schedule';
import { fitnessScore } from '../../engine/fitness';
import { GOAL_MILES, RIDE_GOAL, isLighterWeek, mph, rideMiles } from '../../engine/training';
import { KM_PER_MILE, distanceUnit, readWeight, showDistance, showWeight, weightUnit } from '../../engine/units';
import { clearance } from '../../engine/safety';
import { useDay } from '../../store/store';
import { Bar, Button, Card, Field, Screen, T, toNumber } from '../../ui/components';
import { colors } from '../../ui/theme';

const GOAL_NAME = {
  fitness: 'build my fitness', ride20: 'first 20-mile ride', ride50: 'ride 50 miles', run5k: 'first 5K run', run10k: 'run a 10K',
  stronger: 'get stronger', loseWeight: 'lose some weight' };
/** What was logged, to one decimal. Planned distances are rounded to halves instead. */
const loggedDistance = (miles: number, units: 'imperial' | 'metric') => Math.round((units === 'metric' ? miles * KM_PER_MILE : miles) * 10) / 10;
const RUN_GOAL_MINUTES = 35;
const MILES_10K = 6.2;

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

  // Every recorded session counts, even if training days changed since. Missed ones come from the plan,
  // but a week never has more sessions due than planned.
  const results = Object.entries(state.results);
  const completed = done.length;
  let due = results.length;
  for (let w = 0; w < weekCount; w++) {
    const monday = addDays(firstWeek, w * 7);
    const plan = weekPlan(profile, state, monday, today);
    const missed = plan.filter((s) => s.status === 'planned' && s.date < today).length;
    const recorded = results.filter(([id]) => id.startsWith(monday)).length;
    due += Math.min(missed, Math.max(0, plan.length - recorded));
  }

  const rideGoal = RIDE_GOAL[profile.goal] ?? GOAL_MILES;
  const speed = mph(profile);
  const score = fitnessScore(profile, done, today);
  const monthAgo = addDays(today, -28);
  const scoreChange = monthAgo >= profile.startDate ? score - fitnessScore(profile, done.filter((r) => r.date <= monthAgo), monthAgo) : null;

  // Compared in the units shown, so a logged 32 km counts as the 20-mile goal.
  const rideShare = (miles: number) => loggedDistance(miles, units) / showDistance(rideGoal, units);

  const goal = (() => {
    if (profile.goal === 'fitness') {
      return { line: `Fitness score: ${score}`, share: null };
    }
    if (profile.goal === 'run10k') {
      const best = Math.max(0, ...done.filter((r) => r.sport === 'running').map((r) => r.miles ?? 0));
      return { line: `Longest run: ${loggedDistance(best, units)} ${distanceUnit(units)}`, share: best / MILES_10K };
    }
    if (profile.goal === 'ride20' || profile.goal === 'ride50') {
      const best = longest(profile.startDate, addDays(today, 1));
      return { line: `Longest ride: ${loggedDistance(best, units)} ${distanceUnit(units)}`, share: rideShare(best) };
    }
    if (profile.goal === 'run5k') {
      const best = Math.max(0, ...done.filter((r) => r.sport === 'running').map((r) => r.minutes ?? 0));
      return { line: `Longest run session: ${best} min`, share: best / RUN_GOAL_MINUTES };
    }
    if (profile.goal === 'stronger') {
      const lifts = done.filter((r) => r.sport === 'lifting').length;
      return { line: `${lifts} lifting ${lifts === 1 ? 'session' : 'sessions'} done`, share: null };
    }
    return { line: `Weight now: ${showWeight(weightKg, units)} ${weightUnit(units)}`, share: null };
  })();

  const pace = (() => {
    if (profile.goal === 'fitness') return scoreChange === null ? 'It rises with steady training and falls with time off.' : `${scoreChange >= 0 ? 'Up' : 'Down'} ${Math.abs(scoreChange)} in 4 weeks.`;
    if (!RIDE_GOAL[profile.goal] || !profile.targetDate) return null;
    if (rideShare(longest(profile.startDate, addDays(today, 1))) >= 1) return 'You reached your goal.';
    if (clearance(profile) !== 'ok') return 'Distance stays the same until a doctor clears you. You can confirm that in Settings.';
    if (profile.targetDate < today) return 'Your target date has passed. You can set a new one in Settings.';
    if (Math.floor((profile.minutesPerSession / 60) * speed * 2) / 2 < rideGoal) {
      return `A ride this long takes about ${Math.round(((rideGoal / speed) * 60) / 5) * 5} min at an easy pace. Your limit is ${profile.minutesPerSession} min; you can raise it in Settings.`;
    }
    const left = Math.floor(daysBetween(today, profile.targetDate) / 7);
    // Progress so far, then every build week up to the target date, assuming none are missed.
    const monday = weekStart(today);
    const weeksAhead = Math.floor(daysBetween(monday, weekStart(profile.targetDate)) / 7);
    let steps = progressSteps(profile, state, 'cycling', monday);
    let best = 0;
    for (let i = 0; i <= weeksAhead; i++) {
      if (isLighterWeek(weekCount - 1 + i)) continue;
      best = Math.max(best, rideMiles(profile, steps));
      steps++;
    }
    const time = left < 1 ? 'less than a week' : left === 1 ? '1 week' : `${left} weeks`;
    return best >= rideGoal
      ? `On pace: ${time} to go.`
      : `Tight: ${time} may not be enough at a safe build. Consider a later date.`;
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
              <View key={w.index} accessible accessibilityLabel={`Week ${w.index + 1}: ${loggedDistance(w.miles, units)}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <T size={12}>{loggedDistance(w.miles, units)}</T>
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
        {profile.goal !== 'fitness' && stat(String(score), 'fitness score')}
        {stat(`${logged} ${logged === 1 ? 'day' : 'days'}`, 'food logged this week')}
      </View>

      <Card>
        <View style={{ flexDirection: 'row' }}>
          <Field label={`Today's weight, ${weightUnit(units)}`} keyboardType="decimal-pad" value={weight}
            placeholder={String(showWeight(weightKg, units))} onChangeText={setWeight} />
        </View>
        <Button label="Save weight" disabled={enteredKg === null || enteredKg < 35 || enteredKg > 300}
          onPress={() => {
            dispatch({ type: 'logWeight', date: today, kg: enteredKg! });
            setWeight('');
          }} />
        <T size={12} tone="muted">Your food targets use your latest weight. The fitness score is your average daily training over about six weeks: an easy hour adds about 50 points to that day.</T>
      </Card>
    </Screen>
  );
}
