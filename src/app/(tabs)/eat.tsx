import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { MEAL_IDEAS } from '../../data/meals';
import { suggestMeals } from '../../engine/food';
import { newId, useDay } from '../../store/store';
import { Button, Card, Screen, T } from '../../ui/components';
import { colors } from '../../ui/theme';

export default function Eat() {
  const { dispatch, today, profile, entries, targets, left } = useDay();
  const ideas = suggestMeals(MEAL_IDEAS, left, profile.diet, profile.allergies);
  const macros = (m: { protein: number; carbs: number; fat: number }) => `P\u00A0${m.protein}\u00A0g · C\u00A0${m.carbs}\u00A0g · F\u00A0${m.fat}\u00A0g`;

  return (
    <Screen>
      <T size={28} weight="display">Food today</T>
      <Card dark>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
          <T size={40} weight="display" tone="lime">{Math.abs(left.kcal).toLocaleString('en-US')}</T>
          <T size={15} tone="light">calories {left.kcal >= 0 ? 'left of' : 'over'} {targets.kcal.toLocaleString('en-US')}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['protein', 'carbs', 'fat'] as const).map((k) => (
            <View key={k} style={{ flex: 1 }}>
              <T size={18} weight="bold" tone="light">{Math.abs(left[k])} g {left[k] >= 0 ? 'left' : 'over'}</T>
              <T size={13} tone="lightMuted">{k}</T>
            </View>
          ))}
        </View>
      </Card>
      <Button label="Add food" onPress={() => router.push('/add-food')} />

      <T size={16} weight="bold">Eaten</T>
      {!entries.length && <T tone="muted">Nothing logged yet today.</T>}
      {entries.map((e) => (
        <Card key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T weight="semi">{e.name}</T>
            <T size={12} tone="muted">{e.servings} × {e.serving} · {macros({ protein: Math.round(e.protein * e.servings), carbs: Math.round(e.carbs * e.servings), fat: Math.round(e.fat * e.servings) })}</T>
          </View>
          <T weight="bold">{Math.round(e.kcal * e.servings).toLocaleString('en-US')}</T>
          <Button kind="link" label="Remove" accessibilityLabel={`Remove ${e.name}`} onPress={() => dispatch({ type: 'removeFood', id: e.id })} />
        </Card>
      ))}

      {ideas.length > 0 && <T size={16} weight="bold">Ideas that fit (tap to add)</T>}
      {ideas.map((idea) => (
        <Pressable
          key={idea.name}
          accessibilityRole="button"
          onPress={() => dispatch({ type: 'addFood', date: today, food: idea, servings: 1, id: newId() })}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.green, borderRadius: 14, backgroundColor: colors.card }}
        >
          <View style={{ flex: 1 }}>
            <T weight="semi">{idea.name}</T>
            <T size={12} tone="muted">{macros(idea)}</T>
          </View>
          <T weight="bold" tone="green">+ {idea.kcal}</T>
        </Pressable>
      ))}
      {ideas.length > 0 && (profile.allergies.length > 0 || profile.diet !== 'any') && (
        <T size={12} tone="muted">Ideas are filtered for your choices. Always check product labels for allergens.</T>
      )}
    </Screen>
  );
}
