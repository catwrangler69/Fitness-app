import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { COMMON_FOODS, searchFoods } from '../data/foods';
import { lookupBarcode, searchUsda } from '../data/online';
import type { Food } from '../engine/food';
import { isFavorite } from '../store/state';
import { newId, useStore, useToday } from '../store/store';
import { Button, Card, Field, Screen, Segmented, T, toNumber } from '../ui/components';

type Tab = 'search' | 'barcode' | 'own' | 'saved';

export default function AddFood() {
  const { state, dispatch } = useStore();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('search');
  const [picked, setPicked] = useState<Food | null>(null);
  const [servings, setServings] = useState(1);
  const [message, setMessage] = useState('');

  const pick = (food: Food) => {
    setPicked(food);
    setServings(1);
    setMessage('');
  };
  const add = () => {
    if (!picked) return;
    dispatch({ type: 'addFood', date: today, food: picked, servings, id: newId() });
    setMessage(`Added ${picked.name} ✓`);
    setPicked(null);
  };

  return (
    <Screen bottomInset>
      <Button kind="link" label="‹ Done" style={{ alignSelf: 'flex-start' }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/eat'))} />
      <T size={28} weight="display">Add food</T>
      <Segmented value={tab} onChange={(t) => { setTab(t); setPicked(null); }}
        options={[['search', 'Search'], ['barcode', 'Barcode'], ['own', 'My own'], ['saved', 'Saved']]} />
      {!!message && <T weight="semi" tone="green">{message}</T>}

      {picked && (
        <Card dark>
          <T size={16} weight="bold" tone="light">{picked.name}</T>
          <T size={13} tone="lightMuted">Check the portion. One serving is {picked.serving}.</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Button kind="outline" label="−" accessibilityLabel="Smaller portion" onPress={() => setServings(Math.max(0.25, servings - 0.25))} />
            <T size={18} weight="bold" tone="light">{servings} ×</T>
            <Button kind="outline" label="+" accessibilityLabel="Larger portion" onPress={() => setServings(Math.min(20, servings + 0.25))} />
          </View>
          <T size={22} weight="display" tone="lime">{Math.round(picked.kcal * servings)} calories</T>
          <T size={13} tone="light">
            Protein {Math.round(picked.protein * servings)} g · Carbs {Math.round(picked.carbs * servings)} g · Fat {Math.round(picked.fat * servings)} g
          </T>
          <Button kind="lime" label="Add to today" onPress={add} />
          <Button kind="outline" label={isFavorite(state, picked) ? 'Remove from saved' : 'Save for later'}
            onPress={() => dispatch({ type: 'toggleFavorite', food: picked })} />
        </Card>
      )}

      {tab === 'search' && <Search saved={state.favorites} onPick={pick} />}
      {tab === 'barcode' && <Barcode onPick={pick} />}
      {tab === 'own' && <Own onPick={pick} />}
      {tab === 'saved' && (
        state.favorites.length
          ? state.favorites.map((f) => <Row key={`${f.name}${f.serving}`} food={f} onPick={pick} />)
          : <T tone="muted">Foods you save appear here.</T>
      )}
    </Screen>
  );
}

function Row({ food, onPick }: { food: Food; onPick: (f: Food) => void }) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <T weight="semi">{food.name}</T>
        <T size={12} tone="muted">{food.serving} · {food.kcal} cal · P {food.protein} C {food.carbs} F {food.fat}</T>
      </View>
      <Button label="Choose" accessibilityLabel={`Choose ${food.name}`} onPress={() => onPick(food)} />
    </Card>
  );
}

function Search({ saved, onPick }: { saved: Food[]; onPick: (f: Food) => void }) {
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState<Food[] | null>(null);
  const [status, setStatus] = useState('');
  const latest = useRef('');
  const local = searchFoods([...saved, ...COMMON_FOODS.filter((c) => !saved.some((s) => s.name === c.name))], query);

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    latest.current = q;
    setStatus('Searching…');
    try {
      const results = await searchUsda(q);
      if (latest.current !== q) return;
      setOnline(results);
      setStatus(results.length ? '' : 'USDA has no match either. Add it under My own.');
    } catch (e) {
      if (latest.current !== q) return;
      setStatus(e instanceof Error && e.message.startsWith('USDA') ? e.message : 'Could not reach USDA. Check your connection.');
    }
  };

  return (
    <>
      <Field label="Search foods" placeholder="Like banana" value={query} autoCorrect={false} returnKeyType="search"
        onSubmitEditing={search}
        onChangeText={(v) => { setQuery(v); setOnline(null); setStatus(''); latest.current = ''; }} />
      {local.map((f) => <Row key={`${f.name}${f.serving}`} food={f} onPick={onPick} />)}
      {!local.length && <T tone="muted">Nothing in the built-in list.</T>}
      {!!query.trim() && <Button kind="outline" label="Search USDA online" onPress={search} />}
      {!!status && <T tone="muted">{status}</T>}
      {online?.map((f, i) => <Row key={`${f.name}${i}`} food={f} onPick={onPick} />)}
    </>
  );
}

function Barcode({ onPick }: { onPick: (f: Food) => void }) {
  const [permission, request] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [scanning, setScanning] = useState(true);
  const busy = useRef(false);

  const find = async (value: string) => {
    if (busy.current) return;
    busy.current = true;
    setScanning(false);
    setStatus('Looking it up…');
    try {
      const food = await lookupBarcode(value);
      if (food) {
        onPick(food);
        setStatus('Data from Open Food Facts. Compare it with the label.');
      } else {
        setStatus('No nutrition data for that code. Add it under My own.');
      }
    } catch {
      setStatus('Could not look up the code. Check your connection.');
    } finally {
      busy.current = false;
    }
  };

  return (
    <>
      {!permission?.granted ? (
        <Button label="Allow camera to scan" onPress={() => { request(); }} />
      ) : scanning ? (
        <View style={{ height: 220, borderRadius: 18, overflow: 'hidden' }}>
          <CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onBarcodeScanned={({ data }) => { setCode(data); find(data); }} />
        </View>
      ) : (
        <Button kind="outline" label="Scan again" onPress={() => { setStatus(''); setScanning(true); }} />
      )}
      <Field label="Or type the barcode number" keyboardType="number-pad" value={code} onChangeText={setCode} />
      <Button label="Look up" disabled={code.replace(/\D/g, '').length < 8} onPress={() => find(code)} />
      {!!status && <T tone="muted">{status}</T>}
    </>
  );
}

function Own({ onPick }: { onPick: (f: Food) => void }) {
  const [name, setName] = useState('');
  const [serving, setServing] = useState('');
  const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const n = {
    kcal: toNumber(values.kcal), protein: toNumber(values.protein), carbs: toNumber(values.carbs), fat: toNumber(values.fat),
  };
  const ready = name.trim() && Object.values(n).every((v) => v !== null && v <= 5000);

  return (
    <>
      <Field label="Food name" value={name} onChangeText={setName} />
      <Field label="One serving is" placeholder="1 bowl" value={serving} onChangeText={setServing} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
          <Field key={k} label={k === 'kcal' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)}, g`} keyboardType="decimal-pad"
            value={values[k]} onChangeText={(v) => setValues({ ...values, [k]: v })} />
        ))}
      </View>
      <Button label="Review portion" disabled={!ready}
        onPress={() => onPick({ name: name.trim(), serving: serving.trim() || '1 serving', kcal: n.kcal!, protein: n.protein!, carbs: n.carbs!, fat: n.fat! })} />
    </>
  );
}
