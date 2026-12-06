import { describe, expect, it } from 'vitest';
import { Autocorrelator } from '../fft';
import { centsBetween } from '../notes';
import { PitchDetector, type PitchFrame } from '../PitchDetector';
import { pushInChunks, rng, tone, violinHarmonics } from './signals';

/** Runs a signal through the detector; returns frames after warm-up. */
function detect(signal: Float32Array, sampleRate: number, chunk = 1024): PitchFrame[] {
  const d = new PitchDetector({ sampleRate });
  const frames: PitchFrame[] = [];
  pushInChunks(signal, chunk, (c) => d.push(c, (f) => frames.push(f)));
  return frames.slice(2);
}

function centsErrors(frames: PitchFrame[], truth: number): number[] {
  return frames.map((f) => (f.frequency > 0 ? centsBetween(f.frequency, truth) : NaN));
}

function stats(errors: number[]) {
  const valid = errors.filter((e) => Number.isFinite(e));
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const maxAbs = valid.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  return { mean, maxAbs, detected: valid.length / errors.length };
}

const VIOLIN_STRINGS_ET = { G3: 195.9977, D4: 293.6648, A4: 440, E5: 659.2551 };

describe('Autocorrelator', () => {
  it('matches the naive O(N²) autocorrelation', () => {
    const rand = rng(7);
    const w = 256;
    const x = Array.from({ length: w }, () => rand() * 2 - 1);
    const out = new Float64Array(w);
    new Autocorrelator(w).compute(x, out);
    for (const tau of [0, 1, 17, 100, 255]) {
      let s = 0;
      for (let j = 0; j + tau < w; j++) s += x[j] * x[j + tau];
      expect(out[tau]).toBeCloseTo(s, 9);
    }
  });
});

describe('PitchDetector accuracy', () => {
  for (const sampleRate of [48000, 44100]) {
    for (const [name, f] of Object.entries(VIOLIN_STRINGS_ET)) {
      it(`pure sine ${name} @ ${sampleRate} Hz is within 0.02 cents`, () => {
        const s = tone({ sampleRate, frequency: f, seconds: 0.6 });
        const st = stats(centsErrors(detect(s, sampleRate), f));
        expect(st.detected).toBe(1);
        expect(st.maxAbs).toBeLessThan(0.02);
      });

      it(`bowed-violin spectrum ${name} @ ${sampleRate} Hz is within 0.05 cents`, () => {
        const s = tone({ sampleRate, frequency: f, seconds: 0.6, harmonics: violinHarmonics(30) });
        const st = stats(centsErrors(detect(s, sampleRate), f));
        expect(st.detected).toBe(1);
        expect(st.maxAbs).toBeLessThan(0.05);
      });
    }
  }

  it('resolves tiny detunings exactly (A4 at 440.0 … 441.0 Hz in 0.1 Hz steps)', () => {
    for (let f = 440; f <= 441.0001; f += 0.1) {
      const s = tone({ sampleRate: 48000, frequency: f, seconds: 0.4, harmonics: violinHarmonics(20) });
      const st = stats(centsErrors(detect(s, 48000), f));
      expect(st.maxAbs).toBeLessThan(0.05);
    }
  });

  it('is accurate across the whole range (100–2000 Hz sweep)', () => {
    const rand = rng(3);
    for (let i = 0; i < 40; i++) {
      const f = 100 * Math.pow(20, rand());
      const s = tone({ sampleRate: 48000, frequency: f, seconds: 0.4, harmonics: violinHarmonics(12), seed: i });
      const st = stats(centsErrors(detect(s, 48000), f));
      expect(st.detected, `f=${f}`).toBe(1);
      expect(st.maxAbs, `f=${f}`).toBeLessThan(0.1);
    }
  });

  it('does not jump an octave on a weak fundamental (G string, fundamental −20 dB)', () => {
    const f = VIOLIN_STRINGS_ET.G3;
    const s = tone({ sampleRate: 48000, frequency: f, seconds: 0.6, harmonics: violinHarmonics(30, 0.05) });
    const st = stats(centsErrors(detect(s, 48000), f));
    expect(st.detected).toBe(1);
    expect(st.maxAbs).toBeLessThan(0.1);
  });

  it('does not jump an octave on a missing fundamental', () => {
    const f = VIOLIN_STRINGS_ET.D4;
    const s = tone({ sampleRate: 48000, frequency: f, seconds: 0.6, harmonics: [0, 1, 0.6, 0.5, 0.3, 0.2] });
    const st = stats(centsErrors(detect(s, 48000), f));
    expect(st.detected).toBe(1);
    expect(st.maxAbs).toBeLessThan(0.1);
  });

  it('stays sub-cent with background noise (SNR 20 dB)', () => {
    for (const [name, f] of Object.entries(VIOLIN_STRINGS_ET)) {
      const s = tone({ sampleRate: 48000, frequency: f, seconds: 1, harmonics: violinHarmonics(30), noiseDb: -20, seed: 5 });
      const st = stats(centsErrors(detect(s, 48000), f));
      expect(st.detected, name).toBeGreaterThan(0.95);
      expect(Math.abs(st.mean), name).toBeLessThan(0.2);
      expect(st.maxAbs, name).toBeLessThan(1);
    }
  });

  it('averages a realistically unsteady bow to within 0.5 cents', () => {
    const f = VIOLIN_STRINGS_ET.A4;
    const s = tone({
      sampleRate: 48000, frequency: f, seconds: 2, harmonics: violinHarmonics(30),
      jitter: 0.0005, noiseDb: -30, seed: 11,
    });
    const st = stats(centsErrors(detect(s, 48000), f));
    expect(st.detected).toBeGreaterThan(0.95);
    expect(Math.abs(st.mean)).toBeLessThan(0.5);
  });

  it('reports silence as no pitch', () => {
    const frames = detect(new Float32Array(48000), 48000);
    expect(frames.every((fr) => fr.frequency === 0)).toBe(true);
  });

  it('rejects pure noise', () => {
    const rand = rng(9);
    const noise = Float32Array.from({ length: 48000 }, () => (rand() * 2 - 1) * 0.3);
    const frames = detect(noise, 48000);
    const confident = frames.filter((fr) => fr.frequency > 0 && fr.clarity > 0.9);
    expect(confident.length).toBe(0);
  });

  it('emits about one frame per hop regardless of chunk size', () => {
    const s = tone({ sampleRate: 48000, frequency: 440, seconds: 1 });
    for (const chunk of [128, 1024, 4096]) {
      const d = new PitchDetector({ sampleRate: 48000 });
      let count = 0;
      pushInChunks(s, chunk, (c) => d.push(c, () => count++));
      const expected = (48000 - d.windowSize) / Math.max(d.hopSize, chunk);
      expect(count).toBeGreaterThan(expected * 0.6);
      expect(count).toBeLessThan(expected * 1.6 + 2);
    }
  });
});
