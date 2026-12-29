import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { DAY_NAMES, addDays, daysBetween, longLabel, weekStart, weekday } from '../../engine/dates';
import { adjustForToday, liftSuggestion, moveOptions, weekPlan, type PlannedSession } from '../../engine/schedule';
import { findMove } from '../../engine/training';
import type { Sport } from '../../engine/types';
import { KM_PER_MILE, climbUnit, distanceUnit, readDistance, readWeight, showClimb, showDistance, showWeight, weightUnit } from '../../engine/units';
import { useDay } from '../../store/store';
import { Button, Card, Choice, Choices, Field, Screen, Segmented, T, toNumber } from '../../ui/components';
import { colors } from '../../ui/theme';

/** What was logged, to one decimal. Planned distances are rounded to halves instead. */
const loggedDistance = (miles: number, units: 'imperial' | 'metric') => Math.round((units === 'metric' ? miles * KM_PER_MILE : miles) * 10) / 10;
const LABEL: Record<Sport, string> = { cycling: 'Ride', lifting: 'Lift', running: 'Run' };

export default function Train() {
  const day = useDay();
  const { state, today, profile } = day;
  const thisWeek = weekPlan(profile, state, today, today);
  const nextMonday = addDays(weekStart(today), 7);
  const nextWeek = weekPlan(profile, state, nextMonday, today);
  // On Monday, last night's unlogged session is still offered.
  const yesterday = addDays(today, -1);
  const late = weekStart(yesterday) === weekStart(today)
    ? []
    : weekPlan(profile, state, yesterday, yesterday).filter((s) => s.date === yesterday);
  const all = [...late, ...thisWeek, ...nextWeek].sort((a, b) => a.date.localeCompare(b.date));
  // Today's session stays in view after it is done, so the result and Undo do not disappear.
  const upNext = all.find((s) => s.date === today) ?? all.find((s) => s.status === 'planned' && s.date >= today) ?? all[0];

  const [choice, setChoice] = useState<{ on: string; sport: Sport; id?: string } | null>(null);
  // A choice made on an earlier day no longer applies, nor does a sport that was removed in Settings.
  const picked = choice && choice.on === today && profile.sports.includes(choice.sport) ? choice : null;
  const pick = (sport: Sport, id?: string) => setChoice({ on: today, sport, id });
  const sport = picked?.sport ?? upNext?.sport ?? profile.sports[0];
  const ofSport = all.filter((s) => s.sport === sport);
  const planned =
    ofSport.find((s) => s.id === picked?.id) ??
    ofSport.find((s) => s.date === today) ??
    ofSport.find((s) => s.status === 'planned' && s.date >= today) ??
    ofSport[0];
  const adjusted = planned?.status === 'planned' ? adjustForToday(profile, state, planned) : null;
  const shown = adjusted ? adjusted.session : planned;

  return (
    <Screen>
      <T size={28} weight="display">Your workouts</T>
      {profile.sports.length > 1 && (
        <Segmented value={sport} onChange={(s) => pick(s)} options={profile.sports.map((s) => [s, LABEL[s]] as const)} />
      )}
      {ofSport.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ofSport.map((s) => (
            <Choice key={s.id} selected={s.id === planned?.id} onPress={() => pick(sport, s.id)}
              label={`${s.date >= nextMonday ? 'Next ' : s.date < weekStart(today) ? 'Last ' : ''}${DAY_NAMES[weekday(s.date)].slice(0, 3)}${s.status === 'done' ? ' ✓' : s.status === 'skipped' ? ' –' : ''}`} />
          ))}
        </View>
      )}
      {!planned && <Card><T>No {LABEL[sport].toLowerCase()} sessions in the next two weeks. You can add training days in Settings.</T></Card>}
      {adjusted?.notes.map((n) => (
        <Card key={n} style={{ backgroundColor: colors.warn }}><T>{n}</T></Card>
      ))}
      {shown && (
        // The key resets the form when another session is shown, or when a check-in or Settings changes this one.
        <Workout key={[shown.id, shown.status, profile.units, shown.minutes, shown.miles, ...shown.steps.map((s) => s.title)].join('|')}
          session={shown} day={day} all={all} onRecord={() => pick(shown.sport, shown.id)} />
      )}
    </Screen>
  );
}

/** An optional number: empty is fine, anything typed must be in range. */
const fits = (text: string, min: number, max: number) => {
  const n = toNumber(text);
  return !text.trim() || (n !== null && n >= min && n <= max);
};

