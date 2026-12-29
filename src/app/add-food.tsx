import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState as Lifecycle, Keyboard, Linking, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COMMON_FOODS, searchFoods } from '../data/foods';
import { lookupBarcode, searchUsda } from '../data/online';
import type { Food } from '../engine/food';
import { isFavorite } from '../store/state';
import { newId, useStore, useToday } from '../store/store';
import { Button, Card, Field, Screen, Segmented, T, toNumber } from '../ui/components';
import { colors } from '../ui/theme';

type Tab = 'search' | 'barcode' | 'own' | 'saved';

export default function AddFood() {
  const { state, dispatch } = useStore();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('search');
  const [picked, setPicked] = useState<Food | null>(null);
  const [servings, setServings] = useState(1);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');

  const pick = (food: Food, source = '') => {
    Keyboard.dismiss();
    setPicked(food);
    setServings(1);
    setNote(source);
    setMessage('');
  };
  const add = () => {
    if (!picked) return;
    dispatch({ type: 'addFood', date: today, food: picked, servings, id: newId() });
    setMessage(`Added ${picked.name} ✓`);
    setPicked(null);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen bottomInset={!picked && !message}>
        <Button kind="link" label="‹ Done" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/eat'))} />
        <T size={28} weight="display">Add food</T>
        <Segmented value={tab} onChange={(t) => { setTab(t); setPicked(null); setMessage(''); }}
          options={[['search', 'Search'], ['barcode', 'Barcode'], ['own', 'My own'], ['saved', 'Saved']]} />

        {tab === 'search' && <Search saved={state.favorites} onPick={pick} />}
        {tab === 'barcode' && <Barcode onPick={pick} />}
        {tab === 'own' && <Own onPick={pick} />}
        {tab === 'saved' && (
          state.favorites.length
            ? state.favorites.map((f) => <Row key={`${f.name}${f.serving}`} food={f} onPick={pick} />)
            : <T tone="muted">Foods you save appear here.</T>
        )}
      </Screen>

      {/* Pinned below the list, so it is visible however far the list is scrolled. */}
      {picked ? (
        <SafeAreaView edges={['bottom']} style={{ maxHeight: '75%', backgroundColor: colors.ink, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            <T size={16} weight="bold" tone="light">{picked.name}</T>
            <T size={13} tone="lightMuted">Check the portion. One serving is {picked.serving}.{note ? ` ${note}` : ''}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Button kind="outline" label="−" accessibilityLabel="Smaller portion" disabled={servings <= 0.25} style={{ minWidth: 48 }} onPress={() => setServings(Math.max(0.25, servings - 0.25))} />
              <T size={18} weight="bold" tone="light" style={{ minWidth: 56, textAlign: 'center' }}>{servings} ×</T>
              <Button kind="outline" label="+" accessibilityLabel="Larger portion" disabled={servings >= 20} style={{ minWidth: 48 }} onPress={() => setServings(Math.min(20, servings + 0.25))} />
            </View>
            <View>
              <T size={22} weight="display" tone="lime">{Math.round(picked.kcal * servings).toLocaleString('en-US')} calories</T>
              <T size={13} tone="light">
                Protein {Math.round(picked.protein * servings)} g · Carbs {Math.round(picked.carbs * servings)} g · Fat {Math.round(picked.fat * servings)} g
              </T>
            </View>
            <Button kind="lime" label="Add to today" onPress={add} />
            <Button kind="outline" label={isFavorite(state, picked) ? 'Remove from saved' : 'Save for later'}
              onPress={() => dispatch({ type: 'toggleFavorite', food: picked })} />
          </ScrollView>
        </SafeAreaView>
      ) : !!message && (
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.tint }}>
          <View accessibilityLiveRegion="polite" style={{ padding: 16 }}><T weight="semi" tone="green">{message}</T></View>
        </SafeAreaView>
      )}
    </View>
  );
}

function Row({ food, onPick }: { food: Food; onPick: (f: Food) => void }) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <T weight="semi">{food.name}</T>
        <T size={12} tone="muted">{food.serving} · {food.kcal} cal · {`P ${food.protein} C ${food.carbs} F ${food.fat}`.replace(/ /g, '\u00A0')}</T>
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
  const local = searchFoods([...saved, ...COMMON_FOODS.filter((c) => !saved.some((s) => s.name === c.name && s.serving === c.serving))], query);

  const search = async () => {
    const q = query.trim();
    if (!q || latest.current === q) return;
    latest.current = q;
    setStatus('Searching…');
    try {
      const results = await searchUsda(q);
      if (latest.current !== q) return;
      setOnline(results);
      setStatus(results.length ? 'From USDA:' : 'USDA has no match. Add it under My own.');
    } catch (e) {
      if (latest.current !== q) return;
      latest.current = ''; // allows another try
      setStatus(e instanceof Error && e.message.startsWith('USDA') ? e.message : 'Could not reach USDA. Check your connection.');
    }
  };

  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Field label="Search foods" placeholder="Like banana" value={query} autoCorrect={false} returnKeyType="search"
          onSubmitEditing={search}
          onChangeText={(v) => { setQuery(v); setOnline(null); setStatus(''); latest.current = ''; }} />
      </View>
      {local.map((f) => <Row key={`${f.name}${f.serving}`} food={f} onPick={onPick} />)}
      {!local.length && <T tone="muted">Nothing in the built-in list.</T>}
      {!!query.trim() && <Button kind="outline" label="Search USDA online" onPress={search} />}
      {!!status && <T tone="muted">{status}</T>}
      {online?.map((f, i) => <Row key={`${f.name}${i}`} food={f} onPick={onPick} />)}
    </>
  );
}

