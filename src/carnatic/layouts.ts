import { midiToFrequency, noteName } from '../dsp/notes';
import type { Shruti } from './shruti';
import type { Intonation, SwaraId } from './swaras';

/**
 * How the four strings are tuned, read from the THICKEST string (the one a
 * Western violinist calls G) to the THINNEST (E):
 * - 'sa-pa': mandra Sa · mandra Pa · madhya Sa · madhya Pa
 * - 'pa-sa': mandra Pa · madhya Sa · madhya Pa · tara Sa
 * Either way neighbouring strings are a pure fifth (Sa→Pa) or a pure fourth
 * (Pa→Sa) apart.
 */
export type CarnaticLayout = 'sa-pa' | 'pa-sa';

/** Physical strings, thickest first, with their standard (Western) pitches. */
export const PHYSICAL_STRINGS = [
  { id: 'G', midi: 55 },
  { id: 'D', midi: 62 },
  { id: 'A', midi: 69 },
  { id: 'E', midi: 76 },
] as const;

interface LayoutSlot {
  swara: Extract<SwaraId, 'S' | 'P'>;
  /** Sthayi relative to madhya Sa (−1 mandra, 0 madhya, +1 tara). */
  sthayi: number;
  /** Semitones from madhya Sa. */
  semitones: number;
}

const SLOTS: Record<CarnaticLayout, LayoutSlot[]> = {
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
};

export type TensionLevel = 'normal' | 'tight' | 'very-tight' | 'slack' | 'very-slack';

export interface LayoutString {
  /** Physical string (G, D, A or E). */
  id: string;
  swara: 'S' | 'P';
  sthayi: number;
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
 * Places a layout on the violin for a given shruti: picks the octave of
 * madhya Sa that keeps every string closest to its normal tension, then
 * computes the exact targets. Sa–Pa is a pure 3:2 fifth and octaves are
 * exact; with equal intonation the fifth is the piano's (700 cents).
 */
export function planLayout(layout: CarnaticLayout, shruti: Shruti, a4: number, intonation: Intonation): LayoutPlan {
  const slots = SLOTS[layout];
  let best: { midi: number; changes: number[]; risk: number } | null = null;
  for (let octave = 2; octave <= 6; octave++) {
    const midi = 12 * (octave + 1) + shruti.pc;
    const changes = slots.map((slot, i) => midi + slot.semitones + shruti.cents / 100 - PHYSICAL_STRINGS[i].midi);
    const risk = riskOf(changes);
    if (!best || risk < best.risk) best = { midi, changes, risk };
  }
  const { midi, changes, risk } = best!;
  const madhyaSa = midiToFrequency(midi, a4) * Math.pow(2, shruti.cents / 1200);
  const fifth = intonation === 'pure' ? 3 / 2 : Math.pow(2, 7 / 12);

  const strings = slots.map((slot, i): LayoutString => {
    const octaves = Math.floor(slot.semitones / 12); // Pa at −5 → mandra octave
    const base = slot.swara === 'S' ? 1 : fifth;
    const frequency = madhyaSa * base * Math.pow(2, slot.swara === 'S' ? slot.semitones / 12 : octaves);
    const change = changes[i];
    return {
      id: PHYSICAL_STRINGS[i].id,
      swara: slot.swara,
      sthayi: slot.sthayi,
      frequency,
      note: noteName(midi + slot.semitones),
      semitoneChange: Math.round(change * 100) / 100,
      tensionRatio: Math.pow(2, (2 * change) / 12),
      tension: tensionLevel(Math.round(change)),
    };
  });
  return {
    layout,
    madhyaSa,
    madhyaSaMidi: midi,
    strings,
    maxRaise: Math.max(0, ...changes),
    maxDrop: Math.max(0, ...changes.map((c) => -c)),
    risk,
  };
}

/** The layout that is gentlest on the strings for this shruti. */
export function gentlerLayout(shruti: Shruti, a4: number): CarnaticLayout {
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
