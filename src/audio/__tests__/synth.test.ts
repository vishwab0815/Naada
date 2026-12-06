import { describe, expect, it } from 'vitest';
import { PitchDetector } from '../../dsp/PitchDetector';
import { PowerSpectrum } from '../../dsp/spectrum';
import { renderTalaSound, renderTamburaPluck } from '../synth';

function centroid(x: Float32Array, from: number, fs: number): number {
  const N = 4096;
  const spec = new PowerSpectrum(N);
  spec.compute(x.subarray(from, from + N));
  let num = 0;
  let den = 0;
  for (let k = 1; k < spec.power.length; k++) {
    num += k * (fs / N) * spec.power[k];
    den += spec.power[k];
  }
  return num / den;
}

describe('tambura synthesis', () => {
  const fs = 24000;
  const t0 = Date.now();
  const pluck = renderTamburaPluck({ frequency: 164.81, sampleRate: fs, seed: 3 });
  const ms = Date.now() - t0;

  it('renders a clean, normalised buffer quickly', () => {
    expect(pluck.length).toBe(Math.round(5.5 * fs));
    let peak = 0;
    for (const v of pluck) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeCloseTo(0.8, 5);
    expect(ms).toBeLessThan(400);
  });

  it('is in tune (within 0.5 cent of the requested Sa)', () => {
    const d = new PitchDetector({ sampleRate: fs });
    const readings: number[] = [];
    d.push(pluck.subarray(Math.round(0.3 * fs), Math.round(2.5 * fs)), () => {});
    for (let i = Math.round(0.5 * fs); i < Math.round(2.5 * fs); i += 2048) {
      d.push(pluck.subarray(i, i + 2048), (f) => f.frequency > 0 && readings.push(f.frequency));
    }
    expect(readings.length).toBeGreaterThan(5);
    for (const f of readings) expect(Math.abs(1200 * Math.log2(f / 164.81))).toBeLessThan(0.5);
  });

  it('has the jawari sweep: brightness falls after the pluck', () => {
    const early = centroid(pluck, Math.round(0.05 * fs), fs);
    const late = centroid(pluck, Math.round(1.6 * fs), fs);
    expect(early).toBeGreaterThan(late * 1.5);
  });
});

describe('tala sounds', () => {
  it('renders every kind', () => {
    for (const kind of ['sam', 'clap', 'wave', 'finger', 'sub'] as const) {
      const x = renderTalaSound(kind, 48000);
      expect(x.length).toBeGreaterThan(1000);
      expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    }
  });
});
