import { describe, expect, it } from 'vitest';
import { resolveTarget, stringFrequency, VIOLIN, type TargetSettings } from '../../tuner/tunings';
import { centsBetween, nearestNote } from '../notes';
import { PitchTracker } from '../PitchTracker';
import type { PitchFrame } from '../PitchDetector';

const frame = (frequency: number, time: number, clarity = 0.97, db = -30): PitchFrame => ({
  frequency, clarity, db, time,
});

describe('notes', () => {
  it('names notes and cents', () => {
    const n = nearestNote(442, 440);
    expect(n.name).toBe('A');
    expect(n.octave).toBe(4);
    expect(n.cents).toBeCloseTo(7.85, 2);
    expect(nearestNote(261.6256).name).toBe('C');
    expect(nearestNote(261.6256).octave).toBe(4);
  });
});

describe('violin tuning targets', () => {
  const s = (id: string) => VIOLIN.strings.find((x) => x.id === id)!;

  it('pure fifths: G = 195.56, D = 293.33, A = 440, E = 660', () => {
    expect(stringFrequency(s('G'), 440, 'pure')).toBeCloseTo(195.556, 3);
    expect(stringFrequency(s('D'), 440, 'pure')).toBeCloseTo(293.333, 3);
    expect(stringFrequency(s('E'), 440, 'pure')).toBeCloseTo(660, 6);
  });

  it('equal temperament matches the piano', () => {
    expect(stringFrequency(s('G'), 440, 'equal')).toBeCloseTo(195.998, 3);
    expect(stringFrequency(s('E'), 440, 'equal')).toBeCloseTo(659.255, 3);
  });

  it('follows the A4 calibration', () => {
    expect(stringFrequency(s('A'), 442, 'pure')).toBe(442);
    expect(stringFrequency(s('E'), 442, 'pure')).toBeCloseTo(663, 6);
  });

  const base: TargetSettings = { mode: 'violin', a4: 440, temperament: 'pure', selectedString: 'auto' };

  it('auto-detects the string being played', () => {
    expect(resolveTarget(196.4, base).stringId).toBe('G');
    expect(resolveTarget(290, base).stringId).toBe('D');
    expect(resolveTarget(445, base).stringId).toBe('A');
    expect(resolveTarget(655, base).stringId).toBe('E');
  });

  it('measures against the pure-fifth target, not the piano note', () => {
    const t = resolveTarget(293.3333, base);
    expect(t.stringId).toBe('D');
    expect(Math.abs(t.cents)).toBeLessThan(0.01);
    const et = resolveTarget(293.3333, { ...base, temperament: 'equal' });
    expect(et.cents).toBeCloseTo(-1.955, 2);
  });

  it('falls back to chromatic between strings in auto mode', () => {
    const t = resolveTarget(349.23, base); // F4
    expect(t.stringId).toBeNull();
    expect(t.name).toBe('F');
  });

  it('a pinned string is measured even when far off', () => {
    const t = resolveTarget(180, { ...base, selectedString: 'G' });
    expect(t.stringId).toBe('G');
    expect(t.cents).toBeCloseTo(centsBetween(180, 4 / 9 * 440), 6);
  });

  it('chromatic mode ignores strings', () => {
    const t = resolveTarget(440, { ...base, mode: 'chromatic' });
    expect(t.stringId).toBeNull();
    expect(t.name).toBe('A');
  });
});

describe('PitchTracker', () => {
  it('needs two agreeing frames before showing a note', () => {
    const t = new PitchTracker();
    expect(t.update(frame(440, 0)).frequency).toBe(0);
    expect(t.update(frame(440, 0.03)).frequency).toBeCloseTo(440, 6);
  });

  it('ignores a single-frame outlier (octave slip / scratch)', () => {
    const t = new PitchTracker();
    let r = t.update(frame(440, 0));
    for (let i = 1; i < 10; i++) r = t.update(frame(440, i * 0.03));
    r = t.update(frame(880, 0.31));
    expect(r.frequency).toBeCloseTo(440, 3);
    r = t.update(frame(440, 0.34));
    expect(r.frequency).toBeCloseTo(440, 3);
  });

  it('switches note when a new pitch is confirmed', () => {
    const t = new PitchTracker();
    for (let i = 0; i < 10; i++) t.update(frame(440, i * 0.03));
    t.update(frame(293.3, 0.31));
    const r = t.update(frame(293.3, 0.34));
    expect(r.frequency).toBeCloseTo(293.3, 3);
  });

  it('smooths jitter but converges to the true pitch', () => {
    const t = new PitchTracker();
    let r = t.update(frame(440, 0));
    for (let i = 1; i < 60; i++) {
      const jitter = (i % 2 ? 1 : -1) * 0.002; // ±3.5 cents alternating
      r = t.update(frame(440 * (1 + jitter), i * 0.03));
    }
    expect(Math.abs(centsBetween(r.frequency, 440))).toBeLessThan(1);
  });

  it('follows a peg turn quickly (≥ 90% of a 20-cent move in 10 frames)', () => {
    const t = new PitchTracker();
    for (let i = 0; i < 10; i++) t.update(frame(440, i * 0.03));
    const target = 440 * Math.pow(2, 20 / 1200);
    let r = t.update(frame(target, 0.3));
    for (let i = 1; i < 10; i++) r = t.update(frame(target, 0.3 + i * 0.03));
    expect(centsBetween(r.frequency, 440)).toBeGreaterThan(18);
  });

  it('holds the reading briefly after the bow stops, then clears', () => {
    const t = new PitchTracker({ holdSeconds: 1 });
    for (let i = 0; i < 5; i++) t.update(frame(440, i * 0.03));
    const held = t.update(frame(0, 0.5, 0, -90));
    expect(held.frequency).toBeCloseTo(440, 3);
    expect(held.live).toBe(false);
    expect(t.update(frame(0, 1.5, 0, -90)).frequency).toBe(0);
  });

  it('rejects frames below the clarity and level thresholds', () => {
    const t = new PitchTracker({ minClarity: 0.85, minDb: -50 });
    t.update(frame(440, 0, 0.6));
    expect(t.update(frame(440, 0.03, 0.6)).frequency).toBe(0);
    t.update(frame(440, 0.06, 0.95, -60));
    expect(t.update(frame(440, 0.09, 0.95, -60)).frequency).toBe(0);
  });
});
