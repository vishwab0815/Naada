import { centsBetween } from '../dsp/notes';

/**
 * Where a played note is stopped on the violin: on which string, how far up
 * it and with which finger. Drives the finger markers on the 3D fingerboard.
 */

/** The 4th finger's reach in first position, with a little stretch. */
export const FIRST_POSITION_SEMIS = 7.5;
/** How far up the top string a higher note is still shown. */
export const TOP_STRING_SEMIS = 20;
/** A fingered note this close to its swara (or note) counts as in tune. */
export const FINGER_IN_TUNE_CENTS = 10;

/** 0 = open string, 1–4 = fingers in first position. */
export type Finger = 0 | 1 | 2 | 3 | 4;

export interface FingerStop {
  stringId: string;
  /** Semitones above the open string where the note is being played (fractional). */
  k: number;
  /** Semitones above the open string of the swara or note it is nearest. */
  kTarget: number;
  /** Finger in first position; null further up the string. */
  finger: Finger | null;
}

export interface Fingering {
  /** The swara or note, e.g. "Ga₃" or "B4". */
  label: string;
  /** Places to stop it, the one nearest the nut first. Empty when out of reach. */
  stops: FingerStop[];
  /** Why there is no stop: below the lowest open string, or beyond the fingerboard. */
  outside: 'below' | 'above' | null;
  /** The lowest open string, e.g. "G". */
  lowest: string;
  /** Deviation from the swara or note, in cents. */
  cents: number;
  /** Carnatic: the swara is not in the chosen raga (anya swara). */
  anya: boolean;
  /** Sound is present right now (false while the last reading is held). */
  live: boolean;
}

/**
 * First-position finger for a stop `k` semitones above the open string: the
 * 1st finger covers one and two semitones, the 2nd three and four, the 3rd
 * five and six, the 4th seven. On a Sa string that is Ri, Ga, Ma, Pa; on a
 * Pa string Dha, Ni, Sa, Ri.
 */
export function fingerFor(k: number): Finger | null {
  const n = Math.round(k);
  if (n <= 0) return 0;
  if (n <= 2) return 1;
  if (n <= 4) return 2;
  if (n <= 6) return 3;
  if (n === 7) return 4;
  return null;
}

/**
 * Every string that can play `targetFrequency` in first position, easiest
 * first. A note too high for first position is placed further up the top
 * string. `frequency` is what is actually being played, so the marker can
 * show a finger that is a little high or low.
 */
export function fingerStops(
  frequency: number,
  targetFrequency: number,
  strings: readonly { id: string; frequency: number }[],
): Pick<Fingering, 'stops' | 'outside' | 'lowest'> {
  if (strings.length === 0) return { stops: [], outside: null, lowest: '' };
  let top = strings[0];
  let low = strings[0];
  const stops: FingerStop[] = [];
  const stopOn = (s: { id: string; frequency: number }, finger: Finger | null, kTarget: number): FingerStop => ({
    stringId: s.id,
    k: centsBetween(frequency, s.frequency) / 100,
    kTarget,
    finger,
  });
  for (const s of strings) {
    if (s.frequency > top.frequency) top = s;
    if (s.frequency < low.frequency) low = s;
    const kTarget = centsBetween(targetFrequency, s.frequency) / 100;
    if (kTarget > -0.05 && kTarget <= FIRST_POSITION_SEMIS) stops.push(stopOn(s, fingerFor(kTarget), kTarget));
  }
  if (stops.length === 0) {
    const kTop = centsBetween(targetFrequency, top.frequency) / 100;
    if (kTop > FIRST_POSITION_SEMIS && kTop <= TOP_STRING_SEMIS) {
      stops.push(stopOn(top, null, kTop));
    } else {
      const below = centsBetween(targetFrequency, low.frequency) < 0;
      return { stops, outside: below ? 'below' : kTop > TOP_STRING_SEMIS ? 'above' : null, lowest: low.id };
    }
  }
  stops.sort((a, b) => a.kTarget - b.kTarget);
  return { stops, outside: null, lowest: low.id };
}

const ORDINAL = ['open', '1st finger', '2nd finger', '3rd finger', '4th finger'] as const;

function where(s: FingerStop): string {
  return `${s.stringId} string, ${s.finger === null ? 'higher up' : ORDINAL[s.finger]}`;
}

/** The text over the 3D violin while a fingered note is played. */
export function fingerInstruction(f: Fingering): { title: string; detail: string } {
  const [best, alt] = f.stops;
  if (!best) {
    return {
      title: f.label,
      detail: f.outside === 'below' ? `Lower than your open ${f.lowest} string` : 'Higher than the fingerboard reaches',
    };
  }
  const parts = [
    Math.abs(f.cents) <= FINGER_IN_TUNE_CENTS
      ? 'In tune'
      : f.cents > 0
        ? 'Sharp: slide toward the scroll'
        : 'Flat: slide toward the bridge',
  ];
  if (f.anya) parts.push('not in the raga');
  if (alt) parts.push(`or ${where(alt)}`);
  return { title: `${f.label} · ${where(best)}`, detail: parts.join(' · ') };
}
