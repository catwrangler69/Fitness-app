import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DAY_NAMES, longLabel, weekday } from '../../engine/dates';
import { DISCLAIMER, clearance } from '../../engine/safety';
import { movedMessage } from '../../engine/tone';
import type { PainArea } from '../../engine/types';
import { climbUnit, distanceUnit, showClimb, showDistance } from '../../engine/units';
import { useDay } from '../../store/store';
import { Bar, Button, Card, Choices, Screen, T } from '../../ui/components';
import { colors } from '../../ui/theme';

const AREAS: [PainArea, string][] = [
  ['lower', 'Legs, hips or back'], ['upper', 'Arms or shoulders'], ['chest', 'Chest, breathing or dizziness'],
];
const TITLES = { cycling: 'ride', lifting: 'lifting', running: 'run' };

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T size={30} weight="display" tone="lime">{value}</T>
      <T size={13} tone="lightMuted">{label}</T>
    </View>
  );
}

export default function Today() {
  const { state, dispatch, today, profile, session, notes, targets, eaten, left } = useDay();
  const [askArea, setAskArea] = useState(false);
  const check = state.checkIns[today] ?? {};
  const done = Object.values(state.results).filter((r) => r.date === today && r.status === 'done');
  const title = session
    ? session.status === 'done'
      ? `Today: ${TITLES[session.sport]} done`
      : `Today: ${session.title.toLowerCase()}`
    : done.length
      ? 'Today: workout done'
      : clearance(profile) === 'stop' || state.pain?.area === 'chest'
        ? 'Today: training paused'
        : state.pain
          ? 'Today: rest and recover'
          : 'Today: rest day';
  const units = profile.units;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T tone="muted">{longLabel(today)}</T>
          <T size={28} weight="display">{title}</T>
        </View>
        <Button kind="outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>

      {notes.map((note) => (
        <Card key={note} style={{ backgroundColor: colors.warn }}><T>{note}</T></Card>
      ))}
      {session?.movedFrom && session.status === 'planned' && session.movedFrom < today && state.moves[session.id] !== today && (
        <Card style={{ backgroundColor: colors.tint }}>
          <T>{movedMessage(profile.tone, session.sport, DAY_NAMES[weekday(session.movedFrom)], DAY_NAMES[weekday(today)])}</T>
        </Card>
      )}

      {session && (
        <Card dark>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {session.miles !== undefined && <Stat value={showDistance(session.miles, units)} label={distanceUnit(units)} />}
            {!!session.climbFt && <Stat value={showClimb(session.climbFt, units)} label={`${climbUnit(units)} climbing`} />}
            {session.sport === 'lifting' && <Stat value={session.steps.length} label="moves" />}
            <Stat value={session.minutes} label="minutes" />
          </View>
          {session.heartRate && (
            <T tone="light">Heart rate {session.heartRate[0]}–{session.heartRate[1]}. {session.hard ? 'That is for the harder blocks. Keep the rest easy.' : 'You should be able to hold a conversation.'}</T>
          )}
          <Button kind="lime" label={session.status === 'done' ? 'See what you logged' : 'See the workout'} onPress={() => router.push('/train')} />
        </Card>
      )}

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <T size={34} weight="display">{Math.abs(left.kcal).toLocaleString('en-US')}</T>
            <T tone="muted">{left.kcal >= 0 ? 'calories left' : 'calories over'}</T>
          </View>
          <T size={13} tone="muted">of {targets.kcal.toLocaleString('en-US')}</T>
        </View>
        <Bar share={eaten.kcal / targets.kcal} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {([['protein', colors.protein], ['carbs', colors.carbs], ['fat', colors.fat]] as const).map(([k, color]) => (
            <View key={k} style={{ flex: 1 }}>
              <T size={18} weight="bold" style={{ color }}>{Math.abs(left[k])} g</T>
              <T size={13}>{k} {left[k] >= 0 ? 'left' : 'over'}</T>
            </View>
          ))}
        </View>
        <T size={13} tone="muted">Why this? {targets.why}</T>
        <Button label="Log food" onPress={() => router.push('/add-food')} />
      </Card>

      <Card>
        <T size={15} weight="semi">How did you sleep?</T>
        <Choices value={check.sleep} onChange={(sleep) => dispatch({ type: 'checkIn', date: today, checkIn: { sleep } })}
          options={[['good', 'Good'], ['okay', 'Okay'], ['poor', 'Poor']]} />
        <T size={15} weight="semi">How does your body feel?</T>
        {state.pain ? (
          <T>You reported pain: {AREAS.find(([a]) => a === state.pain?.area)?.[1].toLowerCase()}.</T>
        ) : (
          // A pain report from earlier today that has since cleared is not shown as current.
          <Choices value={askArea ? 'pain' : check.body === 'pain' ? null : check.body}
            onChange={(body) => {
              if (body === 'pain') return setAskArea(true);
              setAskArea(false);
              dispatch({ type: 'checkIn', date: today, checkIn: { body } });
            }}
            options={[['fresh', 'Fresh'], ['sore', 'Sore'], ['pain', 'Pain']]} />
        )}
        {askArea && (
          <>
            <T>Where does it hurt?</T>
            <Choices<PainArea> value={null}
              onChange={(area) => {
                dispatch({ type: 'reportPain', date: today, area });
                setAskArea(false);
              }}
              options={AREAS} />
            <Button kind="link" label="Cancel" onPress={() => setAskArea(false)} />
          </>
        )}
        {state.pain && !askArea && (
          <>
            <Button kind="outline"
              label={state.pain.area === 'chest' ? 'A doctor has cleared me to train' : 'The pain is gone'}
              onPress={() => dispatch({ type: 'clearPain', date: today })} />
            {/* Chest pain only ends with a doctor, never by picking a milder area. */}
            {state.pain.area !== 'chest' && <Button kind="link" label="It hurts somewhere else" onPress={() => setAskArea(true)} />}
          </>
        )}
      </Card>

      <T size={12} tone="muted">{DISCLAIMER}</T>
    </Screen>
  );
}
