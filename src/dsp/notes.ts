export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

/** Fractional MIDI note number for a frequency (A4 = 69). */
export function frequencyToMidi(frequency: number, a4 = 440): number {
  return 69 + 12 * Math.log2(frequency / a4);
}

export function midiToFrequency(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

/** Interval from `reference` to `frequency` in cents (100 cents = 1 semitone). */
export function centsBetween(frequency: number, reference: number): number {
  return 1200 * Math.log2(frequency / reference);
}

export function noteName(midi: number): { name: string; octave: number } {
  const n = Math.round(midi);
  return { name: NOTE_NAMES[((n % 12) + 12) % 12], octave: Math.floor(n / 12) - 1 };
}

export interface NearestNote {
  midi: number;
  name: string;
  octave: number;
  /** Equal-tempered target frequency of the note. */
  target: number;
  /** Deviation of the input from the target, in cents (−50..+50). */
  cents: number;
}

export function nearestNote(frequency: number, a4 = 440): NearestNote {
  const exact = frequencyToMidi(frequency, a4);
  const midi = Math.round(exact);
  const { name, octave } = noteName(midi);
  return { midi, name, octave, target: midiToFrequency(midi, a4), cents: (exact - midi) * 100 };
}
