import { findRaga, type Raga } from './ragas';
import { parseNotation, SWARA_SEMITONE, swaraCents, type Intonation, type NoteToken, type SwaraId, type SwaraLetter } from './swaras';
import { findTala, KALAM_SUBDIVISIONS, type Kalam, type Tala } from './talas';

export type ExerciseGroup = 'sarali' | 'janta' | 'alankaram' | 'custom';

export interface Exercise {
  id: string;
  group: ExerciseGroup;
  title: string;
  subtitle?: string;
  ragaId: string;
  talaId: string;
  /** Swara notation (see parseNotation); "|" and "||" mark beats/avartanas. */
  notation: string;
}

// ── Built-in lessons (Mayamalavagowla, the traditional first raga) ─────────

const MMG = 'mela-15';

const SARALI: string[] = [
  "s r g m | p d | n s' || s' n d p | m g | r s",
  "s r s r | s r | g m || s r g m | p d | n s' || s' n s' n | s' n | d p || s' n d p | m g | r s",
  "s r g s | r g | s r || s r g m | p d | n s' || s' n d s' | n d | s' n || s' n d p | m g | r s",
  "s r g m | s r | g m || s r g m | p d | n s' || s' n d p | s' n | d p || s' n d p | m g | r s",
  "s r g m | p , | s r || s r g m | p d | n s' || s' n d p | m , | s' n || s' n d p | m g | r s",
  "s r g m | p d | s r || s r g m | p d | n s' || s' n d p | m g | s' n || s' n d p | m g | r s",
  "s r g m | p d | n , || s r g m | p d | n s' || s' n d p | m g | r , || s' n d p | m g | r s",
  "s r g m | p m | g r || s r g m | p d | n s' || s' n d p | m p | d n || s' n d p | m g | r s",
  "s r g m | p m | d p || s r g m | p d | n s' || s' n d p | m p | g m || s' n d p | m g | r s",
];

const JANTA_1 = "s s r r | g g | m m || p p d d | n n | s' s' || s' s' n n | d d | p p || m m g g | r r | s s";

const DEGREE = ['s', 'r', 'g', 'm', 'p', 'd', 'n', "s'"];

/**
 * Alankaram: a pattern of scale steps sung from Sa up to tara Sa and back,
 * each line starting one swara higher (then lower). `bars` gives the anga
 * lengths so bar lines fall on the tala's divisions.
 */
function alankaram(pattern: number[], bars: number[]): string {
  const span = Math.max(...pattern);
  const lines: string[] = [];
  const write = (degrees: number[]) => {
    const parts: string[] = [];
    let k = 0;
    for (const len of bars) {
      parts.push(degrees.slice(k, k + len).map((d) => DEGREE[d]).join(' '));
      k += len;
    }
    lines.push(parts.join(' | '));
  };
  for (let start = 0; start + span <= 7; start++) write(pattern.map((p) => start + p));
  for (let top = 7; top - span >= 0; top--) write(pattern.map((p) => top - p));
  return lines.join(' || ');
}

export const BUILT_IN_EXERCISES: Exercise[] = [
  ...SARALI.map((notation, i) => ({
    id: `sarali-${i + 1}`,
    group: 'sarali' as const,
    title: `Sarali varisai ${i + 1}`,
    ragaId: MMG,
    talaId: 'adi',
    notation,
  })),
  { id: 'janta-1', group: 'janta', title: 'Janta varisai 1', ragaId: MMG, talaId: 'adi', notation: JANTA_1 },
  {
    id: 'alankaram-dhruva',
    group: 'alankaram',
    title: 'Alankaram 1 · Dhruva',
    subtitle: 'Chatusra jati Dhruva tala',
    ragaId: MMG,
    talaId: 'dhruva-chatusra',
    notation: alankaram([0, 1, 2, 3, 2, 1, 0, 1, 2, 1, 0, 1, 2, 3], [4, 2, 4, 4]),
  },
  {
    id: 'alankaram-triputa',
    group: 'alankaram',
    title: 'Alankaram 5 · Triputa',
    subtitle: 'Tisra jati Triputa tala',
    ragaId: MMG,
    talaId: 'tisra-triputa',
    notation: alankaram([0, 1, 2, 0, 1, 2, 3], [3, 2, 2]),
  },
  {
    id: 'alankaram-eka',
    group: 'alankaram',
    title: 'Alankaram 7 · Eka',
    subtitle: 'Chatusra jati Eka tala',
    ragaId: MMG,
    talaId: 'chatusra-eka',
    notation: alankaram([0, 1, 2, 3], [4]),
  },
];

