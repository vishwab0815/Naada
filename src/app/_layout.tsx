import { DarkTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { MicProvider } from '../audio/engine';
import { SENSITIVITY_DB, SettingsProvider, useSettings } from '../settings/SettingsContext';
import { colors } from '../ui/theme';
import { UpdateBanner } from '../ui/UpdateBanner';

export const unstable_settings = { anchor: '(tabs)' };

// Keep the launch screen up until stored settings are read, so the app opens on
// them instead of switching over from the defaults. The timer makes sure it can
// never stay up for good, even if something fails before then.
SplashScreen.preventAutoHideAsync().catch(() => {});
setTimeout(() => SplashScreen.hide(), 3000);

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
      <HideSplashWhenLoaded />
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

/** Fades the launch screen out once stored settings are in. */
function HideSplashWhenLoaded() {
  const { loaded } = useSettings();
  useEffect(() => {
    if (loaded) SplashScreen.hide();
  }, [loaded]);
  return null;
}

/** One microphone session for every screen, at the chosen sensitivity. */
function Microphone({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  return <MicProvider minDb={SENSITIVITY_DB[settings.sensitivity]}>{children}</MicProvider>;
}