function Barcode({ onPick }: { onPick: (f: Food, source: string) => void }) {
  const [permission, request, refresh] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [scanning, setScanning] = useState(true);
  const [looking, setLooking] = useState(false);
  const busy = useRef(false);
  const open = useRef(true);
  const blocked = !!permission && !permission.granted && !permission.canAskAgain;

  useEffect(() => {
    open.current = true;
    // Camera access may have been changed in the phone's settings.
    const sub = Lifecycle.addEventListener('change', (s) => { if (s === 'active') refresh().catch(() => {}); });
    return () => {
      open.current = false;
      sub.remove();
    };
  }, [refresh]);

  // The camera reports the same code many times a second, so only the first report counts.
  const find = async (value: string) => {
    if (busy.current) return;
    busy.current = true;
    setCode(value);
    setLooking(true);
    setScanning(false);
    setStatus('Looking it up…');
    try {
      const food = await lookupBarcode(value);
      if (!open.current) return; // the user has moved to another tab
      if (food) onPick(food, 'Data from Open Food Facts. Compare it with the label.');
      setStatus(food ? 'Data from Open Food Facts.' : 'No complete nutrition data for that code. Add it under My own.');
    } catch (e) {
      setStatus(e instanceof Error && e.message.startsWith('Open Food Facts') ? e.message : 'Could not look up the code. Check your connection.');
    } finally {
      busy.current = false;
      setLooking(false);
    }
  };
  const digits = code.replace(/\D/g, '').length;

  return (
    <>
      {blocked ? (
        <>
          <T tone="muted">Camera access is off. Turn it on in your phone's settings to scan, or type the number below.</T>
          {Platform.OS !== 'web' && <Button kind="outline" label="Open settings" onPress={() => { Linking.openSettings().catch(() => {}); }} />}
        </>
      ) : !permission?.granted ? (
        <Button label="Allow camera to scan" onPress={() => { request().catch(() => setStatus('The camera is not available. Type the number instead.')); }} />
      ) : scanning ? (
        <View style={{ height: 220, borderRadius: 18, overflow: 'hidden' }}>
          <CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onMountError={() => setStatus('The camera could not start. Type the number instead.')}
            onBarcodeScanned={({ data }) => { find(data); }} />
        </View>
      ) : (
        <Button kind="outline" label="Scan again" disabled={looking} onPress={() => { setStatus(''); setScanning(true); }} />
      )}
      <View style={{ flexDirection: 'row' }}>
        <Field label="Or type the barcode number" keyboardType="number-pad" maxLength={20} value={code} onChangeText={setCode} />
      </View>
      <Button label="Look up" disabled={looking || digits < 8 || digits > 14} onPress={() => find(code)} />
      {!!status && <T tone="muted">{status}</T>}
    </>
  );
}

/** Like toNumber, but "1,200" means twelve hundred. Keeps one decimal. */
function amount(text: string): number | null {
  const n = toNumber(/^\s*[1-9]\d{0,2},\d{3}\s*$/.test(text) ? text.replace(',', '') : text);
  return n === null ? null : Math.round(n * 10) / 10;
}

function Own({ onPick }: { onPick: (f: Food) => void }) {
  const [name, setName] = useState('');
  const [serving, setServing] = useState('');
  const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const n = {
    kcal: amount(values.kcal), protein: amount(values.protein), carbs: amount(values.carbs), fat: amount(values.fat),
  };
  const ok = (k: keyof typeof n) => n[k] !== null && n[k] <= (k === 'kcal' ? 5000 : 1000);
  const keys = ['kcal', 'protein', 'carbs', 'fat'] as const;
  const ready = !!name.trim() && keys.every(ok);
  const wrong = keys.some((k) => values[k].trim() && !ok(k));

  return (
    <>
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row' }}><Field label="Food name" maxLength={80} value={name} onChangeText={setName} /></View>
        <View style={{ flexDirection: 'row' }}><Field label="One serving is" placeholder="1 bowl" maxLength={40} value={serving} onChangeText={setServing} /></View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {keys.map((k) => (
          <Field key={k} label={k === 'kcal' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)}, g`} keyboardType="decimal-pad"
            value={values[k]} onChangeText={(v) => setValues({ ...values, [k]: v })} />
        ))}
      </View>
      {!ready && (
        <T size={13} tone="muted">
          {wrong ? 'Use plain numbers: up to 5,000 calories and 1,000 g of each.' : 'Fill in the name and all four numbers for one serving. Use 0 for none.'}
        </T>
      )}
      <Button label="Review portion" disabled={!ready}
        onPress={() => onPick({ name: name.trim(), serving: serving.trim() || '1 serving', kcal: n.kcal!, protein: n.protein!, carbs: n.carbs!, fat: n.fat! })} />
    </>
  );
}
