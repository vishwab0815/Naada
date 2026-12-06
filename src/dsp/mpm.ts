/**
 * McLeod Pitch Method helpers (McLeod & Wyvill, "A Smarter Way to Find
 * Pitch", 2005) plus a high-resolution period refinement.
 */

export interface PeriodEstimate {
  /** Period in samples (fractional). 0 when no periodicity was found. */
  period: number;
  /** Normalised square difference peak height, 0..1. ~1 = perfectly periodic. */
  clarity: number;
}

const NO_PERIOD: PeriodEstimate = { period: 0, clarity: 0 };

/** Vertex of the parabola through (−1, a), (0, b), (1, c). */
export function parabolicPeak(a: number, b: number, c: number): { offset: number; value: number } {
  const denom = a - 2 * b + c;
  if (denom >= 0 || Math.abs(denom) < 1e-15) return { offset: 0, value: b };
  let offset = (0.5 * (a - c)) / denom;
  if (offset > 1) offset = 1;
  else if (offset < -1) offset = -1;
  return { offset, value: b - 0.25 * (a - c) * offset };
}

/**
 * Converts an autocorrelation r[τ] of window x into the normalised square
 * difference function n[τ] = 2·r[τ] / m[τ], m[τ] = Σ (x[j]² + x[j+τ]²).
 */
export function computeNsdf(
  x: ArrayLike<number>,
  r: Float64Array,
  out: Float64Array,
  windowSize: number,
  maxLag: number,
): void {
  let m = 2 * r[0];
  for (let t = 0; t <= maxLag; t++) {
    if (t > 0) {
      const a = x[t - 1];
      const b = x[windowSize - t];
      m -= a * a + b * b;
    }
    out[t] = m > 1e-20 ? (2 * r[t]) / m : 0;
  }
}

/**
 * MPM peak picking: collects the highest maximum of every positive lobe of
 * the NSDF and returns the first one that reaches `threshold` × the global
 * best. Choosing the first strong lobe (rather than the highest) is what
 * prevents octave-down errors.
 */
export function pickPeriod(
  nsdf: Float64Array,
  minLag: number,
  maxLag: number,
  threshold: number,
): PeriodEstimate {
  const end = maxLag; // last index we may read is end + 1
  let pos = 1;
  // Skip the lobe around τ = 0, then the following negative region.
  while (pos < end && nsdf[pos] > 0) pos++;
  while (pos < end && nsdf[pos] <= 0) pos++;
  if (pos >= end) return NO_PERIOD;

  const candidates: number[] = [];
  let lobeMax = -1;
  while (pos < end) {
    const v = nsdf[pos];
    if (v > 0) {
      if (v > nsdf[pos - 1] && v >= nsdf[pos + 1]) {
        if (lobeMax < 0 || v > nsdf[lobeMax]) lobeMax = pos;
      }
    } else if (lobeMax >= 0) {
      candidates.push(lobeMax);
      lobeMax = -1;
    }
    pos++;
  }
  if (lobeMax >= 0) candidates.push(lobeMax);

  let best = 0;
  for (const c of candidates) {
    if (c >= minLag && nsdf[c] > best) best = nsdf[c];
  }
  if (best <= 0) return NO_PERIOD;

  const cutoff = threshold * best;
  for (const c of candidates) {
    if (c < minLag) continue;
    if (nsdf[c] >= cutoff) {
      const p = parabolicPeak(nsdf[c - 1], nsdf[c], nsdf[c + 1]);
      return { period: c + p.offset, clarity: Math.min(1, p.value) };
    }
  }
  return NO_PERIOD;
}

/**
 * Direct (time-domain) NSDF evaluator for single lags on the full-rate
 * window, using prefix sums of x² so each lag costs one multiply-add per
 * sample.
 */
export class LagEvaluator {
  private x: Float64Array = new Float64Array(0);
  private energy: Float64Array = new Float64Array(1);
  private size = 0;

