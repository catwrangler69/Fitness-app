import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { DAY_NAMES, addDays, longLabel, weekStart, weekday } from '../../engine/dates';
import { adjustForToday, weekPlan, type PlannedSession } from '../../engine/schedule';
import { nextWeight } from '../../engine/training';
import type { LiftResult, Sport } from '../../engine/types';
import { climbUnit, distanceUnit, readDistance, readWeight, showClimb, showDistance, showWeight, weightUnit } from '../../engine/units';
import { useDay } from '../../store/store';
import { Button, Card, Choice, Choices, Field, Screen, Segmented, T, toNumber } from '../../ui/components';
import { colors } from '../../ui/theme';

const LABEL: Record<Sport, string> = { cycling: 'Ride', lifting: 'Lift', running: 'Run' };

export default function Train() {
  const day = useDay();
  const { state, today, profile } = day;
  const thisWeek = weekPlan(profile, state, today, today);
  const nextMonday = addDays(weekStart(today), 7);
  const nextWeek = weekPlan(profile, state, nextMonday, today);
  const all = [...thisWeek, ...nextWeek];
  const upNext = all.find((s) => s.status === 'planned' && s.date >= today) ?? all[0];

  const [picked, setPicked] = useState<{ sport?: Sport; id?: string }>({});
  const sport = picked.sport ?? upNext?.sport ?? profile.sports[0];
  const ofSport = all.filter((s) => s.sport === sport);
  const planned =
    ofSport.find((s) => s.id === picked.id) ??
    ofSport.find((s) => s.date === today) ??
    ofSport.find((s) => s.status === 'planned' && s.date >= today) ??
    ofSport[0];
  const adjusted = planned && planned.date >= today && planned.status === 'planned' ? adjustForToday(profile, state, planned) : null;

  return (
    <Screen>
      <T size={28} weight="display">Your workouts</T>
      {profile.sports.length > 1 && (
        <Segmented value={sport} onChange={(s) => setPicked({ sport: s })} options={profile.sports.map((s) => [s, LABEL[s]] as const)} />
      )}
      {ofSport.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ofSport.map((s) => (
            <Choice key={s.id} selected={s.id === planned?.id} onPress={() => setPicked({ sport, id: s.id })}
              label={`${s.date >= nextMonday ? 'Next ' : ''}${DAY_NAMES[weekday(s.date)].slice(0, 3)}${s.status === 'done' ? ' ✓' : s.status === 'skipped' ? ' –' : ''}`} />
          ))}
        </View>
      )}
      {!planned && <Card><T>No {LABEL[sport].toLowerCase()} sessions in the next two weeks. You can add training days in Settings.</T></Card>}
      {adjusted?.notes.map((n) => (
        <Card key={n} style={{ backgroundColor: colors.warn }}><T>{n}</T></Card>
      ))}
      {planned && (!adjusted || adjusted.session) && (
        // The key resets the form when another session is shown.
        <Workout key={`${planned.id}:${planned.status}`} session={adjusted?.session ?? planned} day={day} week={thisWeek} />
      )}
    </Screen>
  );
}

function Workout({ session, day, week }: { session: PlannedSession; day: ReturnType<typeof useDay>; week: PlannedSession[] }) {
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
  const lastLift = (moveId: string): LiftResult | undefined =>
    Object.values(state.results)
      .filter((r) => r.status === 'done')
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((r) => r.lifts ?? [])
      .find((l) => l.moveId === moveId);
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(weighted.map((s) => [s.moveId!, String(nextWeight(s.moveId!, lastLift(s.moveId!), units) ?? '')])),
  );
  const [solid, setSolid] = useState<Record<string, boolean>>({});

  const yesterday = addDays(today, -1);
  const canBackdate = yesterday >= profile.startDate && weekStart(yesterday) === weekStart(today);
  const result = state.results[session.id];
  const thisWeek = weekStart(session.date) === weekStart(today);
  const taken = new Set(week.filter((s) => s.id !== session.id).map((s) => s.date));
  const moveDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i)).filter(
    (d) => d >= today && d !== session.date && !taken.has(d),
  );
  const minutesValue = toNumber(minutes);

  const record = (status: 'done' | 'skipped') => {
    const shown = toNumber(distance);
    dispatch({
      type: 'recordSession',
      id: session.id,
      result: {
        status,
        sport: session.sport,
        date: status === 'done' && when === 'yesterday' ? yesterday : today,
        ...(status === 'done' && {
          minutes: minutesValue ?? session.minutes,
          miles: shown === null ? undefined : readDistance(shown, units),
          avgHr: toNumber(hr) ?? undefined,
          avgWatts: toNumber(watts) ?? undefined,
          lifts: weighted.flatMap((s) => {
            const w = toNumber(weights[s.moveId!] ?? '');
            return w ? [{ moveId: s.moveId!, weightKg: readWeight(w, units), solid: !!solid[s.moveId!] }] : [];
          }),
        }),
      },
    });
  };

  const summary = [
    session.miles !== undefined && `${showDistance(session.miles, units)} ${distanceUnit(units)}`,
    session.climbFt ? `${showClimb(session.climbFt, units)} ${climbUnit(units)}` : false,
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
              result.miles !== undefined && `${showDistance(result.miles, units)} ${distanceUnit(units)}`,
              result.avgHr && `${result.avgHr} bpm`,
              result.avgWatts && `${result.avgWatts} W`,
              ...(result.lifts ?? []).map((l) => `${showWeight(l.weightKg, units)} ${weightUnit(units)}`),
            ].filter(Boolean).join(' · ')}
          </T>
          <Button kind="outline" label="Undo" onPress={() => dispatch({ type: 'undoSession', id: session.id })} />
        </Card>
      ) : (
        <Card>
          <T size={16} weight="bold">How did it go?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
          <Button label="Mark as done" disabled={!minutesValue || minutesValue > 600} onPress={() => record('done')} />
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
              <T tone="muted">No free day left this week. Skipping is fine; sessions are never doubled up.</T>
            )
          )}
        </Card>
      )}
    </>
  );
}