function Workout({ session, day, all, onRecord }: {
  session: PlannedSession;
  day: ReturnType<typeof useDay>;
  all: PlannedSession[];
  onRecord: () => void;
}) {
  const { state, dispatch, today, profile } = day;
  const units = profile.units;
  const [ticked, setTicked] = useState<number[]>([]);
  const [minutes, setMinutes] = useState(String(session.minutes));
  const [distance, setDistance] = useState(session.miles === undefined ? '' : String(showDistance(session.miles, units)));
  const [hr, setHr] = useState('');
  const [watts, setWatts] = useState('');
  const [when, setWhen] = useState<'today' | 'yesterday'>('today');
  const [moving, setMoving] = useState(false);

  const weighted = session.steps.filter((s) => s.moveId && s.moveId !== 'plank' && profile.equipment !== 'bodyweight');
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(weighted.map((s) => [s.moveId!, String(liftSuggestion(profile, state, s.moveId!, today) ?? '')])),
  );
  const [solid, setSolid] = useState<Record<string, boolean>>({});

  const yesterday = addDays(today, -1);
  const late = weekStart(session.date) < weekStart(today) && session.date === yesterday;
  const canBackdate = !late && yesterday >= profile.startDate && weekStart(yesterday) === weekStart(today);
  const result = state.results[session.id];
  // The plan week is in the id. The date can differ when next week's session is done early.
  const thisWeek = session.id.startsWith(weekStart(today));
  const others = all.filter((s) => s.id !== session.id);
  const taken = new Set(others.map((s) => s.date));
  // Lifting and running need a rest day in between.
  const tooClose = (s: PlannedSession, date: string, rest: PlannedSession[]) =>
    s.sport !== 'cycling' &&
    rest.some((o) => o.id !== s.id && o.sport === s.sport && (o.status === 'done' || (o.status === 'planned' && o.date >= today)) && Math.abs(daysBetween(o.date, date)) < 2);
  const freeDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i)).filter(
    (d) => d >= today && !taken.has(d) && !tooClose(session, d, others),
  );
  const moveDays = moveOptions(profile, state, session.id, today);
  const minutesValue = toNumber(minutes);

  const valid =
    !!minutesValue && minutesValue <= 600 &&
    fits(distance, 0, 300) && fits(hr, 40, 230) && fits(watts, 1, 600) &&
    Object.values(weights).every((w) => fits(w, 0, 1000));

  const record = (status: 'done' | 'skipped') => {
    const toToday = status === 'done' && when === 'today' && !late;
    // Doing a later session today swaps it with the one planned for today, so the day never holds two.
    const bumped = thisWeek && toToday && session.date > today ? others.find((s) => s.date === today && s.status === 'planned') : undefined;
    if (bumped && !tooClose(bumped, session.date, [...others, { ...session, date: today, status: 'done' }])) {
      dispatch({ type: 'moveSession', id: bumped.id, date: session.date });
      dispatch({ type: 'moveSession', id: session.id, date: today });
    }
    const shown = toNumber(distance);
    dispatch({
      type: 'recordSession',
      id: session.id,
      result: {
        status,
        sport: session.sport,
        // A skipped session keeps its day, so it never hides what is planned today.
        date: status === 'skipped' ? session.date : toToday ? today : yesterday,
        ...(status === 'done' && {
          minutes: minutesValue ?? session.minutes,
          miles: shown === null ? undefined : readDistance(shown, units),
          stage: session.stage,
          hard: session.hard,
          avgHr: toNumber(hr) ?? undefined,
          avgWatts: toNumber(watts) ?? undefined,
          lifts: weighted.flatMap((s) => {
            const w = toNumber(weights[s.moveId!] ?? '');
            return w ? [{ moveId: s.moveId!, weightKg: readWeight(w, units), solid: !!solid[s.moveId!] }] : [];
          }),
        }),
      },
    });
    onRecord();
  };

  const undo = () => {
    dispatch({ type: 'undoSession', id: session.id });
    // Another session may have been moved to its day in the meantime. Missed ones find a new day by themselves.
    const back = state.moves[session.id] ?? session.movedFrom ?? session.date;
    if (thisWeek && others.some((s) => s.status === 'planned' && state.moves[s.id] === back) && freeDays.length) dispatch({ type: 'moveSession', id: session.id, date: freeDays[0] });
    onRecord();
  };

  const summary = [
    session.miles !== undefined && `${showDistance(session.miles, units)} ${distanceUnit(units)}`,
    session.climbFt ? `${showClimb(session.climbFt, units)} ${climbUnit(units)}` : false,
    session.sport === 'lifting' && `${session.steps.length} ${session.steps.length === 1 ? 'move' : 'moves'}`,
    `${session.minutes} min`,
    session.heartRate && `${session.heartRate[0]}–${session.heartRate[1]} bpm`,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <Card dark>
        <T size={13} tone="lightMuted">{session.date === today ? 'Today' : longLabel(session.date)}</T>
        <T size={24} weight="display" tone="light">{session.title}</T>
        <T size={15} weight="semi" tone="lime">{summary}</T>
      </Card>

      {session.steps.map((s, i) => {
        const on = ticked.includes(i) || result?.status === 'done';
        return (
          <Card key={s.title}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              disabled={!!result}
              onPress={() => setTicked(ticked.includes(i) ? ticked.filter((x) => x !== i) : [...ticked, i])}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 }}
            >
              <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.green, backgroundColor: on ? colors.green : colors.card, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" tone="light">{on ? '✓' : ''}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T size={15} weight="semi">{s.title}</T>
                <T size={13} tone="muted">{s.note}</T>
              </View>
            </Pressable>
            {!result && weighted.some((w) => w.moveId === s.moveId) && (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                <Field label={`${s.title} weight, ${weightUnit(units)}`} keyboardType="decimal-pad" value={weights[s.moveId!] ?? ''}
                  placeholder="Start light" onChangeText={(v) => setWeights({ ...weights, [s.moveId!]: v })} />
                <Choice label="All reps solid" selected={!!solid[s.moveId!]} onPress={() => setSolid({ ...solid, [s.moveId!]: !solid[s.moveId!] })} />
              </View>
            )}
          </Card>
        );
      })}

      <Card style={{ backgroundColor: colors.tint }}>
        <T><T weight="bold">Why this? </T>{session.why}</T>
      </Card>

      {result ? (
        <Card>
          <T size={16} weight="bold">{result.status === 'done' ? 'Done ✓' : 'Skipped'}</T>
          <T tone="muted">
            {[
              longLabel(result.date),
              result.minutes !== undefined && `${result.minutes} min`,
              result.miles !== undefined && `${loggedDistance(result.miles, units)} ${distanceUnit(units)}`,
              result.avgHr && `${result.avgHr} bpm`,
              result.avgWatts && `${result.avgWatts} W`,
              ...(result.lifts ?? []).map((l) => `${findMove(l.moveId)?.title ?? 'Lift'} ${showWeight(l.weightKg, units)} ${weightUnit(units)}`),
            ].filter(Boolean).join(' · ')}
          </T>
          <Button kind="outline" label="Undo" onPress={undo} />
        </Card>
      ) : (
        <Card>
          <T size={16} weight="bold">{late ? 'Did you do this yesterday?' : 'How did it go?'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }}>
            <Field label="Minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} />
            {session.sport !== 'lifting' && (
              <>
                <Field label={`Distance, ${distanceUnit(units)}`} keyboardType="decimal-pad" value={distance} onChangeText={setDistance} />
                <Field label="Heart rate (optional)" keyboardType="number-pad" value={hr} onChangeText={setHr} />
              </>
            )}
            {session.sport === 'cycling' && <Field label="Power, W (optional)" keyboardType="number-pad" value={watts} onChangeText={setWatts} />}
          </View>
          {canBackdate && <Choices value={when} onChange={setWhen} options={[['today', 'I did it today'], ['yesterday', 'Yesterday']]} />}
          {!valid && <T tone="muted">Something above is missing or looks too high or too low. Check it to continue.</T>}
          <Button label="Mark as done" disabled={!valid} onPress={() => record('done')} />
          {thisWeek && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" label="Move" style={{ flex: 1 }} onPress={() => setMoving(!moving)} />
              <Button kind="outline" label="Skip" style={{ flex: 1 }} onPress={() => record('skipped')} />
            </View>
          )}
          {moving && (
            moveDays.length ? (
              <Choices<string> value={null} options={moveDays.map((d) => [d, DAY_NAMES[weekday(d)].slice(0, 3)] as const)}
                onChange={(date) => {
                  dispatch({ type: 'moveSession', id: session.id, date });
                  setMoving(false);
                }} />
            ) : (
              <T tone="muted">No free day with enough rest left this week. Skipping is fine; sessions are never doubled up.</T>
            )
          )}
        </Card>
      )}
    </>
  );
}