  load(x: Float64Array, size: number): void {
    this.x = x;
    this.size = size;
    if (this.energy.length !== size + 1) this.energy = new Float64Array(size + 1);
    const e = this.energy;
    e[0] = 0;
    for (let i = 0; i < size; i++) e[i + 1] = e[i] + x[i] * x[i];
  }

  get totalEnergy(): number {
    return this.energy[this.size];
  }

  nsdf(lag: number): number {
    const w = this.size;
    if (lag <= 0 || lag >= w) return 0;
    const x = this.x;
    const n = w - lag;
    let cross = 0;
    for (let j = 0; j < n; j++) cross += x[j] * x[j + lag];
    const e = this.energy;
    const m = e[n] + (e[w] - e[lag]);
    return m > 1e-20 ? (2 * cross) / m : 0;
  }

  /**
   * Finds the local NSDF maximum nearest `center` (searching ±radius, then
   * hill-climbing if the best value sits on the search edge) and returns
   * its parabolically interpolated lag.
   */
  peakNear(center: number, radius: number): { lag: number; value: number } | null {
    const w = this.size;
    const lo = Math.max(2, Math.round(center) - radius);
    const hi = Math.min(w - 2, Math.round(center) + radius);
    if (hi <= lo) return null;
    let bestLag = lo;
    let bestVal = -Infinity;
    for (let t = lo; t <= hi; t++) {
      const v = this.nsdf(t);
      if (v > bestVal) {
        bestVal = v;
        bestLag = t;
      }
    }
    // Climb out of the search window if needed (bounded).
    let prev = this.nsdf(bestLag - 1);
    let next = this.nsdf(bestLag + 1);
    for (let steps = 0; steps < radius * 2 + 4; steps++) {
      if (next > bestVal && bestLag + 2 < w) {
        prev = bestVal;
        bestVal = next;
        bestLag++;
        next = this.nsdf(bestLag + 1);
      } else if (prev > bestVal && bestLag - 2 > 1) {
        next = bestVal;
        bestVal = prev;
        bestLag--;
        prev = this.nsdf(bestLag - 1);
      } else {
        break;
      }
    }
    const p = parabolicPeak(prev, bestVal, next);
    return { lag: bestLag + p.offset, value: p.value };
  }
}

/**
 * Refines a coarse period estimate on the full-rate window.
 *
 * 1. Locates the true first-period peak at full resolution.
 * 2. Re-measures the period at the m-th repetition (m·P ≈ half the window)
 *    and divides by m. The interpolation error of a peak is roughly
 *    constant in samples, so measuring across m periods shrinks the pitch
 *    error ~m-fold — this is what gives sub-0.1-cent precision.
 */
export function refinePeriod(
  evaluator: LagEvaluator,
  windowSize: number,
  coarsePeriod: number,
  searchRadius: number,
): PeriodEstimate {
  const first = evaluator.peakNear(coarsePeriod, searchRadius);
  if (!first || first.lag <= 1) return NO_PERIOD;
  const p1 = first.lag;
  const clarity = Math.min(1, first.value);

  const maxSpan = windowSize * 0.5;
  const m = Math.floor(maxSpan / p1);
  if (m < 2) return { period: p1, clarity };

  const radius = Math.min(Math.max(1, Math.floor(p1 / 3)), 2 + Math.ceil(m * 0.08));
  const multi = evaluator.peakNear(m * p1, radius);
  if (!multi) return { period: p1, clarity };

  const pm = multi.lag / m;
  // The pitch must have stayed steady across the span (no glide or bow
  // change); otherwise fall back to the single-period measurement.
  const consistent = Math.abs(pm - p1) < 0.25 + p1 * 0.002;
  if (multi.value < 0.5 || multi.value < clarity * 0.8 || !consistent) {
    return { period: p1, clarity };
  }
  return { period: pm, clarity };
}
