import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet } from 'react-native';
import { BookIcon, RecordIcon, TuneIcon, WaveIcon } from '../../ui/icons';
import { colors } from '../../ui/theme';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Tune', tabBarIcon: ({ color, size }) => <TuneIcon color={String(color)} size={size} /> }}
      />
      <Tabs.Screen
        name="practice"
        options={{ title: 'Practice', tabBarIcon: ({ color, size }) => <WaveIcon color={String(color)} size={size} /> }}
      />
      <Tabs.Screen
        name="lessons"
        options={{ title: 'Lessons', tabBarIcon: ({ color, size }) => <BookIcon color={String(color)} size={size} /> }}
      />
      <Tabs.Screen
        name="recordings"
        options={{ title: 'Takes', tabBarIcon: ({ color, size }) => <RecordIcon color={String(color)} size={size} /> }}
      />
    </Tabs>
  );
}
