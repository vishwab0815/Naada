import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToneTimbre } from '../audio/referenceTone';
import type { Exercise } from '../carnatic/exercises';
import type { CarnaticLayout } from '../carnatic/layouts';
import type { Shruti } from '../carnatic/shruti';
import type { SwaraScript } from '../carnatic/swaras';
import type { Kalam } from '../carnatic/talas';
import type { Temperament, TunerMode } from '../tuner/tunings';
import type { FineTuners } from '../violin3d/guidance';

export type Sensitivity = 'low' | 'medium' | 'high';
export type TunerView = 'violin3d' | 'gauge';
export type DroneFirst = 'pa' | 'ma' | 'ni';

/** Best and most recent score of a lesson. */
export interface LessonScore {
  best: number;
  last: number;
  /** ms since epoch of the last run. */
  at: number;
}

export interface ShrutiPreset {
  id: string;
  name: string;
  shruti: Shruti;
  layout: CarnaticLayout;
  a4: number;
}

export interface Settings {
  /** Reference pitch for A4 in Hz. */
  a4: number;
  /** pure = pure fifths (violin) / just-intonation swaras (Carnatic). */
  temperament: Temperament;
  mode: TunerMode;
  /** 'auto' or a pinned physical string id (G, D, A, E). */
  selectedString: string;
  /** In-tune window, ± cents. */
  tolerance: number;
  sensitivity: Sensitivity;
  haptics: boolean;
  timbre: ToneTimbre;
  /** Display: the 3D violin or the needle gauge. */
  view: TunerView;
  /** Which strings have a fine tuner, so advice names the right tool. */
  fineTuners: FineTuners;

  // ── Carnatic
  /** Sa (pitch class + cents). Default E. */
  shruti: Shruti;
  /** String layout, read from the thickest string. */
  layout: CarnaticLayout;
  script: SwaraScript;
  /** Selected raga (null = all 12 swaras). */
  ragaId: string | null;
  presets: ShrutiPreset[];

  // ── Practice
  droneFirst: DroneFirst;
  /** Seconds for one round of four plucks. */
  droneCycle: number;
  droneVolume: number;
  talaId: string;
  /** Beats (aksharas) per minute. */
  talaBpm: number;
  kalam: Kalam;
  talaVolume: number;
  /** Gamaka graph: fast tracking (40 ms window) instead of the steady tuner. */
  fastTracking: boolean;

  // ── Lessons and recordings
  customExercises: Exercise[];
  /** Tempo, speed and drone for lessons (separate from the practice tala). */
  lessonBpm: number;
  lessonKalam: Kalam;
  lessonDrone: boolean;
  /** Record lesson takes too (only when recording is allowed). */
  lessonRecord: boolean;
  lessonScores: Record<string, LessonScore>;
  /** Opt-in: allow saving practice recordings on this device. */
  recordingEnabled: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  a4: 440,
  temperament: 'pure',
  mode: 'carnatic',
  selectedString: 'auto',
  tolerance: 2,
  sensitivity: 'medium',
  haptics: true,
  timbre: 'warm',
  view: 'violin3d',
  fineTuners: 'all',
  shruti: { pc: 4, cents: 0 },
  layout: 'pa-sa',
  script: 'latin',
  ragaId: null,
  presets: [],
  droneFirst: 'pa',
  droneCycle: 4.2,
  droneVolume: 0.6,
  talaId: 'adi',
  talaBpm: 60,
  kalam: 1,
  talaVolume: 0.7,
  fastTracking: true,
  customExercises: [],
  lessonBpm: 60,
  lessonKalam: 1,
  lessonDrone: true,
  lessonRecord: false,
  lessonScores: {},
  recordingEnabled: false,
};

/** Minimum input level for each sensitivity (dBFS). */
export const SENSITIVITY_DB: Record<Sensitivity, number> = { low: -42, medium: -52, high: -62 };

export const A4_MIN = 400;
export const A4_MAX = 480;

const STORAGE_KEY = 'naada.settings.v1';
/** Bumped when stored settings need a one-time migration. */
const SCHEMA = 2;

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
        if (raw) setSettings((s) => sanitize(migrate({ ...s, ...JSON.parse(raw) })));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, schema: SCHEMA })).catch(() => {});
  }, [settings, loaded]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => sanitize({ ...s, ...patch }));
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

/**
 * Settings saved before Carnatic mode existed (schema 1) were in Western
 * "violin" mode only because there was no alternative: move them to
 * Carnatic mode once, keeping everything else.
 */
function migrate(s: Settings & { schema?: number }): Settings {
  if ((s.schema ?? 1) < 2 && s.mode === 'violin') return { ...s, mode: 'carnatic' };
  return s;
}

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

function sanitize(input: Settings): Settings {
  const s = { ...DEFAULT_SETTINGS, ...input };
  delete (s as { schema?: number }).schema;
  const a4 = Math.round(clamp(s.a4, A4_MIN, A4_MAX, 440) * 10) / 10;
  const pc = Math.round(clamp(s.shruti?.pc, 0, 11, 4));
  const cents = Math.round(clamp(s.shruti?.cents, -50, 50, 0) * 10) / 10;
  return {
    ...s,
    a4,
    shruti: { pc, cents },
    droneCycle: clamp(s.droneCycle, 2.5, 9, 4.2),
    droneVolume: clamp(s.droneVolume, 0, 1, 0.6),
    talaBpm: Math.round(clamp(s.talaBpm, 30, 200, 60)),
    talaVolume: clamp(s.talaVolume, 0, 1, 0.7),
    kalam: s.kalam === 2 || s.kalam === 3 ? s.kalam : 1,
    lessonBpm: Math.round(clamp(s.lessonBpm, 30, 200, 60)),
    lessonKalam: s.lessonKalam === 2 || s.lessonKalam === 3 ? s.lessonKalam : 1,
    lessonScores: s.lessonScores && typeof s.lessonScores === 'object' && !Array.isArray(s.lessonScores) ? s.lessonScores : {},
    presets: Array.isArray(s.presets) ? s.presets.slice(0, 20) : [],
    customExercises: Array.isArray(s.customExercises) ? s.customExercises.slice(0, 50) : [],
  };
}
