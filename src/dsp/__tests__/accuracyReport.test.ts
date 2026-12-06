import { it } from 'vitest';
import { centsBetween } from '../notes';
import { PitchDetector, type PitchFrame } from '../PitchDetector';
import { pushInChunks, tone, violinHarmonics } from './signals';

/**
 * Prints a measured-accuracy table (run with `npm run test:report`).
 * Not an assertion suite — the assertions live in pitchDetector.test.ts.
 */
it.runIf(process.env.REPORT)('accuracy report', () => {
  const cases: [string, Parameters<typeof tone>[0]][] = [];
  const strings = { G3: 195.9977, D4: 293.6648, A4: 440, E5: 659.2551 };
  for (const [n, f] of Object.entries(strings)) {
    cases.push([`${n} sine`, { sampleRate: 48000, frequency: f, seconds: 1 }]);
    cases.push([`${n} violin spectrum`, { sampleRate: 48000, frequency: f, seconds: 1, harmonics: violinHarmonics(30) }]);
    cases.push([`${n} weak fundamental`, { sampleRate: 48000, frequency: f, seconds: 1, harmonics: violinHarmonics(30, 0.05) }]);
    cases.push([`${n} SNR 20 dB`, { sampleRate: 48000, frequency: f, seconds: 1, harmonics: violinHarmonics(30), noiseDb: -20 }]);
    cases.push([`${n} unsteady bow`, { sampleRate: 48000, frequency: f, seconds: 2, harmonics: violinHarmonics(30), noiseDb: -30, jitter: 0.0005 }]);
  }
  const rows: Record<string, string>[] = [];
  let totalMs = 0;
  let totalFrames = 0;
  for (const [label, opts] of cases) {
    const d = new PitchDetector({ sampleRate: opts.sampleRate });
    const frames: PitchFrame[] = [];
    const sig = tone(opts);
    const t0 = performance.now();
    pushInChunks(sig, 1024, (c) => d.push(c, (f) => frames.push(f)));
    totalMs += performance.now() - t0;
    totalFrames += frames.length;
    const errs = frames.slice(2).filter((f) => f.frequency > 0).map((f) => centsBetween(f.frequency, opts.frequency));
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    const sd = Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / errs.length);
    const max = Math.max(...errs.map(Math.abs));
    rows.push({ case: label, 'mean ¢': mean.toFixed(4), 'sd ¢': sd.toFixed(4), 'max |¢|': max.toFixed(4), detected: `${errs.length}/${frames.length - 2}` });
  }
  console.table(rows);
  console.log(`avg processing per analysis frame (Node/V8): ${(totalMs / totalFrames).toFixed(3)} ms`);
});
