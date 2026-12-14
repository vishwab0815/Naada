import { planLayout, type CarnaticLayout } from '../carnatic/layouts';
import { findRaga, swaraNaming } from '../carnatic/ragas';
import type { Shruti } from '../carnatic/shruti';
import { JUST_CENTS, type SwaraId } from '../carnatic/swaras';
import { centsBetween, midiToFrequency, nearestNote, noteName } from '../dsp/notes';

/**
 * - `pure`: strings tuned in beatless 3:2 fifths from the A string, the way
 *   violinists actually tune (G and D sit slightly lower, E slightly higher
 *   than on a piano). In Carnatic mode: just-intonation swaras.
 * - `equal`: equal temperament, to match a piano or keyboard.
 */
export type Temperament = 'pure' | 'equal';

export interface TuningString {
  id: string;
  /** Equal-tempered MIDI number of the open string. */
  midi: number;
  /** Frequency ratio to the reference A in pure-fifths tuning. */
  pureRatio: number;
}

export interface InstrumentTuning {
  id: string;
  name: string;
  strings: TuningString[];
}

export const VIOLIN: InstrumentTuning = {
  id: 'violin',
  name: 'Violin',
  strings: [
    { id: 'G', midi: 55, pureRatio: 4 / 9 },
    { id: 'D', midi: 62, pureRatio: 2 / 3 },
    { id: 'A', midi: 69, pureRatio: 1 },
    { id: 'E', midi: 76, pureRatio: 3 / 2 },
  ],
};

export function stringFrequency(s: TuningString, a4: number, temperament: Temperament): number {
  return temperament === 'pure' ? a4 * s.pureRatio : midiToFrequency(s.midi, a4);
}

export type TunerMode = 'violin' | 'carnatic' | 'chromatic';

export const DEFAULT_SHRUTI: Shruti = { pc: 4, cents: 0 }; // E

export interface TargetSettings {
  mode: TunerMode;
  a4: number;
  temperament: Temperament;
  /** 'auto' or a physical string id (G, D, A, E) to pin. */
  selectedString: string;
  shruti?: Shruti;
  layout?: CarnaticLayout;
  /** Notes of the custom layout, thickest string first. */
  customStrings?: readonly number[];
  ragaId?: string | null;
}

export interface SwaraTag {
  id: SwaraId;
  /** −1 mandra, 0 madhya, +1 tara … */
  sthayi: number;
  /** False when a raga is chosen and this swara is not in it (anya swara). */
  inRaga: boolean;
}

/** One open string's target. */
export interface StringTarget {
  /** Physical string: G, D, A or E (thickest → thinnest). */
  id: string;
  frequency: number;
  /** Nearest equal-tempered note, for display. */
  name: string;
  octave: number;
  /** Carnatic mode: the swara this string is tuned to. */
  swara?: SwaraTag;
}

export interface TunerTarget {
  /** Display name of the target note, e.g. "A". */
  name: string;
  octave: number;
  /** Target frequency in Hz. */
  frequency: number;
  /** Deviation of the played pitch from the target, in cents. */
  cents: number;
  /** Matching/pinned string id, or null when showing a free note/swara. */
  stringId: string | null;
  /** Carnatic mode: the swara heard (or the string's swara). */
  swara?: SwaraTag;
}

/** Everything needed to resolve pitches, computed once per settings change. */
export interface TuningContext {
  mode: TunerMode;
  a4: number;
  temperament: Temperament;
  selectedString: string;
  strings: StringTarget[];
  /** Carnatic mode: frequency of madhya-sthayi Sa on this instrument. */
  madhyaSa: number | null;
  naming: { names: SwaraId[]; inRaga: boolean[] };
}

