import type { ToneTimbre } from '../audio/referenceTone';
import type { Exercise } from '../carnatic/exercises';
import { isValidCustomStrings, STANDARD_STRINGS, type CarnaticLayout } from '../carnatic/layouts';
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
  /** The notes of a custom layout, thickest string first. */
  strings?: number[];
}

export interface Settings {
  /** Reference pitch for A4 in Hz. */
  a4: number;
  /**
   * equal = where a chromatic tuner puts every note; pure = pure fifths
   * (violin) / just-intonation swaras (Carnatic).
   */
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
  /** Sa (pitch class + cents). Default D. */
  shruti: Shruti;
  /** String layout, read from the thickest string. */
  layout: CarnaticLayout;
  /** MIDI note of each string for the custom layout, thickest first. */
  customStrings: number[];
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
  // Equal temperament: every target is where a chromatic tuner puts it.
  temperament: 'equal',
  mode: 'carnatic',
  selectedString: 'auto',
  tolerance: 2,
  sensitivity: 'medium',
  haptics: true,
  timbre: 'warm',
  view: 'violin3d',
  fineTuners: 'all',
  // Sa = D on Sa–Pa–Sa–Pa: D3 · A3 · D4 · A4 from the thickest string.
  shruti: { pc: 2, cents: 0 },
  layout: 'sa-pa',
  customStrings: [...STANDARD_STRINGS],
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

/** Bumped when stored settings need a one-time migration. */
export const SETTINGS_SCHEMA = 3;

/** Stored settings (any age, possibly partial or damaged) → usable settings. */
export function restoreSettings(stored: object): Settings {
  return sanitizeSettings(migrate({ ...DEFAULT_SETTINGS, ...stored }));
}

/**
 * One-time changes to stored settings, keeping everything else:
 * - schema 1 → 2: settings saved before Carnatic mode existed were in Western
 *   "violin" mode only because there was no alternative; move to Carnatic.
 * - 2 → 3: the old defaults (Sa = E on Pa–Sa–Pa–Sa, just intonation) become
 *   the violinist's real tuning, Sa = D on Sa–Pa–Sa–Pa (A–D–A–D from the
 *   thinnest string), measured in equal temperament like a chromatic tuner.
 */
function migrate(s: Settings & { schema?: number }): Settings {
  const schema = s.schema ?? 1;
  let out: Settings = s;
  if (schema < 2 && out.mode === 'violin') out = { ...out, mode: 'carnatic' };
  if (schema < 3) {
    out = { ...out, temperament: 'equal', shruti: { pc: 2, cents: 0 }, layout: 'sa-pa', selectedString: 'auto' };
  }
  return out;
}

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Fills gaps with defaults and pulls every value back into range. */
export function sanitizeSettings(input: Settings): Settings {
  const s = { ...DEFAULT_SETTINGS, ...input };
  delete (s as { schema?: number }).schema;
  const a4 = Math.round(clamp(s.a4, A4_MIN, A4_MAX, 440) * 10) / 10;
  const pc = Math.round(clamp(s.shruti?.pc, 0, 11, DEFAULT_SETTINGS.shruti.pc));
  const cents = Math.round(clamp(s.shruti?.cents, -50, 50, 0) * 10) / 10;
  return {
    ...s,
    a4,
    shruti: { pc, cents },
    temperament: s.temperament === 'pure' ? 'pure' : 'equal',
    layout: s.layout === 'sa-pa' || s.layout === 'pa-sa' || s.layout === 'custom' ? s.layout : DEFAULT_SETTINGS.layout,
    customStrings: isValidCustomStrings(s.customStrings) ? s.customStrings : [...STANDARD_STRINGS],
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
