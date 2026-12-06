/** Deterministic test-signal generators (no audio files needed). */

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

export interface ToneOptions {
  sampleRate: number;
  frequency: number;
  seconds: number;
  /** Harmonic amplitudes, index 0 = fundamental. */
  harmonics?: number[];
  amplitude?: number;
  /** White-noise level relative to signal RMS, in dB (e.g. -20 → SNR 20 dB). */
  noiseDb?: number;
  /** Random cycle-to-cycle frequency jitter (fraction, e.g. 0.001 = 0.1%). */
  jitter?: number;
  /** Vibrato depth in cents and rate in Hz. */
  vibratoCents?: number;
  vibratoHz?: number;
  seed?: number;
}

/** Bowed-string-like spectrum: Helmholtz motion ≈ sawtooth, 1/n amplitudes. */
export function violinHarmonics(count: number, fundamentalLevel = 1): number[] {
  const h: number[] = [];
  for (let n = 1; n <= count; n++) h.push(n === 1 ? fundamentalLevel : 1 / n);
  return h;
}

export function tone(o: ToneOptions): Float32Array {
  const rand = rng(o.seed ?? 1);
  const len = Math.round(o.sampleRate * o.seconds);
  const out = new Float32Array(len);
  const harmonics = o.harmonics ?? [1];
  const phases = harmonics.map(() => rand() * 2 * Math.PI);
  const nyquist = o.sampleRate / 2;
  let phase = 0;
  let jitterState = 0;
  for (let i = 0; i < len; i++) {
    let f = o.frequency;
    if (o.vibratoCents) {
      f *= Math.pow(2, (o.vibratoCents * Math.sin((2 * Math.PI * (o.vibratoHz ?? 5.5) * i) / o.sampleRate)) / 1200);
    }
    if (o.jitter) {
      // Slowly wandering (low-pass filtered) jitter, like a real bow.
      jitterState = 0.995 * jitterState + 0.1 * gaussian(rand) * o.jitter;
      f *= 1 + jitterState;
    }
    phase += (2 * Math.PI * f) / o.sampleRate;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) {
      if (o.frequency * (h + 1) >= nyquist * 0.95) break;
      s += harmonics[h] * Math.sin((h + 1) * phase + phases[h]);
    }
    out[i] = s;
  }
  // Normalise to requested peak amplitude.
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = (o.amplitude ?? 0.5) / (peak || 1);
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    out[i] *= gain;
    sumSq += out[i] * out[i];
  }
  if (o.noiseDb !== undefined) {
    const rms = Math.sqrt(sumSq / len);
    const noiseRms = rms * Math.pow(10, o.noiseDb / 20);
    for (let i = 0; i < len; i++) out[i] += noiseRms * gaussian(rand);
  }
  return out;
}

export function pushInChunks(
  data: Float32Array,
  chunk: number,
  push: (c: Float32Array) => void,
): void {
  for (let i = 0; i < data.length; i += chunk) push(data.subarray(i, Math.min(i + chunk, data.length)));
}
