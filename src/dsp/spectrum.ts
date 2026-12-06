import { FFT } from './fft';

/**
 * Hann-windowed power spectrum of a frame, plus the measurements the pitch
 * detector needs to tell a real note from an inharmonic sound (cymbals such
 * as a jalra, bells, bow scrapes):
 * - harmonic energy at k·f0, split into odd and even k (octave check),
 * - total energy in a band (harmonicity = harmonic / total),
 * - the strongest spectral peak (the "ring" of an unpitched sound).
 */
export class PowerSpectrum {
  readonly size: number;
  readonly power: Float64Array;
  private readonly fft: FFT;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly window: Float64Array;
  private readonly used: Uint8Array;

  constructor(size: number) {
    this.size = size;
    this.fft = new FFT(size);
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.power = new Float64Array(size / 2 + 1);
    this.used = new Uint8Array(size / 2 + 1);
    this.window = new Float64Array(size);
    for (let i = 0; i < size; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  }

  /** Transforms the last `size` samples of `frame`. */
  compute(frame: ArrayLike<number>): void {
    const n = this.size;
    const offset = frame.length - n;
    for (let i = 0; i < n; i++) {
      this.re[i] = frame[offset + i] * this.window[i];
      this.im[i] = 0;
    }
    this.fft.forward(this.re, this.im);
    for (let k = 0; k <= n / 2; k++) this.power[k] = this.re[k] * this.re[k] + this.im[k] * this.im[k];
  }

  /** Total energy between two frequencies. */
  bandEnergy(binHz: number, fromHz: number, toHz: number): number {
    const lo = Math.max(1, Math.floor(fromHz / binHz));
    const hi = Math.min(this.power.length - 1, Math.ceil(toHz / binHz));
    let sum = 0;
    for (let k = lo; k <= hi; k++) sum += this.power[k];
    return sum;
  }

  /**
   * Energy around the harmonics k·f0 (k = 1, 2, … up to maxHz), each taken
   * over the Hann main lobe (±2 bins, narrower when harmonics are close).
   */
  harmonics(f0: number, binHz: number, maxHz: number): { odd: number; even: number; total: number; count: number } {
    const used = this.used;
    used.fill(0);
    const spacing = f0 / binHz;
    const half = Math.max(1, Math.min(2, Math.floor((spacing - 1) / 2)));
    const last = this.power.length - 1;
    let odd = 0;
    let even = 0;
    let count = 0;
    for (let k = 1; k * f0 <= maxHz; k++) {
      const centre = Math.round((k * f0) / binHz);
      if (centre >= last) break;
      let e = 0;
      for (let b = Math.max(1, centre - half); b <= Math.min(last, centre + half); b++) {
        if (used[b]) continue;
        used[b] = 1;
        e += this.power[b];
      }
      if (k % 2) odd += e;
      else even += e;
      count++;
    }
    return { odd, even, total: odd + even, count };
  }

  /**
   * Strongest peak between two frequencies, refined by Gaussian (log-
   * parabolic) interpolation — accurate to a small fraction of a bin for a
   * Hann window. `prominence` is its height above the band's median, in dB.
   */
  peak(binHz: number, fromHz: number, toHz: number): { frequency: number; prominence: number } | null {
    const lo = Math.max(2, Math.floor(fromHz / binHz));
    const hi = Math.min(this.power.length - 2, Math.ceil(toHz / binHz));
    if (hi <= lo) return null;
    let best = lo;
    for (let k = lo + 1; k <= hi; k++) if (this.power[k] > this.power[best]) best = k;
    const p = this.power;
    if (!(p[best] > 0)) return null;
    const a = Math.log(p[best - 1] + 1e-30);
    const b = Math.log(p[best] + 1e-30);
    const c = Math.log(p[best + 1] + 1e-30);
    const denom = a - 2 * b + c;
    const offset = denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    const band = Array.from(p.subarray(lo, hi + 1)).sort((x, y) => x - y);
    const median = band[band.length >> 1] || 1e-30;
    return { frequency: (best + offset) * binHz, prominence: 10 * Math.log10(p[best] / median) };
  }
}
