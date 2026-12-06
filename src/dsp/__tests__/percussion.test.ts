import { describe, expect, it } from 'vitest';
import { PitchDetector, type PitchFrame } from '../PitchDetector';
import { PitchTracker, type TrackedPitch } from '../PitchTracker';
import { gaussian, pushInChunks, rng, tone, violinHarmonics } from './signals';

const FS = 48000;

/**
 * A jalra (pair of small cymbals): a noisy strike, then inharmonic partials
 * from two slightly mistuned cymbals, decaying over about a second.
 */
function jalra(seconds: number, hits: number[], level: number, seed = 7): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(Math.round(seconds * FS));
  const partials = [
    [1843, 1.0, 1.4], [1861, 0.7, 1.3], [2931, 0.8, 0.9], [2957, 0.5, 0.9],
    [4118, 0.6, 0.6], [5307, 0.45, 0.45], [6872, 0.35, 0.3], [8236, 0.25, 0.25],
  ];
  for (const h of hits) {
    const start = Math.round(h * FS);
    const phases = partials.map(() => rand() * 2 * Math.PI);
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / FS;
      let s = 0;
      for (let k = 0; k < partials.length; k++) {
        const [f, a, tau] = partials[k];
        s += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t + phases[k]);
      }
      if (t < 0.012) s += 2.5 * gaussian(rand) * Math.exp(-t / 0.004);
      out[i] += s;
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= level / peak;
  return out;
}

function run(signal: Float32Array, detector = new PitchDetector({ sampleRate: FS })) {
  const tracker = new PitchTracker();
  const out: { frame: PitchFrame; tracked: TrackedPitch; ring: number | null }[] = [];
  pushInChunks(signal, 1024, (c) =>
    detector.push(c, (frame) => {
      const tracked = tracker.update(frame);
      const ring = tracked.unpitched ? detector.ringPeak()?.frequency ?? null : null;
      out.push({ frame, tracked, ring });
    }),
  );
  return out;
}

const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);

describe('percussion (jalra)', () => {
  it('a jalra alone shows no note, is flagged unpitched, and its ring is found', () => {
    const r = run(jalra(3, [0.2, 1.2, 2.2], 0.5));
    expect(r.filter((x) => x.tracked.frequency > 0)).toHaveLength(0);
    const flagged = r.filter((x) => x.tracked.unpitched);
    expect(flagged.length).toBeGreaterThan(r.length * 0.6);
    const rings = flagged.map((x) => x.ring!).filter((f) => f > 0);
    // The two lowest partials (1843/1861 Hz) are the loudest: the ring sits there.
    const inBand = rings.filter((f) => f > 1835 && f < 1870);
    expect(inBand.length).toBeGreaterThan(rings.length * 0.8);
  });

  it('violin + loud jalra strikes: no octave slips, stays live, within 1 cent', () => {
    const v = tone({ sampleRate: FS, frequency: 329.63, seconds: 3, harmonics: violinHarmonics(20), amplitude: 0.35, jitter: 0.0004, noiseDb: -35 });
    const j = jalra(3, [0.3, 0.8, 1.3, 1.8, 2.3], 0.45);
    const mix = v.map((x, i) => x + j[i]);
    const r = run(mix).filter((x) => x.frame.time > 0.25);
    const tracked = r.filter((x) => x.tracked.frequency > 0);
    expect(tracked.length).toBe(r.length);
    expect(r.filter((x) => x.tracked.live).length).toBeGreaterThanOrEqual(r.length * 0.95);
    for (const x of tracked) expect(Math.abs(cents(x.tracked.frequency, 329.63))).toBeLessThan(1);
  });

  it('a bowed note with a wide kampitam still counts as pitched', () => {
    const g = tone({ sampleRate: FS, frequency: 196, seconds: 1.5, harmonics: violinHarmonics(24), amplitude: 0.35, vibratoCents: 150, vibratoHz: 6, noiseDb: -30 });
    const r = run(g).filter((x) => x.frame.frequency > 0 && x.frame.time > 0.2);
    for (const x of r) expect(x.frame.harmonicity!).toBeGreaterThan(0.8);
  });

  it('the octave check never moves a real note (weak or missing fundamental, 160 Hz – 2 kHz)', () => {
    for (let f = 160; f < 2000; f *= Math.pow(2, 5 / 12)) {
      // A missing fundamental is only physical on the low strings.
      for (const level of f < 1000 ? [0, 0.15, 1] : [0.15, 1]) {
        const sig = tone({ sampleRate: FS, frequency: f, seconds: 0.5, harmonics: violinHarmonics(Math.max(4, Math.floor(8000 / f)), level), amplitude: 0.3, noiseDb: -40 });
        const voiced = run(sig).map((x) => x.frame).filter((x) => x.frequency > 0 && x.time > 0.15);
        expect(voiced.length, `${f.toFixed(0)} Hz level ${level}`).toBeGreaterThan(5);
        for (const x of voiced) expect(Math.abs(cents(x.frequency, f)), `${f.toFixed(0)} Hz level ${level}`).toBeLessThan(5);
      }
    }
  });

  it('white noise is never a note', () => {
    const rand = rng(3);
    const n = new Float32Array(FS).map(() => 0.2 * gaussian(rand));
    expect(run(n).filter((x) => x.tracked.frequency > 0)).toHaveLength(0);
  });

  it('every-hop mode analyses each hop inside large chunks (gamaka graph)', () => {
    const d = new PitchDetector({ sampleRate: FS, windowSeconds: 0.04, hopSeconds: 0.012, everyHop: true });
    const v = tone({ sampleRate: FS, frequency: 440, seconds: 1, harmonics: violinHarmonics(10), amplitude: 0.3 });
    const frames: PitchFrame[] = [];
    pushInChunks(v, 4096, (c) => d.push(c, (f) => frames.push(f)));
    expect(frames.length).toBeGreaterThan(75); // ~83 hops/s minus the first window
    const voiced = frames.filter((f) => f.frequency > 0);
    for (const f of voiced) expect(Math.abs(cents(f.frequency, 440))).toBeLessThan(0.5);
  });
});
