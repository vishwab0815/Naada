import { nearestLine, type Naming } from './grid';
import type { Intonation, SwaraId } from './swaras';

export interface SwaraTime {
  id: SwaraId;
  sthayi: number;
  inRaga: boolean;
  /** Seconds held on this swara. */
  time: number;
  /** Time-weighted mean deviation of the held notes (cents). */
  meanDeviation: number;
  /** Share of the held time within ±goodCents. */
  inTune: number;
  notes: number;
}

export interface TakeStats {
  /** Seconds with a clear pitch. */
  voiced: number;
  /** Seconds of held notes (steady on one swara for ≥ minHold). */
  held: number;
  /** Share of the held time within ±goodCents of its swara. */
  inTune: number;
  /** Held seconds on swaras outside the raga. */
  anya: number;
  perSwara: SwaraTime[];
}

export interface TakeStatsOptions {
  goodCents?: number;
  /** A note counts as held when it stays this close to one swara … */
  holdCents?: number;
  /** … for at least this long (s). Shorter passing notes and gamakas are left out. */
  minHold?: number;
  /** Frame spacing (s), for durations. */
  hop?: number;
}

/**
 * How well a take sat on its swaras. Only held notes are judged — gamakas
 * and passing notes move between swaras on purpose and would only blur
 * the picture.
 */
export function takeStats(
  times: ArrayLike<number>,
  cents: ArrayLike<number>,
  naming: Naming,
  intonation: Intonation,
  options: TakeStatsOptions = {},
): TakeStats {
  const goodCents = options.goodCents ?? 15;
  const holdCents = options.holdCents ?? 35;
  const minHold = options.minHold ?? 0.15;
  const n = times.length;
  const hop = options.hop ?? (n > 1 ? (times[n - 1] - times[0]) / (n - 1) : 0.012);

  let voiced = 0;
  const map = new Map<string, { id: SwaraId; sthayi: number; inRaga: boolean; time: number; devSum: number; good: number; notes: number }>();
  let held = 0;
  let good = 0;
  let anya = 0;

  let runKey = '';
  let run: { id: SwaraId; sthayi: number; inRaga: boolean; devs: number[]; start: number; last: number } | null = null;
  const close = () => {
    if (!run) return;
    const duration = run.devs.length * hop;
    if (duration >= minHold) {
      const key = `${run.id}:${run.sthayi}`;
      let e = map.get(key);
      if (!e) map.set(key, (e = { id: run.id, sthayi: run.sthayi, inRaga: run.inRaga, time: 0, devSum: 0, good: 0, notes: 0 }));
      const g = run.devs.filter((d) => Math.abs(d) <= goodCents).length * hop;
      e.time += duration;
      e.devSum += run.devs.reduce((a, b) => a + b, 0) * hop;
      e.good += g;
      e.notes++;
      held += duration;
      good += g;
      if (!run.inRaga) anya += duration;
    }
    run = null;
    runKey = '';
  };

  for (let i = 0; i < n; i++) {
    const c = cents[i];
    if (!Number.isFinite(c)) {
      close();
      continue;
    }
    voiced += hop;
    const { line, deviation } = nearestLine(c, naming, intonation, false);
    const key = `${line.id}:${line.sthayi}`;
    const t = times[i];
    if (Math.abs(deviation) > holdCents || key !== runKey || (run && t - run.last > hop * 3)) {
      close();
      if (Math.abs(deviation) > holdCents) continue;
      run = { id: line.id, sthayi: line.sthayi, inRaga: line.inRaga, devs: [], start: t, last: t };
      runKey = key;
    }
    run!.devs.push(deviation);
    run!.last = t;
  }
  close();

  const perSwara = [...map.values()]
    .map((e) => ({
      id: e.id,
      sthayi: e.sthayi,
      inRaga: e.inRaga,
      time: e.time,
      meanDeviation: e.devSum / e.time,
      inTune: e.good / e.time,
      notes: e.notes,
    }))
    .sort((a, b) => a.sthayi - b.sthayi || order(a.id) - order(b.id));

  return { voiced, held, inTune: held > 0 ? good / held : 0, anya, perSwara };
}

const ORDER: SwaraId[] = ['S', 'R1', 'R2', 'G1', 'R3', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N1', 'D3', 'N2', 'N3'];
function order(id: SwaraId): number {
  return ORDER.indexOf(id);
}
