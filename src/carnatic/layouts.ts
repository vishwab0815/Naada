import { midiToFrequency, NOTE_NAMES, noteName } from '../dsp/notes';
import type { Shruti } from './shruti';
import { DEFAULT_SWARA, swaraCents, type Intonation, type SwaraId } from './swaras';

/**
 * How the four strings are tuned, read from the THICKEST string (the one a
 * Western violinist calls G) to the THINNEST (E):
 * - 'sa-pa': mandra Sa · mandra Pa · madhya Sa · madhya Pa
 * - 'pa-sa': mandra Pa · madhya Sa · madhya Pa · tara Sa
 * - 'custom': any note on each string (`customStrings`), named from Sa.
 * In the first two, neighbouring strings are a fifth (Sa→Pa) or a fourth
 * (Pa→Sa) apart.
 */
export type CarnaticLayout = 'sa-pa' | 'pa-sa' | 'custom';

/** Physical strings, thickest first, with their standard (Western) pitches. */
export const PHYSICAL_STRINGS = [
  { id: 'G', midi: 55 },
  { id: 'D', midi: 62 },
  { id: 'A', midi: 69 },
  { id: 'E', midi: 76 },
] as const;

/** Standard tuning as MIDI notes, thickest first: where custom strings start. */
export const STANDARD_STRINGS: readonly number[] = PHYSICAL_STRINGS.map((s) => s.midi);

/** Custom string notes stay between C2 and C7. */
export const CUSTOM_MIDI_MIN = 36;
export const CUSTOM_MIDI_MAX = 96;

/** Four whole MIDI notes in range, thickest first. */
export function isValidCustomStrings(notes: unknown): notes is number[] {
  return (
    Array.isArray(notes) &&
    notes.length === PHYSICAL_STRINGS.length &&
    notes.every((n) => Number.isInteger(n) && n >= CUSTOM_MIDI_MIN && n <= CUSTOM_MIDI_MAX)
  );
}

/** Note names of the strings without octaves, thickest first: "D–A–D–A". */
export function stringNotesLabel(notes: readonly number[]): string {
  return notes.map((m) => NOTE_NAMES[((m % 12) + 12) % 12]).join('–');
}

interface LayoutSlot {
  swara: Extract<SwaraId, 'S' | 'P'>;
  /** Sthayi relative to madhya Sa (−1 mandra, 0 madhya, +1 tara). */
  sthayi: number;
  /** Semitones from madhya Sa. */
  semitones: number;
}

const SLOTS: Record<Exclude<CarnaticLayout, 'custom'>, LayoutSlot[]> = {
  'sa-pa': [
    { swara: 'S', sthayi: -1, semitones: -12 },
    { swara: 'P', sthayi: -1, semitones: -5 },
    { swara: 'S', sthayi: 0, semitones: 0 },
    { swara: 'P', sthayi: 0, semitones: 7 },
  ],
  'pa-sa': [
    { swara: 'P', sthayi: -1, semitones: -5 },
    { swara: 'S', sthayi: 0, semitones: 0 },
    { swara: 'P', sthayi: 0, semitones: 7 },
    { swara: 'S', sthayi: 1, semitones: 12 },
  ],
};

export const LAYOUT_NAME: Record<CarnaticLayout, string> = {
  'sa-pa': 'Sa–Pa–Sa–Pa',
  'pa-sa': 'Pa–Sa–Pa–Sa',
  custom: 'Custom strings',
};

/** Short name for headers: the layout, or a custom tuning's notes ("D–A–D–A"). */
export function layoutLabel(plan: LayoutPlan): string {
  return plan.layout === 'custom' ? stringNotesLabel(plan.strings.map((s) => s.midi)) : LAYOUT_NAME[plan.layout];
}

export type TensionLevel = 'normal' | 'tight' | 'very-tight' | 'slack' | 'very-slack';

export interface LayoutString {
  /** Physical string (G, D, A or E). */
  id: string;
  /** Sa or Pa in the Sa–Pa layouts; any swara with custom strings. */
  swara: SwaraId;
  sthayi: number;
  /** Equal-tempered MIDI note of the open string (without Sa's fine cents). */
  midi: number;
  /** Target frequency in Hz. */
  frequency: number;
  /** Nearest equal-tempered note, for display ("B3"). */
  note: { name: string; octave: number };
  /** Change from the string's standard pitch, in semitones (+ = tighter). */
  semitoneChange: number;
  /** Tension relative to standard tuning (1 = unchanged). */
  tensionRatio: number;
  tension: TensionLevel;
}