export function findExercise(id: string, custom: Exercise[] = []): Exercise | null {
  return BUILT_IN_EXERCISES.find((e) => e.id === id) ?? custom.find((e) => e.id === id) ?? null;
}

// ── Resolving notation against a raga ──────────────────────────────────────

export interface ResolvedNote {
  swara: SwaraId;
  sthayi: number;
  /** Target, cents above madhya Sa. */
  cents: number;
}

/**
 * Picks the swara a letter means in this raga (g → G3 in Mayamalavagowla).
 * An explicit variant (g2) wins; otherwise the raga's own swara, otherwise
 * the usual default.
 */
export function resolveLetter(letter: SwaraLetter, variant: number | null, raga: Raga | null): SwaraId {
  if (letter === 'S' || letter === 'P') return letter;
  if (variant !== null) return `${letter}${variant}` as SwaraId;
  if (raga) {
    const own = [...raga.arohanam, ...raga.avarohanam].find((id) => id[0] === letter);
    if (own) return own;
  }
  const defaults: Record<string, SwaraId> = { R: 'R2', G: 'G3', M: 'M1', D: 'D2', N: 'N3' };
  return defaults[letter];
}

export function resolveToken(t: Extract<NoteToken, { kind: 'swara' }>, raga: Raga | null, intonation: Intonation): ResolvedNote {
  const swara = resolveLetter(t.letter, t.variant, raga);
  return { swara, sthayi: t.sthayi, cents: t.sthayi * 1200 + swaraCents(SWARA_SEMITONE[swara], intonation) };
}

// ── Timeline ──────────────────────────────────────────────────────────────

export interface TimelineNote extends ResolvedNote {
  /** Index of the first slot this note occupies. */
  slot: number;
  /** Slots it lasts (1 + karvais). */
  length: number;
  start: number; // seconds from the first beat
  end: number;
}

export interface Timeline {
  notes: TimelineNote[];
  /** Total slots (swara positions). */
  slots: number;
  slotSeconds: number;
  beatSeconds: number;
  /** Beats in the exercise, rounded up to whole avartanas. */
  beats: number;
  tala: Tala;
  duration: number;
}

export function buildTimeline(
  exercise: Pick<Exercise, 'notation' | 'ragaId' | 'talaId'>,
  bpm: number,
  kalam: Kalam,
  intonation: Intonation,
): { timeline: Timeline | null; error: string | null } {
  const parsed = parseNotation(exercise.notation);
  if (parsed.error) return { timeline: null, error: parsed.error };
  const raga = findRaga(exercise.ragaId);
  const tala = findTala(exercise.talaId);
  const perBeat = KALAM_SUBDIVISIONS[kalam];
  const beatSeconds = 60 / bpm;
  const slotSeconds = beatSeconds / perBeat;

  const notes: TimelineNote[] = [];
  parsed.tokens.forEach((t, slot) => {
    if (t.kind === 'karvai') {
      const last = notes[notes.length - 1];
      if (last) {
        last.length++;
        last.end += slotSeconds;
      }
      return;
    }
    const r = resolveToken(t, raga, intonation);
    notes.push({ ...r, slot, length: 1, start: slot * slotSeconds, end: (slot + 1) * slotSeconds });
  });
  if (notes.length === 0) return { timeline: null, error: 'Add some swaras' };
  const slots = parsed.tokens.length;
  const rawBeats = Math.ceil(slots / perBeat);
  const beats = Math.ceil(rawBeats / tala.beats.length) * tala.beats.length;
  return {
    timeline: { notes, slots, slotSeconds, beatSeconds, beats, tala, duration: beats * beatSeconds },
    error: null,
  };
}
