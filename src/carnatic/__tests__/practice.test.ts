import { describe, expect, it } from 'vitest';
import { nearestLine, swaraLines, swarasthanaCents } from '../grid';
import { findRaga, swaraNaming } from '../ragas';
import { JUST_CENTS } from '../swaras';
import { takeStats } from '../takeStats';

const ALL = swaraNaming(null);
const MOHANAM = swaraNaming(findRaga('mohanam'));
const MMG = swaraNaming(findRaga('mela-15'));

describe('swara grid', () => {
  it('places swarasthanas by sthayi in just or equal intonation', () => {
    expect(swarasthanaCents(0, 0, 'pure')).toBe(0);
    expect(swarasthanaCents(7, -1, 'pure')).toBeCloseTo(JUST_CENTS[7] - 1200, 6);
    expect(swarasthanaCents(4, 1, 'equal')).toBe(1600);
  });

  it('lists all twelve swaras per octave without a raga', () => {
    const lines = swaraLines(ALL, 'pure', 0, 1199);
    expect(lines).toHaveLength(12);
    expect(lines[0]).toMatchObject({ id: 'S', sthayi: 0 });
  });

  it('lists only the raga swaras in raga mode, the others on request', () => {
    const lines = swaraLines(MOHANAM, 'pure', 0, 1200);
    expect(lines.map((l) => l.id)).toEqual(['S', 'R2', 'G3', 'P', 'D2', 'S']);
    expect(lines[lines.length - 1].sthayi).toBe(1);
    const all = swaraLines(MOHANAM, 'pure', 0, 1199, true);
    expect(all).toHaveLength(12);
    expect(all.filter((l) => !l.inRaga).map((l) => l.id)).toEqual(['R1', 'G2', 'M1', 'M2', 'D1', 'N2', 'N3']);
  });

  it('names the nearest swara with its deviation', () => {
    const ga = nearestLine(JUST_CENTS[4] + 12, MMG, 'pure', false);
    expect(ga.line).toMatchObject({ id: 'G3', sthayi: 0, inRaga: true });
    expect(ga.deviation).toBeCloseTo(12, 6);
    const lowPa = nearestLine(JUST_CENTS[7] - 1200 - 5, MMG, 'pure', false);
    expect(lowPa.line).toMatchObject({ id: 'P', sthayi: -1 });
    // Anya swara: Ma in Mohanam is flagged, not snapped to a raga swara.
    const ma = nearestLine(JUST_CENTS[5], MOHANAM, 'pure', false);
    expect(ma.line).toMatchObject({ id: 'M1', inRaga: false });
    // Raga-only snaps to the raga's nearest swara.
    expect(nearestLine(JUST_CENTS[5], MOHANAM, 'pure', true).line.id).toBe('G3');
  });
});

describe('held-note statistics of a take', () => {
  const HOP = 0.012;
  /** Builds a pitch track from [cents, seconds] segments (NaN = silence). */
  function track(segments: [number, number][]) {
    const times: number[] = [];
    const cents: number[] = [];
    let t = 0;
    for (const [c, seconds] of segments) {
      const n = Math.round(seconds / HOP);
      for (let i = 0; i < n; i++) {
        times.push(t);
        cents.push(c);
        t += HOP;
      }
    }
    return { times: Float32Array.from(times), cents: Float32Array.from(cents) };
  }

  it('judges held notes by swara, ignoring quick passing notes', () => {
    const ga = JUST_CENTS[4];
    const { times, cents } = track([
      [0 + 2, 1.0], // Sa, 2 cents sharp
      [NaN, 0.2],
      [ga - 20, 1.0], // Ga, 20 cents flat
      [JUST_CENTS[5], 0.06], // a passing Ma: too short to judge
      [JUST_CENTS[7], 0.8], // Pa, in tune
    ]);
    const s = takeStats(times, cents, MMG, 'pure', { hop: HOP });
    expect(s.perSwara.map((p) => p.id)).toEqual(['S', 'G3', 'P']);
    const g = s.perSwara.find((p) => p.id === 'G3')!;
    expect(g.meanDeviation).toBeCloseTo(-20, 1);
    expect(g.inTune).toBe(0);
    expect(s.perSwara.find((p) => p.id === 'S')!.inTune).toBe(1);
    expect(s.held).toBeCloseTo(2.8, 1);
    expect(s.inTune).toBeCloseTo(1.8 / 2.8, 2);
    expect(s.anya).toBe(0);
  });

  it('counts time on swaras outside the raga', () => {
    const { times, cents } = track([[JUST_CENTS[5], 1.0]]); // Ma in Mohanam
    const s = takeStats(times, cents, MOHANAM, 'pure', { hop: HOP });
    expect(s.anya).toBeCloseTo(1.0, 1);
    expect(s.perSwara[0]).toMatchObject({ id: 'M1', inRaga: false });
  });

  it('leaves gamakas out: a wide oscillation is not a held note', () => {
    const times: number[] = [];
    const cents: number[] = [];
    for (let i = 0; i < 200; i++) {
      times.push(i * HOP);
      cents.push(JUST_CENTS[4] + 150 * Math.sin((2 * Math.PI * 6 * i * HOP) / 1)); // ±150¢ kampitam at 6 Hz
    }
    const s = takeStats(Float32Array.from(times), Float32Array.from(cents), MMG, 'pure', { hop: HOP });
    expect(s.held).toBeLessThan(0.5);
    expect(s.voiced).toBeCloseTo(2.4, 1);
  });
});
