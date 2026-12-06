import { DarkTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { MicProvider } from '../audio/engine';
import { SENSITIVITY_DB, SettingsProvider, useSettings } from '../settings/SettingsContext';
import { colors } from '../ui/theme';
import { UpdateBanner } from '../ui/UpdateBanner';

export const unstable_settings = { anchor: '(tabs)' };

/** Navigation chrome in the app's own dark colours, so nothing flashes white. */
const theme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.surface,
    text: colors.text,
    border: colors.line,
    notification: colors.accent,
  },
};

export default function RootLayout() {
  return (
    <SettingsProvider>
      <Microphone>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="lesson/[id]" />
            <Stack.Screen name="lesson/edit" />
            <Stack.Screen name="recording/[id]" />
          </Stack>
          <UpdateBanner />
        </ThemeProvider>
      </Microphone>
    </SettingsProvider>
  );
}

/** One microphone session for every screen, at the chosen sensitivity. */
function Microphone({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  return <MicProvider minDb={SENSITIVITY_DB[settings.sensitivity]}>{children}</MicProvider>;
}
