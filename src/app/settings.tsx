import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DISCLAIMER, clearance } from '../engine/safety';
import { TONES, movedMessage } from '../engine/tone';
import type { Tone } from '../engine/types';
import { useStore } from '../store/store';
import { Button, Card, Choice, Choices, Screen, T } from '../ui/components';

export default function Settings() {
  const { state, dispatch } = useStore();
  const [erasing, setErasing] = useState(false);
  const p = state.profile;
  if (!p) return <Redirect href="/setup" />;
  const flagged = clearance({ ...p, doctorCleared: false }) !== 'ok';

  return (
    <Screen bottomInset>
      <Button kind="link" label="‹ Back" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))} />
      <T size={28} weight="display">Settings</T>

      <T size={16} weight="bold">Coach tone</T>
      <View style={{ gap: 8 }}>
        {(Object.keys(TONES) as Tone[]).map((t) => (
          <Choice key={t} selected={p.tone === t} label={`${TONES[t].label}: ${TONES[t].note}`} onPress={() => dispatch({ type: 'setTone', tone: t })} />
        ))}
      </View>
      <Card dark>
        <T size={12} tone="lightMuted">After a missed lifting day, your coach says:</T>
        <T tone="light">{movedMessage(p.tone, 'lifting', 'Thursday', 'Friday')}</T>
      </Card>

      <T size={16} weight="bold">Units</T>
      <Choices value={p.units} onChange={(units) => dispatch({ type: 'setUnits', units })} options={[['imperial', 'lb and miles'], ['metric', 'kg and km']]} />

      {flagged && (
        <Card>
          <T weight="bold">Health check</T>
          <T>You answered yes to a health question. Confirm below only after a doctor has said exercise is safe for you.</T>
          <Choice selected={p.doctorCleared} label={p.doctorCleared ? '✓ A doctor has cleared me' : 'A doctor has cleared me'}
            onPress={() => dispatch({ type: 'setDoctorCleared', cleared: !p.doctorCleared })} />
        </Card>
      )}

      <Button label="Edit my answers" onPress={() => router.push('/setup')} />
      <Card>
        <T weight="bold">Your rides</T>
        <T size={13}>For now, type your ride in on the Train screen. Apple Health and ride file (.FIT) import come in a later stage.</T>
      </Card>
      <Card>
        <T size={13} tone="muted">
          Your data is stored only on this phone. Searching USDA or looking up a barcode sends that text or number to the service.
          Food data: USDA FoodData Central, and Open Food Facts (openfoodfacts.org, Open Database License).
        </T>
        <T size={13} tone="muted">{DISCLAIMER}</T>
      </Card>

      {erasing ? (
        <Card>
          <T weight="bold">Erase your profile, workouts and food log from this phone? This cannot be undone.</T>
          <Button label="Yes, erase everything" onPress={() => { dispatch({ type: 'reset' }); router.replace('/setup'); }} />
          <Button kind="outline" label="Keep my data" onPress={() => setErasing(false)} />
        </Card>
      ) : (
        <Button kind="outline" label="Erase all data" onPress={() => setErasing(true)} />
      )}
    </Screen>
  );
}
