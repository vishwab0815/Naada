/**
 * Offline sound synthesis (pure functions, no audio API): tambura plucks and
 * tala sounds, rendered once into sample arrays and then played as buffers.
 */

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PluckOptions {
  frequency: number;
  sampleRate: number;
  /** Length in seconds. Default 5.5. */
  seconds?: number;
  seed?: number;
}

const BLOCK = 32;

/**
 * One tambura string: a bright pluck whose spectrum is shaped by a jawari
 * "formant" that sweeps from the upper harmonics down to the lower ones,
 * the buzzing shimmer of the curved bridge. Additive synthesis with
 * recursive (rotating-phasor) oscillators, amplitudes updated per block.
 */
export function renderTamburaPluck(o: PluckOptions): Float32Array {
  const fs = o.sampleRate;
  const seconds = o.seconds ?? 5.5;
  const n = Math.round(seconds * fs);
  const out = new Float32Array(n);
  const rand = rng(o.seed ?? 1);
  const f0 = o.frequency;
  const count = Math.max(1, Math.min(36, Math.floor((0.42 * fs) / f0)));
  const decay = 2.6 * Math.min(1.4, Math.max(0.8, 160 / f0)) ** 0.5; // lower strings ring longer

  const cosw = new Float64Array(count);
  const sinw = new Float64Array(count);
  const re = new Float64Array(count);
  const im = new Float64Array(count);
  const base = new Float64Array(count);
  const tau = new Float64Array(count);
  const logF = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const h = k + 1;
    const detune = (rand() - 0.5) * 0.6; // ±0.3 cent: a living string
    const f = h * f0 * Math.pow(2, detune / 1200);
    const w = (2 * Math.PI * f) / fs;
    cosw[k] = Math.cos(w);
    sinw[k] = Math.sin(w);
    const phase = rand() * 2 * Math.PI;
    re[k] = Math.cos(phase);
    im[k] = Math.sin(phase);
    base[k] = 1 / Math.pow(h, 0.8);
    tau[k] = decay / (1 + 0.035 * h);
    logF[k] = Math.log2(f);
  }

  const amp = new Float64Array(count);
  const next = new Float64Array(count);
  const amplitudesAt = (t: number, into: Float64Array) => {
    // Jawari formant centre: from ~4.5 kHz down to ~0.8 kHz over ~1 s.
    const centre = Math.log2(800 + 3700 * Math.exp(-t / 0.9));
    const attack = 1 - Math.exp(-t / 0.004);
    for (let k = 0; k < count; k++) {
      const d = (logF[k] - centre) / 0.55;
      const formant = 0.16 + Math.exp(-0.5 * d * d);
      into[k] = base[k] * formant * attack * Math.exp(-t / tau[k]);
    }
  };

  amplitudesAt(0, amp);
  for (let start = 0; start < n; start += BLOCK) {
    const end = Math.min(n, start + BLOCK);
    amplitudesAt(end / fs, next);
    const len = end - start;
    for (let k = 0; k < count; k++) {
      const a0 = amp[k];
      const da = (next[k] - a0) / len;
      const c = cosw[k];
      const s = sinw[k];
      let x = re[k];
      let y = im[k];
      let a = a0;
      for (let i = start; i < end; i++) {
        out[i] += a * y;
        const nx = x * c - y * s;
        y = x * s + y * c;
        x = nx;
        a += da;
      }
      // Renormalise the phasor (rounding drift).
      const norm = 1 / Math.sqrt(x * x + y * y);
      re[k] = x * norm;
      im[k] = y * norm;
    }
    amp.set(next);
  }

  // Fade the tail to silence and normalise.
  const fade = Math.min(n, Math.round(0.4 * fs));
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  normalise(out, 0.8);
  return out;
}

export type TalaSound = 'sam' | 'clap' | 'wave' | 'finger' | 'sub';

/**
 * Tala sounds: a small-cymbal ting for claps (brighter and fuller on sam),
 * a soft wooden tock for the wave, gentle ticks for finger counts and
 * subdivisions.
 */
export function renderTalaSound(kind: TalaSound, sampleRate: number): Float32Array {
  const rand = rng(kind.length * 7919 + 13);
  const fs = sampleRate;
  const spec: Record<TalaSound, { seconds: number; partials: [number, number, number][]; noise: number; level: number }> = {
    sam: { seconds: 0.9, partials: [[2093, 1, 0.42], [2117, 0.8, 0.4], [3301, 0.7, 0.28], [4690, 0.45, 0.18], [6020, 0.3, 0.12]], noise: 1.6, level: 0.9 },
    clap: { seconds: 0.6, partials: [[2349, 1, 0.26], [2371, 0.7, 0.25], [3702, 0.6, 0.17], [5240, 0.35, 0.11]], noise: 1.4, level: 0.62 },
    wave: { seconds: 0.25, partials: [[612, 1, 0.05], [1371, 0.45, 0.03], [2210, 0.2, 0.02]], noise: 0.5, level: 0.45 },
    finger: { seconds: 0.18, partials: [[1480, 1, 0.035], [2960, 0.3, 0.02]], noise: 0.3, level: 0.32 },
    sub: { seconds: 0.1, partials: [[1760, 1, 0.018]], noise: 0.2, level: 0.16 },
  };
  const s = spec[kind];
  const n = Math.round(s.seconds * fs);
  const out = new Float32Array(n);
  for (const [f, a, tau] of s.partials) {
    const phase = rand() * 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      out[i] += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t + phase) * (1 - Math.exp(-t / 0.0007));
    }
  }
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    if (t > 0.01) break;
    out[i] += s.noise * (rand() * 2 - 1) * Math.exp(-t / 0.0025);
  }
  const fade = Math.min(n, Math.round(0.02 * fs));
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  normalise(out, s.level);
  return out;
}

function normalise(x: Float32Array, peakTarget: number): void {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  if (peak > 0) {
    const g = peakTarget / peak;
    for (let i = 0; i < x.length; i++) x[i] *= g;
  }
}