export function tuningContext(settings: TargetSettings): TuningContext {
  const naming = swaraNaming(findRaga(settings.ragaId));
  if (settings.mode === 'carnatic') {
    const plan = planLayout(
      settings.layout ?? 'pa-sa',
      settings.shruti ?? DEFAULT_SHRUTI,
      settings.a4,
      settings.temperament,
      settings.customStrings,
    );
    return {
      mode: settings.mode,
      a4: settings.a4,
      temperament: settings.temperament,
      selectedString: settings.selectedString,
      madhyaSa: plan.madhyaSa,
      naming,
      strings: plan.strings.map((s) => ({
        id: s.id,
        frequency: s.frequency,
        name: s.note.name,
        octave: s.note.octave,
        swara: { id: s.swara, sthayi: s.sthayi, inRaga: true },
      })),
    };
  }
  return {
    mode: settings.mode,
    a4: settings.a4,
    temperament: settings.temperament,
    selectedString: settings.selectedString,
    madhyaSa: null,
    naming,
    strings:
      settings.mode === 'violin'
        ? VIOLIN.strings.map((s) => ({
            id: s.id,
            frequency: stringFrequency(s, settings.a4, settings.temperament),
            ...noteName(s.midi),
          }))
        : [],
  };
}

/** In auto mode a string is matched only within this distance. */
export const AUTO_STRING_RANGE_CENTS = 100;
/**
 * While fingered notes are being played, an open string matches only when it
 * is the nearest note: a flat Ri₁ (112¢ above Sa) is a fingered note, not
 * the open Sa string 95¢ sharp.
 */
export const NOTE_STRING_RANGE_CENTS = 50;

/**
 * Nearest swara to `frequency` given madhya Sa: one of the 12 swarasthanas
 * (just or equal tempered), with its sthayi and the deviation in cents.
 */
export function nearestSwara(
  frequency: number,
  madhyaSa: number,
  temperament: Temperament,
  naming: TuningContext['naming'],
): { tag: SwaraTag; cents: number; target: number } {
  const c = centsBetween(frequency, madhyaSa);
  let sthayi = Math.floor(c / 1200);
  const within = c - sthayi * 1200;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i <= 12; i++) {
    const t = i === 12 ? 1200 : temperament === 'pure' ? JUST_CENTS[i] : i * 100;
    const d = Math.abs(within - t);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  let semitone = best;
  if (semitone === 12) {
    semitone = 0;
    sthayi += 1;
  }
  const targetCents = sthayi * 1200 + (temperament === 'pure' ? JUST_CENTS[semitone] : semitone * 100);
  return {
    tag: { id: naming.names[semitone], sthayi, inRaga: naming.inRaga[semitone] },
    cents: c - targetCents,
    target: madhyaSa * Math.pow(2, targetCents / 1200),
  };
}

export function resolveWith(frequency: number, ctx: TuningContext, stringRange = AUTO_STRING_RANGE_CENTS): TunerTarget {
  if (ctx.strings.length > 0) {
    const pinned = ctx.strings.find((s) => s.id === ctx.selectedString);
    let best: { s: StringTarget; cents: number } | null = null;
    for (const s of pinned ? [pinned] : ctx.strings) {
      const cents = centsBetween(frequency, s.frequency);
      if (!best || Math.abs(cents) < Math.abs(best.cents)) best = { s, cents };
    }
    if (best && (pinned || Math.abs(best.cents) <= stringRange)) {
      const { s, cents } = best;
      return { name: s.name, octave: s.octave, frequency: s.frequency, cents, stringId: s.id, swara: s.swara };
    }
  }
  if (ctx.mode === 'carnatic' && ctx.madhyaSa) {
    const n = nearestSwara(frequency, ctx.madhyaSa, ctx.temperament, ctx.naming);
    const west = nearestNote(n.target, ctx.a4);
    return { name: west.name, octave: west.octave, frequency: n.target, cents: n.cents, stringId: null, swara: n.tag };
  }
  const n = nearestNote(frequency, ctx.a4);
  return { name: n.name, octave: n.octave, frequency: n.target, cents: n.cents, stringId: null };
}

/** Convenience for one-off lookups (tests); screens keep a TuningContext. */
export function resolveTarget(frequency: number, settings: TargetSettings): TunerTarget {
  return resolveWith(frequency, tuningContext(settings));
}
