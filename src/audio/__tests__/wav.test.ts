import { describe, expect, it } from 'vitest';
import { TakeRecorder } from '../takes';
import { decodeWav, encodeWav } from '../wav';

describe('WAV files for saved takes', () => {
  it('round-trips 16-bit mono within two quantisation steps', () => {
    const rate = 22050;
    const samples = new Float32Array(rate);
    for (let i = 0; i < samples.length; i++) samples[i] = 0.8 * Math.sin((2 * Math.PI * 329.63 * i) / rate);
    samples[10] = 1.5; // clipped on the way in
    samples[11] = -1.5;
    const bytes = encodeWav(samples, rate);
    expect(bytes.length).toBe(44 + samples.length * 2);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    const back = decodeWav(bytes);
    expect(back.sampleRate).toBe(rate);
    expect(back.samples.length).toBe(samples.length);
    let worst = 0;
    for (let i = 0; i < samples.length; i++) {
      if (i === 10 || i === 11) continue;
      worst = Math.max(worst, Math.abs(back.samples[i] - samples[i]));
    }
    // ±32767 out, /32768 back: a 0.003% gain difference plus rounding.
    expect(worst).toBeLessThan(2 / 32768);
    expect(back.samples[10]).toBeCloseTo(1, 3);
    expect(back.samples[11]).toBeCloseTo(-1, 3);
  });

  it('records a take at half the device rate and keeps its pitch', () => {
    const rate = 48000;
    const rec = new TakeRecorder();
    const chunk = 1024;
    let n = 0;
    for (let c = 0; c < 47; c++) {
      const s = new Float32Array(chunk);
      for (let i = 0; i < chunk; i++, n++) s[i] = 0.5 * Math.sin((2 * Math.PI * 440 * n) / rate);
      rec.push(s, rate);
    }
    expect(rec.sampleRate).toBe(24000);
    expect(rec.seconds).toBeCloseTo((47 * chunk) / rate, 2);
    const { samples, sampleRate } = rec.finish();
    // Count zero crossings in the middle second: 2 per cycle of 440 Hz.
    let crossings = 0;
    const from = Math.round(sampleRate * 0.2);
    const to = from + sampleRate * 0.5;
    for (let i = from + 1; i < to; i++) if (samples[i - 1] < 0 !== samples[i] < 0) crossings++;
    expect(crossings / 2 / 0.5).toBeCloseTo(440, -1);
  });
});
