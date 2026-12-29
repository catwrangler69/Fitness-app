import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useStore } from '../../store/store';
import { colors, fonts } from '../../ui/theme';

export default function TabsLayout() {
  const { state } = useStore();
  if (!state.profile) return <Redirect href="/setup" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.green,
        tabBarActiveBackgroundColor: colors.tint,
        tabBarInactiveTintColor: colors.muted,
        tabBarIconStyle: { display: 'none' },
        tabBarLabelStyle: { fontFamily: fonts.semi, fontSize: 13, marginStart: 0, marginEnd: 0 },
        // Without icons the label is centred only in the side-by-side layout.
        tabBarLabelPosition: 'beside-icon',
      }}
    >
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="train" options={{ title: 'Train' }} />
      <Tabs.Screen name="eat" options={{ title: 'Eat' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
    </Tabs>
  );
}
