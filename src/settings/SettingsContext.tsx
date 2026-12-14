import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, restoreSettings, sanitizeSettings, SETTINGS_SCHEMA, type Settings } from './settings';

export * from './settings';

const STORAGE_KEY = 'naada.settings.v1';

interface SettingsContextValue {
  settings: Settings;
  /** False until stored settings have been read. */
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setSettings((s) => restoreSettings({ ...s, ...JSON.parse(raw) }));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, schema: SETTINGS_SCHEMA })).catch(() => {});
  }, [settings, loaded]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => sanitizeSettings({ ...s, ...patch }));
  }, []);
  const reset = useCallback(
    () =>
      setSettings((s) => ({
        ...DEFAULT_SETTINGS,
        presets: s.presets,
        customExercises: s.customExercises,
        lessonScores: s.lessonScores,
        recordingEnabled: s.recordingEnabled,
      })),
    [],
  );

  const value = useMemo(() => ({ settings, loaded, update, reset }), [settings, loaded, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
