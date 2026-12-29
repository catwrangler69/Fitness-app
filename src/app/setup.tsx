import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { addDays, daysBetween } from '../engine/dates';
import { DISCLAIMER, MIN_AGE, lossBlockedReason } from '../engine/safety';
import type { Activity, Allergen, Diet, Equipment, Goal, PainArea, Profile, Screening, Sex, Sport } from '../engine/types';
import { CM_PER_INCH, readWeight, showWeight, weightUnit } from '../engine/units';
import { currentWeight } from '../store/state';
import { useStore, useToday } from '../store/store';
import { Button, Choice, Choices, Field, Screen, T, toNumber } from '../ui/components';
import { colors } from '../ui/theme';

const SPORTS: [Sport, string][] = [['cycling', 'Cycling'], ['lifting', 'Weightlifting'], ['running', 'Running']];
const GOALS: [Goal, string, Sport | null][] = [
  ['ride20', 'First 20-mile ride', 'cycling'], ['run5k', 'First 5K run', 'running'],
  ['stronger', 'Get stronger', 'lifting'], ['loseWeight', 'Lose some weight', null],
];
const ALLERGENS: [Allergen, string][] = [
  ['dairy', 'Dairy'], ['eggs', 'Eggs'], ['peanuts', 'Peanuts'], ['treeNuts', 'Tree nuts'],
  ['gluten', 'Gluten'], ['soy', 'Soy'], ['fish', 'Fish'], ['shellfish', 'Shellfish'],
];
const QUESTIONS: [keyof Screening, string][] = [
  ['heart', 'Has a doctor ever said you have a heart condition?'],
  ['chestPain', 'Do you get chest pain when you are active?'],
  ['dizziness', 'Have you fainted or lost your balance from dizziness in the last year?'],
  ['bloodPressureMeds', 'Do you take medicine for blood pressure or your heart?'],
  ['jointProblem', 'Do you have a bone or joint problem that exercise could make worse?'],
  ['doctorLimit', 'Has a doctor told you to limit physical activity?'],
  ['pregnant', 'Are you pregnant or breastfeeding?'],
  ['eatingConcern', 'Have you had an eating disorder, or do you often worry about your eating?'],
];
const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function Setup() {
  const { state, dispatch } = useStore();
  const today = useToday();
  const old = state.profile;
  const units0 = old?.units ?? 'imperial';
  const inches0 = old ? Math.round(old.heightCm / CM_PER_INCH) : null;

  const [step, setStep] = useState(1);
  const [sports, setSports] = useState<Sport[]>(old?.sports ?? []);
  const [goal, setGoal] = useState<Goal | null>(old?.goal ?? null);
  const [weeks, setWeeks] = useState<number>(old?.targetDate ? -1 : 0);
  const [days, setDays] = useState<number[]>(old?.days ?? []);
  const [minutes, setMinutes] = useState(old?.minutesPerSession ?? 60);
  const [experience, setExperience] = useState<Profile['experience']>(old?.experience ?? 'new');
  const [equipment, setEquipment] = useState<Equipment>(old?.equipment ?? 'dumbbells');
  const [units, setUnits] = useState<Profile['units']>(units0);
  const [feet, setFeet] = useState(inches0 ? String(Math.floor(inches0 / 12)) : '');
  const [inches, setInches] = useState(inches0 ? String(inches0 % 12) : '');
  const [cm, setCm] = useState(old ? String(Math.round(old.heightCm)) : '');
  const [weight, setWeight] = useState(old ? String(showWeight(currentWeight(state), units0)) : '');
  const [age, setAge] = useState(old ? String(old.age) : '');
  const [sex, setSex] = useState<Sex | null>(old?.sex ?? null);
  const [activity, setActivity] = useState<Activity>(old?.activity ?? 'sitting');
  const [trim, setTrim] = useState(old?.trimWeight ?? false);
  const [diet, setDiet] = useState<Diet>(old?.diet ?? 'any');
  const [allergies, setAllergies] = useState<Allergen[]>(old?.allergies ?? []);
  // Health questions start unanswered, so nobody passes the check by skipping it.
  const [answers, setAnswers] = useState<Partial<Screening>>(old?.screening ?? {});
  const [injury, setInjury] = useState<PainArea | 'none' | null>(old ? 'none' : null);

  const heightCm =
    units === 'metric' ? toNumber(cm) : toNumber(feet) === null ? null : (toNumber(feet)! * 12 + (toNumber(inches) ?? 0)) * CM_PER_INCH;
  const shownWeight = toNumber(weight);
  const weightKg = shownWeight === null ? null : readWeight(shownWeight, units);
  const years = toNumber(age);
  const heightOk = heightCm !== null && heightCm >= 120 && heightCm <= 230;
  const weightOk = weightKg !== null && weightKg >= 35 && weightKg <= 300;
  const ageOk = years !== null && years >= MIN_AGE && years <= 100;
  const questions = QUESTIONS.filter(([k]) => k !== 'pregnant' || sex === 'female');
  const screened = questions.every(([k]) => answers[k] !== undefined) && injury !== null;

  const valid = [
    sports.length > 0 && goal !== null,
    days.length > 0,
    heightOk && weightOk && ageOk && sex !== null,
    screened,
  ][step - 1];

  const screening = Object.fromEntries(
    QUESTIONS.map(([k]) => [k, questions.some(([q]) => q === k) && !!answers[k]]),
  ) as unknown as Screening;

  const finish = () => {
    // A new "yes" answer needs a new clearance.
    const newFlag = QUESTIONS.some(([k]) => screening[k] && !old?.screening[k]);
    const targetDate = weeks === -1 ? (old?.targetDate ?? null) : weeks ? addDays(today, weeks * 7) : null;
    const profile: Profile = {
      sports, goal: goal!, targetDate, experience, days: [...days].sort(), minutesPerSession: minutes, equipment, units,
      heightCm: heightCm!, weightKg: weightKg!, age: Math.floor(years!), sex: sex!, activity,
      trimWeight: trim || goal === 'loseWeight', diet, allergies, screening,
      doctorCleared: !newFlag && (old?.doctorCleared ?? false),
      tone: old?.tone ?? 'encouraging',
      startDate: old?.startDate ?? today,
    };
    dispatch({ type: 'saveProfile', profile, today, injury: injury === 'none' ? null : injury });
    router.replace('/today');
  };

  const heading = (text: string) => <T size={20} weight="display" tone="light">{text}</T>;
  const blocked =
    heightOk && weightOk && ageOk && sex
      ? lossBlockedReason({ age: years!, heightCm: heightCm!, screening } as Profile, weightKg!)
      : null;

  return (
    <Screen dark bottomInset>
      <View>
        <T tone="lightMuted">Step {step} of 4</T>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.darkTrack, marginTop: 8 }}>
          <View style={{ width: `${step * 25}%`, height: 6, borderRadius: 3, backgroundColor: colors.lime }} />
        </View>
      </View>

      {step === 1 && (
        <>
          <T size={32} weight="display" tone="light">What do you want to train?</T>
          <View style={{ gap: 10 }}>
            {SPORTS.map(([v, label]) => (
              <Choice key={v} dark label={label} selected={sports.includes(v)} style={{ minHeight: 60 }}
                onPress={() => {
                  const next = toggle(sports, v);
                  setSports(next);
                  if (GOALS.some(([g, , s]) => g === goal && s && !next.includes(s))) setGoal(null);
                }} />
            ))}
          </View>
          {heading('Your first goal')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {GOALS.filter(([, , s]) => !s || sports.includes(s)).map(([v, label]) => (
              <Choice key={v} dark label={label} selected={goal === v} onPress={() => setGoal(v)} style={{ flexBasis: '45%', flexGrow: 1, minHeight: 64 }} />
            ))}
          </View>
          {heading('By when?')}
          <Choices dark value={weeks} onChange={setWeeks}
            options={[
              ...(old?.targetDate ? [[-1, `Keep (${Math.max(0, Math.ceil(daysBetween(today, old.targetDate) / 7))} wk)`] as const] : []),
              [0, 'No date'] as const, [8, '8 weeks'] as const, [12, '12 weeks'] as const, [16, '16 weeks'] as const,
            ]} />
        </>
      )}

      {step === 2 && (
        <>
          <T size={32} weight="display" tone="light">When can you train?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, d) => (
              <Choice key={label} dark label={label} selected={days.includes(d)} onPress={() => setDays(toggle(days, d))} style={{ flexBasis: '22%', flexGrow: 1 }} />
            ))}
          </View>
          {heading('Longest you can spend')}
          <Choices dark value={minutes} onChange={setMinutes} options={[[30, '30 min'], [45, '45 min'], [60, '60 min'], [90, '90 min'], [120, '2 hours']]} />
          {heading('Your experience')}
          <Choices dark value={experience} onChange={setExperience} options={[['new', 'New to this'], ['some', 'Some experience']]} />
          {sports.includes('lifting') && (
            <>
              {heading('Lifting equipment')}
              <Choices dark value={equipment} onChange={setEquipment} options={[['gym', 'Full gym'], ['dumbbells', 'Dumbbells'], ['bodyweight', 'Just me']]} />
            </>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <T size={32} weight="display" tone="light">About you</T>
          <Choices dark value={units} options={[['imperial', 'lb and miles'], ['metric', 'kg and km']]}
            onChange={(u) => {
              if (u === units) return;
              if (weightKg !== null) setWeight(String(showWeight(weightKg, u)));
              if (heightCm !== null) {
                const total = Math.round(heightCm / CM_PER_INCH);
                setFeet(String(Math.floor(total / 12)));
                setInches(String(total % 12));
                setCm(String(Math.round(heightCm)));
              }
              setUnits(u);
            }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {units === 'imperial' ? (
              <>
                <Field dark label="Height, feet" value={feet} onChangeText={setFeet} keyboardType="number-pad" />
                <Field dark label="inches" value={inches} onChangeText={setInches} keyboardType="number-pad" />
              </>
            ) : (
              <Field dark label="Height, cm" value={cm} onChangeText={setCm} keyboardType="number-pad" />
            )}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Field dark label={`Weight, ${weightUnit(units)}`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
            <Field dark label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
          </View>
          {years !== null && years < MIN_AGE && <T tone="lime">This app is for adults, {MIN_AGE} and over.</T>}
          {heading('Sex, used to estimate calories')}
          <Choices dark value={sex} onChange={setSex} options={[['female', 'Female'], ['male', 'Male']]} />
          {heading('A normal day')}
          <Choices dark value={activity} onChange={setActivity} options={[['sitting', 'Mostly sitting'], ['onFeet', 'On my feet'], ['physical', 'Physical job']]} />
          {heading('Trim weight slowly?')}
          <Choices dark value={trim || goal === 'loseWeight' ? 'yes' : 'no'} onChange={(v) => setTrim(v === 'yes')} options={[['no', 'No'], ['yes', 'Yes']]} />
          {heading('Food')}
          <Choices dark value={diet} onChange={setDiet} options={[['any', 'Anything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']]} />
          <T tone="lightMuted">Any allergies?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ALLERGENS.map(([v, label]) => (
              <Choice key={v} dark label={label} selected={allergies.includes(v)} onPress={() => setAllergies(toggle(allergies, v))} style={{ flexGrow: 1 }} />
            ))}
          </View>
        </>
      )}

      {step === 4 && (
        <>
          <T size={32} weight="display" tone="light">Quick health check</T>
          {questions.map(([k, text]) => (
            <View key={k} style={{ gap: 8 }}>
              <T size={15} tone="light">{text}</T>
              <Choices dark value={answers[k] === undefined ? null : answers[k] ? 'yes' : 'no'}
                onChange={(v) => setAnswers({ ...answers, [k]: v === 'yes' })} options={[['no', 'No'], ['yes', 'Yes']]} />
            </View>
          ))}
          <View style={{ gap: 8 }}>
            <T size={15} tone="light">Does anything hurt right now?</T>
            <Choices dark value={injury} onChange={setInjury}
              options={[['none', old ? 'No change' : 'No'], ['lower', 'Legs, hips or back'], ['upper', 'Arms or shoulders'], ['chest', 'Chest']]} />
          </View>
          {trim && blocked && <T tone="lime">{blocked}</T>}
        </>
      )}

      <View style={{ flex: 1 }} />
      <T size={13} tone="lightMuted">{DISCLAIMER}</T>
      <Button kind="lime" label={step < 4 ? 'Continue' : 'Show my plan'} disabled={!valid} onPress={() => (step < 4 ? setStep(step + 1) : finish())} />
      {step > 1 ? (
        <Button kind="outline" label="Back" onPress={() => setStep(step - 1)} />
      ) : old ? (
        <Button kind="outline" label="Cancel" onPress={() => router.replace('/today')} />
      ) : null}
    </Screen>
  );
}
