import { centsBetween, midiToFrequency, NOTE_NAMES } from '../dsp/notes';

/** The performer's Sa: a pitch class (C = 0) plus a fine offset in cents. */
export interface Shruti {
  pc: number;
  cents: number;
}

/** Kattai (shruti-box "black/white key" count) for each pitch class C..B. */
export const KATTAI = ['1', '1½', '2', '2½', '3', '4', '4½', '5', '5½', '6', '6½', '7'] as const;

export function shrutiName(s: Shruti): string {
  return NOTE_NAMES[s.pc];
}

export function formatCents(c: number): string {
  const r = Math.round(c * 10) / 10;
  if (Math.abs(r) < 0.05) return '±0';
  const v = Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1);
  return r > 0 ? `+${v}` : v;
}

/** Frequency of Sa with MIDI octave `octave` (Sa = E, octave 4 → E4). */
export function saFrequencyInOctave(s: Shruti, a4: number, octave: number): number {
  return midiToFrequency(12 * (octave + 1) + s.pc, a4) * Math.pow(2, s.cents / 1200);
}

/**
 * Turns a set of pitch readings (Hz) of a held Sa — from a shruti box,
 * tambura, keyboard or voice — into a Shruti.
 *
 * Readings are folded into one octave and clustered on a 1200-cent circle,
 * so octave errors and a tambura's Pa string do not move the result: the
 * densest cluster wins, then its readings are averaged.
 */
export function estimateShruti(readings: number[], a4: number): { shruti: Shruti; frequency: number; support: number } | null {
  const folded: number[] = [];
  for (const f of readings) {
    if (!(f > 0)) continue;
    const c = centsBetween(f, midiToFrequency(60, a4)); // cents above C4
    folded.push(((c % 1200) + 1200) % 1200);
  }
  if (folded.length < 8) return null;

  // Densest ±30-cent window on the circle.
  let bestCentre = 0;
  let bestCount = -1;
  for (const centre of folded) {
    let count = 0;
    for (const c of folded) if (circularDistance(c, centre) <= 30) count++;
    if (count > bestCount) {
      bestCount = count;
      bestCentre = centre;
    }
  }
  // Circular mean of the cluster, then a trimmed refinement.
  const cluster = folded.filter((c) => circularDistance(c, bestCentre) <= 30);
  let mean = circularMean(cluster);
  const tight = cluster.filter((c) => circularDistance(c, mean) <= 15);
  if (tight.length >= 5) mean = circularMean(tight);

  const support = bestCount / folded.length;
  const pc = ((Math.round(mean / 100) % 12) + 12) % 12;
  let cents = mean - pc * 100;
  if (cents > 600) cents -= 1200;
  if (cents < -600) cents += 1200;
  cents = Math.round(cents);
  const shruti = { pc, cents };
  return { shruti, frequency: saFrequencyInOctave(shruti, a4, 4), support };
}

function circularDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 1200;
  return d > 600 ? 1200 - d : d;
}

function circularMean(values: number[]): number {
  let x = 0;
  let y = 0;
  for (const v of values) {
    const a = (v / 1200) * 2 * Math.PI;
    x += Math.cos(a);
    y += Math.sin(a);
  }
  const angle = Math.atan2(y, x);
  return ((((angle / (2 * Math.PI)) * 1200) % 1200) + 1200) % 1200;
}
