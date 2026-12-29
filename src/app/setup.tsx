import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { View } from 'react-native';
import { addDays, daysBetween } from '../engine/dates';
import { DISCLAIMER, MIN_AGE, lossBlockedReason } from '../engine/safety';
import { EASY_MPH, RIDE_GOAL } from '../engine/training';
import type { Activity, Allergen, Diet, Equipment, Goal, PainArea, Profile, Screening, Sex, Sport } from '../engine/types';
import { CM_PER_INCH, distanceUnit, readDistance, readWeight, showDistance, showWeight, weightUnit } from '../engine/units';
import { currentWeight } from '../store/state';
import { useStore, useToday } from '../store/store';
import { Button, Choice, Choices, Field, Screen, T, toNumber } from '../ui/components';
import { colors } from '../ui/theme';

const SPORTS: [Sport, string][] = [['cycling', 'Cycling'], ['lifting', 'Weightlifting'], ['running', 'Running']];
type Experience = Profile['experience'];
/** Goal, label, the sport it needs, and who sees it. First-time goals are not offered to people who already train. */
const GOALS: [Goal, string, Sport | null, Experience[]?][] = [
  ['fitness', 'Build my fitness', null],
  ['ride20', 'First 20-mile ride', 'cycling', ['new', 'some']], ['ride50', 'Ride 50 miles', 'cycling', ['some', 'regular']],
  ['run5k', 'First 5K run', 'running', ['new', 'some']], ['run10k', 'Run a 10K', 'running', ['some', 'regular']],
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
const UNIT_OPTIONS = [['imperial', 'lb and miles'], ['metric', 'kg and km']] as const;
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
  const [experience, setExperience] = useState<Experience | null>(old?.experience ?? null);
  const usual = old?.current;
  const text = (n: number | undefined) => (n === undefined ? '' : String(n));
  const [rideDistance, setRideDistance] = useState(usual?.rideMiles ? text(showDistance(usual.rideMiles, units0)) : '');
  const [rideTime, setRideTime] = useState(usual?.rideMiles && usual.mph ? text(Math.round((usual.rideMiles / usual.mph) * 60)) : '');
  const [rides, setRides] = useState<number | null>(usual?.ridesPerWeek ?? null);
  const [runTime, setRunTime] = useState(text(usual?.runMinutes));
  const [runs, setRuns] = useState<number | null>(usual?.runsPerWeek ?? null);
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

  // The fields show rounded values. Keep the exact ones until the text is changed, so switching units or
  // opening this screen and saving never shifts a height or logs a new weight.
  const [exactCm, setExactCm] = useState<number | null>(old?.heightCm ?? null);
  const [exactKg, setExactKg] = useState<number | null>(old ? currentWeight(state) : null);
  const ft = toNumber(feet);
  const inch = inches.trim() ? toNumber(inches) : 0;
  const typedCm = units === 'metric' ? toNumber(cm) : ft === null || inch === null || inch >= 12 ? null : (ft * 12 + inch) * CM_PER_INCH;
  const sameHeight =
    exactCm !== null && typedCm !== null &&
    (units === 'metric' ? typedCm === Math.round(exactCm) : ft! * 12 + inch! === Math.round(exactCm / CM_PER_INCH));
  const heightCm = sameHeight ? exactCm : typedCm;
  const shownWeight = toNumber(weight);
  const sameWeight = exactKg !== null && shownWeight === showWeight(exactKg, units);
  const weightKg = shownWeight === null ? null : sameWeight ? exactKg : readWeight(shownWeight, units);
  const years = toNumber(age);
  const heightOk = heightCm !== null && heightCm >= 120 && heightCm <= 230;
  const weightOk = weightKg !== null && weightKg >= 35 && weightKg <= 300;
  const ageOk = years !== null && years >= MIN_AGE && years <= 100;
  const questions = QUESTIONS.filter(([k]) => k !== 'pregnant' || sex === 'female');
  const screened = questions.every(([k]) => answers[k] !== undefined) && injury !== null;

  const allowedGoals = (s: Sport[], e: Experience | null) => GOALS.filter(([, , sport, who]) => (!sport || s.includes(sport)) && (!who || (e !== null && who.includes(e))));
  const keepGoal = (s: Sport[], e: Experience | null) => { if (!allowedGoals(s, e).some(([g]) => g === goal)) setGoal(null); };
  const askRide = experience === 'regular' && sports.includes('cycling');
  const askRun = experience === 'regular' && sports.includes('running');
  const usualDistance = toNumber(rideDistance);
  const usualMiles = usualDistance === null ? null : usual?.rideMiles && usualDistance === showDistance(usual.rideMiles, units) ? usual.rideMiles : readDistance(usualDistance, units);
  const usualMinutes = toNumber(rideTime);
  const usualMph = usualMiles && usualMinutes ? usualMiles / (usualMinutes / 60) : null;
  const usualRun = toNumber(runTime);
  const pace = askRide && usualMph ? usualMph : EASY_MPH;
  const rideTarget = RIDE_GOAL[goal ?? 'fitness'];

  const wantsLoss = trim || goal === 'loseWeight';

  /** What still has to be filled in on this step, or null when it is complete. */
  const missing = [
    !sports.length ? 'Pick at least one sport to continue.' : experience === null ? 'Choose how much you train now to continue.' : goal === null ? 'Pick a goal to continue.' : null,
    !days.length
      ? 'Pick at least one day to continue.'
      : askRide && (!usualMiles || usualMiles < 3 || usualMiles > 100 || !usualMph || usualMph < 5 || usualMph > 25)
        ? units === 'metric' ? 'Enter your usual ride: 5 to 160 km, at a speed between 8 and 40 km/h.' : 'Enter your usual ride: 3 to 100 miles, at a speed between 5 and 25 mph.'
        : askRide && rides === null
          ? 'Choose how many rides a week you do now.'
          : askRun && (!usualRun || usualRun < 5 || usualRun > 180)
            ? 'Enter your usual run, between 5 and 180 minutes.'
            : askRun && runs === null ? 'Choose how many runs a week you do now.' : null,
    !heightOk
      ? units === 'metric' ? 'Enter your height, between 120 and 230 cm.' : 'Enter your height, between 4 and 7½ feet, with inches from 0 to 11.'
      : !weightOk
        ? `Enter your weight, between ${units === 'metric' ? '35 and 300 kg' : '78 and 661 lb'}.`
        : !ageOk
          ? `Enter your age, between ${MIN_AGE} and 100.`
          : sex === null ? 'Choose female or male to continue.' : null,
    !screened ? 'Answer every question to continue.' : null,
  ][step - 1];

  const screening = Object.fromEntries(
    QUESTIONS.map(([k]) => [k, questions.some(([q]) => q === k) && !!answers[k]]),
  ) as unknown as Screening;

  const changeUnits = (u: Profile['units']) => {
    if (u === units) return;
    if (usualMiles !== null) setRideDistance(String(showDistance(usualMiles, u)));
    if (weightKg !== null) {
      setExactKg(weightKg);
      setWeight(String(showWeight(weightKg, u)));
    }
    if (heightCm !== null) {
      setExactCm(heightCm);
      const total = Math.round(heightCm / CM_PER_INCH);
      setFeet(String(Math.floor(total / 12)));
      setInches(String(total % 12));
      setCm(String(Math.round(heightCm)));
    }
    setUnits(u);
  };

  const finish = () => {
    // A new "yes" answer needs a new clearance.
    const newFlag = QUESTIONS.some(([k]) => screening[k] && !old?.screening[k]);
    const targetDate = weeks === -1 ? (old?.targetDate ?? null) : weeks ? addDays(today, weeks * 7) : null;
    const profile: Profile = {
      sports, goal: goal!, targetDate, experience: experience!,
      current: experience === 'regular'
        ? { ...(askRide && { rideMiles: usualMiles!, mph: usualMph!, ridesPerWeek: rides! }), ...(askRun && { runMinutes: usualRun!, runsPerWeek: runs! }) }
        : undefined,
      days: [...days].sort(), minutesPerSession: minutes, equipment, units,
      heightCm: heightCm!, weightKg: weightKg!, age: Math.floor(years!), sex: sex!, activity,
      trimWeight: wantsLoss, diet, allergies, screening,
      doctorCleared: !newFlag && (old?.doctorCleared ?? false),
      tone: old?.tone ?? 'encouraging',
      startDate: old?.startDate ?? today,
    };
    // A chest pain stop only ends with a doctor, so a milder area picked here never replaces it.
    const keepPain = injury === 'none' || state.pain?.area === 'chest';
    dispatch({ type: 'saveProfile', profile, today, injury: keepPain ? null : injury });
    router.dismissTo('/today');
  };

  const heading = (text: string) => <T size={20} weight="display" tone="light">{text}</T>;
  const blocked =
    heightOk && weightOk && ageOk && sex
      ? lossBlockedReason({ age: years!, heightCm: heightCm!, screening } as Profile, weightKg!)
      : null;

  return (
    // A new key per step starts each step at the top instead of where the last one was scrolled to.
    <Screen key={step} dark bottomInset>
      <StatusBar style="light" />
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
                  keepGoal(next, experience);
                }} />
            ))}
          </View>
          {heading('How much do you train now?')}
          <Choices dark value={experience} onChange={(e) => { setExperience(e); keepGoal(sports, e); }}
            options={[['new', 'Just starting'], ['some', 'Now and then'], ['regular', 'Every week']]} />
          {heading('Your goal')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {allowedGoals(sports, experience).map(([v, label]) => (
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
          {(askRide || askRun) && (
            <>
              <T size={32} weight="display" tone="light">What you do now</T>
              <T tone="lightMuted">Your plan starts from here, not from zero.</T>
              <Choices dark value={units} options={UNIT_OPTIONS} onChange={changeUnits} />
              {askRide && (
                <>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Field dark label={`Usual ride, ${distanceUnit(units)}`} value={rideDistance} onChangeText={setRideDistance} keyboardType="decimal-pad" />
                    <Field dark label="Ride time, minutes" value={rideTime} onChangeText={setRideTime} keyboardType="number-pad" />
                  </View>
                  <T tone="lightMuted">Rides a week</T>
                  <Choices dark value={rides} onChange={setRides} options={[1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)] as const)} />
                </>
              )}
              {askRun && (
                <>
                  <View style={{ flexDirection: 'row' }}>
                    <Field dark label="Usual run, minutes" value={runTime} onChangeText={setRunTime} keyboardType="number-pad" />
                  </View>
                  <T tone="lightMuted">Runs a week</T>
                  <Choices dark value={runs} onChange={setRuns} options={[1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)] as const)} />
                </>
              )}
            </>
          )}
          <T size={askRide || askRun ? 20 : 32} weight="display" tone="light">When can you train?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, d) => (
              <Choice key={label} dark label={label} selected={days.includes(d)} onPress={() => setDays(toggle(days, d))} style={{ flexBasis: '22%', flexGrow: 1 }} />
            ))}
          </View>
          {heading('Longest you can spend')}
          <Choices dark value={minutes} onChange={setMinutes} options={[[30, '30 min'], [45, '45 min'], [60, '60 min'], [90, '90 min'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']]} />
          {rideTarget !== undefined && (minutes / 60) * pace < rideTarget && (
            <T tone="lime">{`${showDistance(rideTarget, units)} ${distanceUnit(units)} takes about ${Math.round((rideTarget / pace) * 10) / 10} hours at your pace. With this limit your rides stop at about ${Math.floor(showDistance((minutes / 60) * pace, units))} ${distanceUnit(units)}. Pick a longer time to reach the goal; early rides stay shorter.`}</T>
          )}
          {askRide && minutes < (usualMinutes ?? 0) && (
            <T tone="lime">This is shorter than your usual ride, so your rides will be cut to fit.</T>
          )}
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
          <Choices dark value={units} options={UNIT_OPTIONS} onChange={changeUnits} />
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
          {goal !== 'loseWeight' && (
            <>
              {heading('Trim weight slowly?')}
              <Choices dark value={trim ? 'yes' : 'no'} onChange={(v) => setTrim(v === 'yes')} options={[['no', 'No'], ['yes', 'Yes']]} />
            </>
          )}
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
          {wantsLoss && blocked && <T tone="lime">{blocked}</T>}
        </>
      )}

      <View style={{ flex: 1 }} />
      <T size={13} tone="lightMuted">{DISCLAIMER}</T>
      {missing && <T tone="light">{missing}</T>}
      <Button kind="lime" label={step < 4 ? 'Continue' : 'Show my plan'} disabled={missing !== null} onPress={() => (step < 4 ? setStep(step + 1) : finish())} />
      {step > 1 ? (
        <Button kind="outline" label="Back" onPress={() => setStep(step - 1)} />
      ) : old ? (
        <Button kind="outline" label="Cancel" onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))} />
      ) : null}
    </Screen>
  );
}