export interface LayoutPlan {
  layout: CarnaticLayout;
  /** Frequency of madhya-sthayi Sa on this instrument. */
  madhyaSa: number;
  /** MIDI number of madhya Sa (equal tempered, without fine cents). */
  madhyaSaMidi: number;
  strings: LayoutString[];
  /** Largest tension increase (semitones) — drives the warning. */
  maxRaise: number;
  maxDrop: number;
  /** Lower is safer; used to compare layouts. */
  risk: number;
}

function tensionLevel(semitones: number): TensionLevel {
  if (semitones >= 3) return 'very-tight';
  if (semitones >= 2) return 'tight';
  if (semitones <= -5) return 'very-slack';
  if (semitones <= -3) return 'slack';
  return 'normal';
}

/** Tightening risks a broken string, loosening only a buzz: weight it double. */
function riskOf(changes: number[]): number {
  const up = Math.max(0, ...changes);
  const down = Math.max(0, ...changes.map((c) => -c));
  return Math.max(2 * up, down);
}

/**
 * Places a layout on the violin for a given shruti and computes the exact
 * target of each string.
 * - Sa–Pa layouts: picks the octave of madhya Sa that keeps every string
 *   closest to its normal tension.
 * - Custom strings: the notes are given; madhya Sa is the Sa nearest the
 *   middle of them, and each string is named as a swara from it.
 * With pure intonation each string is a just interval from Sa (Pa a beatless
 * 3:2); with equal intonation it is exactly where a chromatic tuner puts it.
 */
export function planLayout(
  layout: CarnaticLayout,
  shruti: Shruti,
  a4: number,
  intonation: Intonation,
  customStrings?: readonly number[],
): LayoutPlan {
  let saMidi: number;
  /** Semitones of each string from madhya Sa, thickest first. */
  let offsets: number[];
  if (layout === 'custom') {
    const notes = isValidCustomStrings(customStrings) ? customStrings : STANDARD_STRINGS;
    const middle = (notes[0] + notes[notes.length - 1]) / 2;
    saMidi = shruti.pc + 12 * Math.round((middle - shruti.pc) / 12);
    offsets = notes.map((m) => m - saMidi);
  } else {
    const slots = SLOTS[layout];
    let best: { midi: number; risk: number } | null = null;
    for (let octave = 2; octave <= 6; octave++) {
      const midi = 12 * (octave + 1) + shruti.pc;
      const risk = riskOf(slots.map((slot, i) => midi + slot.semitones + shruti.cents / 100 - PHYSICAL_STRINGS[i].midi));
      if (!best || risk < best.risk) best = { midi, risk };
    }
    saMidi = best!.midi;
    offsets = slots.map((slot) => slot.semitones);
  }
  const madhyaSa = midiToFrequency(saMidi, a4) * Math.pow(2, shruti.cents / 1200);
  const changes = offsets.map((o, i) => saMidi + o + shruti.cents / 100 - PHYSICAL_STRINGS[i].midi);

  const strings = offsets.map((offset, i): LayoutString => {
    const sthayi = Math.floor(offset / 12); // Pa at −5 → mandra
    const change = changes[i];
    return {
      id: PHYSICAL_STRINGS[i].id,
      swara: DEFAULT_SWARA[offset - 12 * sthayi],
      sthayi,
      midi: saMidi + offset,
      frequency: madhyaSa * Math.pow(2, swaraCents(offset, intonation) / 1200),
      note: noteName(saMidi + offset),
      semitoneChange: Math.round(change * 100) / 100,
      tensionRatio: Math.pow(2, (2 * change) / 12),
      tension: tensionLevel(Math.round(change)),
    };
  });
  return {
    layout,
    madhyaSa,
    madhyaSaMidi: saMidi,
    strings,
    maxRaise: Math.max(0, ...changes),
    maxDrop: Math.max(0, ...changes.map((c) => -c)),
    risk: riskOf(changes),
  };
}

/** The Sa–Pa layout that is gentlest on the strings for this shruti. */
export function gentlerLayout(shruti: Shruti, a4: number): Exclude<CarnaticLayout, 'custom'> {
  const a = planLayout('sa-pa', shruti, a4, 'pure');
  const b = planLayout('pa-sa', shruti, a4, 'pure');
  return b.risk < a.risk ? 'pa-sa' : 'sa-pa';
}

/** One-line advice for a string whose tension changes a lot. */
export function tensionAdvice(s: LayoutString): string | null {
  const pct = Math.round((s.tensionRatio - 1) * 100);
  switch (s.tension) {
    case 'very-tight':
      return `${s.id} string: about ${pct}% more tension than usual. Raise it slowly, a little at a time, and watch the bridge stays upright.`;
    case 'tight':
      return `${s.id} string: ${pct}% more tension than usual. Raise it gradually.`;
    case 'very-slack':
      return `${s.id} string: ${-pct}% less tension than usual. It may feel soft or buzz; that is normal for this shruti.`;
    default:
      return null;
  }
}
