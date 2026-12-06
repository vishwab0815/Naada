import { JUST_CENTS, type Intonation, type SwaraId } from './swaras';

/** A horizontal swara line on a pitch graph. */
export interface SwaraLine {
  /** Cents above madhya Sa. */
  cents: number;
  id: SwaraId;
  sthayi: number;
  inRaga: boolean;
}

export interface Naming {
  names: SwaraId[];
  inRaga: boolean[];
}

/** Target of swarasthana `semitone` (0–11) in sthayi `sthayi`, in cents above madhya Sa. */
export function swarasthanaCents(semitone: number, sthayi: number, intonation: Intonation): number {
  return sthayi * 1200 + (intonation === 'pure' ? JUST_CENTS[semitone] : semitone * 100);
}

/**
 * Swara lines between two pitches (cents above madhya Sa). With a raga only
 * its own swaras are returned unless `includeAnya` is set.
 */
export function swaraLines(naming: Naming, intonation: Intonation, from: number, to: number, includeAnya = false): SwaraLine[] {
  const lines: SwaraLine[] = [];
  const first = Math.floor(from / 1200) - 1;
  const last = Math.ceil(to / 1200) + 1;
  for (let sthayi = first; sthayi <= last; sthayi++) {
    for (let st = 0; st < 12; st++) {
      const cents = swarasthanaCents(st, sthayi, intonation);
      if (cents < from || cents > to) continue;
      const inRaga = naming.inRaga[st];
      if (!inRaga && !includeAnya) continue;
      lines.push({ cents, id: naming.names[st], sthayi, inRaga });
    }
  }
  return lines;
}

/**
 * The swara nearest to a pitch, among the raga's swaras when `ragaOnly`
 * (falling back to all twelve when the raga has none nearby).
 */
export function nearestLine(cents: number, naming: Naming, intonation: Intonation, ragaOnly: boolean): { line: SwaraLine; deviation: number } {
  const lines = swaraLines(naming, intonation, cents - 700, cents + 700, !ragaOnly);
  let best: SwaraLine | null = null;
  for (const l of lines) if (!best || Math.abs(cents - l.cents) < Math.abs(cents - best.cents)) best = l;
  if (!best) return nearestLine(cents, naming, intonation, false);
  return { line: best, deviation: cents - best.cents };
}
