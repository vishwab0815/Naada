import type { TimelineNote } from './exercises';
import type { SwaraId } from './swaras';

/** One pitch reading during an exercise. */
export interface PitchSample {
  /** Seconds on the exercise timeline (0 = first beat). */
  t: number;
  /** Cents above madhya Sa, or null when no clear pitch was heard. */
  cents: number | null;
}

export type Verdict = 'good' | 'flat' | 'sharp' | 'wrong' | 'octave' | 'missing' | 'late';

export interface NoteScore {
  verdict: Verdict;
  /** Median deviation from the target in cents (null when missing/wrong). */
  deviation: number | null;
  /** For 'wrong': what was played instead, in cents above madhya Sa. */
  heard: number | null;
}

export interface ScoringOptions {
  /** |deviation| up to this counts as in tune. Default 15 cents. */
  goodCents?: number;
  /** Up to this it is flat/sharp rather than a wrong swara. Default 40. */
  closeCents?: number;
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Scores one note. The first 25% of the note (the move from the previous
 * swara) and the last 10% are ignored; the rest is judged by the median
 * pitch, so a short slip doesn't spoil a held note.
 */
export function scoreNote(note: TimelineNote, samples: PitchSample[], options: ScoringOptions = {}): NoteScore {
  const good = options.goodCents ?? 15;
  const close = options.closeCents ?? 40;
  const d = note.end - note.start;
  const from = note.start + Math.min(0.25 * d, 0.2);
  const to = note.end - Math.min(0.1 * d, 0.06);

  const inNote = samples.filter((s) => s.t >= note.start && s.t < note.end);
  const judged = samples.filter((s) => s.t >= from && s.t < to);
  const voiced = judged.filter((s) => s.cents !== null) as { t: number; cents: number }[];
  if (judged.length === 0 || voiced.length < Math.max(1, judged.length * 0.35)) {
    return { verdict: 'missing', deviation: null, heard: null };
  }

  const dev = median(voiced.map((s) => s.cents - note.cents));
  if (Math.abs(dev) > close) {
    const folded = dev - 1200 * Math.round(dev / 1200);
    if (Math.abs(dev) >= 600 && Math.abs(folded) <= close) {
      return { verdict: 'octave', deviation: folded, heard: note.cents + dev };
    }
    return { verdict: 'wrong', deviation: null, heard: note.cents + dev };
  }

  // Late: the right pitch only arrived well into the note.
  const firstRight = inNote.find((s) => s.cents !== null && Math.abs(s.cents - note.cents) <= close);
  if (firstRight && firstRight.t - note.start > Math.max(0.45 * d, 0.12)) {
    return { verdict: 'late', deviation: dev, heard: null };
  }

  if (Math.abs(dev) <= good) return { verdict: 'good', deviation: dev, heard: null };
  return { verdict: dev < 0 ? 'flat' : 'sharp', deviation: dev, heard: null };
}

export interface SwaraSummary {
  swara: SwaraId;
  sthayi: number;
  count: number;
  good: number;
  /** Mean deviation over notes that were in the right place (cents). */
  meanDeviation: number | null;
}

export interface ExerciseReport {
  scores: NoteScore[];
  /** 0–100: in tune = 1, flat/sharp/late = ½, otherwise 0. */
  score: number;
  counts: Record<Verdict, number>;
  perSwara: SwaraSummary[];
  /** The swara that most needs work, with a sentence, or null. */
  tip: string | null;
}

export function scoreExercise(notes: TimelineNote[], samples: PitchSample[], options: ScoringOptions = {}): ExerciseReport {
  const scores = notes.map((n) => scoreNote(n, samples, options));
  const counts: Record<Verdict, number> = { good: 0, flat: 0, sharp: 0, wrong: 0, octave: 0, missing: 0, late: 0 };
  let points = 0;
  for (const s of scores) {
    counts[s.verdict]++;
    if (s.verdict === 'good') points += 1;
    else if (s.verdict === 'flat' || s.verdict === 'sharp' || s.verdict === 'late') points += 0.5;
  }

  const bySwara = new Map<string, { swara: SwaraId; sthayi: number; count: number; good: number; devs: number[] }>();
  notes.forEach((n, i) => {
    const key = `${n.swara}:${n.sthayi}`;
    let e = bySwara.get(key);
    if (!e) bySwara.set(key, (e = { swara: n.swara, sthayi: n.sthayi, count: 0, good: 0, devs: [] }));
    e.count++;
    const s = scores[i];
    if (s.verdict === 'good') e.good++;
    if (s.deviation !== null && s.verdict !== 'octave') e.devs.push(s.deviation);
  });
  const perSwara = [...bySwara.values()]
    .map((e) => ({
      swara: e.swara,
      sthayi: e.sthayi,
      count: e.count,
      good: e.good,
      meanDeviation: e.devs.length ? e.devs.reduce((a, b) => a + b, 0) / e.devs.length : null,
    }))
    .sort((a, b) => a.sthayi - b.sthayi || swaraOrder(a.swara) - swaraOrder(b.swara));

  let tip: string | null = null;
  const worst = perSwara
    .filter((p) => p.meanDeviation !== null && p.count >= 2 && Math.abs(p.meanDeviation) >= 8)
    .sort((a, b) => Math.abs(b.meanDeviation!) - Math.abs(a.meanDeviation!))[0];
  if (worst) {
    const c = Math.round(Math.abs(worst.meanDeviation!));
    tip = `${worst.swara} is ${c}¢ ${worst.meanDeviation! < 0 ? 'flat' : 'sharp'} on average — ${worst.meanDeviation! < 0 ? 'place that finger a little higher' : 'place that finger a little lower'} on the string.`;
  } else if (counts.missing > notes.length * 0.3) {
    tip = 'Many swaras were not heard. Bow a little louder, or move the phone closer.';
  } else if (counts.late > notes.length * 0.2) {
    tip = 'Several swaras arrived late. Try a slower tempo until the changes feel easy.';
  }

  return { scores, score: notes.length ? Math.round((points / notes.length) * 100) : 0, counts, perSwara, tip };
}

const ORDER: SwaraId[] = ['S', 'R1', 'R2', 'G1', 'R3', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N1', 'D3', 'N2', 'N3'];
function swaraOrder(id: SwaraId): number {
  return ORDER.indexOf(id);
}
