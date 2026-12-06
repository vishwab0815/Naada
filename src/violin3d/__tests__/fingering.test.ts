import { describe, expect, it } from 'vitest';
import { NOTE_STRING_RANGE_CENTS, resolveWith, tuningContext, type TargetSettings } from '../../tuner/tunings';
import { fingerFor, fingerInstruction, fingerStops, type Fingering } from '../fingering';

const SA = 440 * Math.pow(2, -5 / 12); // E4, madhya Sa for Sa = E
const cents = (f: number, c: number) => f * Math.pow(2, c / 1200);

const carnatic: TargetSettings = {
  mode: 'carnatic',
  a4: 440,
  temperament: 'pure',
  selectedString: 'auto',
  shruti: { pc: 4, cents: 0 },
  layout: 'pa-sa',
  ragaId: null,
};
// Pa–Sa–Pa–Sa with Sa = E: G→B3 (Pa), D→E4 (Sa), A→B4 (Pa), E→E5 (tara Sa).
const paSa = tuningContext(carnatic).strings;
const violin = tuningContext({ mode: 'violin', a4: 440, temperament: 'equal', selectedString: 'auto' }).strings;

describe('first-position fingers', () => {
  it('1st finger for one or two semitones, then 2nd, 3rd and 4th', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(fingerFor)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, null]);
    // Just swaras sit a little off the semitones: Ri₁ 1.12, Ma₂ 5.90.
    expect(fingerFor(1.117)).toBe(1);
    expect(fingerFor(5.902)).toBe(3);
  });
});

describe('where a note is stopped (Pa–Sa–Pa–Sa, Sa = E)', () => {
  it('Ga₃ is the 2nd finger on the Sa (D) string', () => {
    const ga = SA * 1.25;
    const { stops, outside } = fingerStops(ga, ga, paSa);
    expect(outside).toBeNull();
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ stringId: 'D', finger: 2 });
    expect(stops[0].kTarget).toBeCloseTo(3.863, 3);
  });

  it('on a Pa string: Dha 1st, Ni 2nd, Sa 3rd, Ri 4th finger', () => {
    const fingerOnA = (ratio: number) => fingerStops(SA * ratio, SA * ratio, paSa).stops.find((s) => s.stringId === 'A')?.finger;
    expect(fingerOnA(8 / 5)).toBe(1); // D1
    expect(fingerOnA(15 / 8)).toBe(2); // N3
    expect(fingerOnA(2)).toBe(3); // tara Sa
    expect(fingerOnA(9 / 4)).toBe(4); // tara R2
  });

  it('lists every string that reaches the note, easiest first', () => {
    const r2 = SA * 2 * (9 / 8); // tara Ri₂
    const { stops } = fingerStops(r2, r2, paSa);
    expect(stops.map((s) => [s.stringId, s.finger])).toEqual([
      ['E', 1],
      ['A', 4],
    ]);
  });

  it('keeps the played pitch apart from the swara, so the dot shows a high finger', () => {
    const ga = SA * 1.25;
    const [stop] = fingerStops(cents(ga, 20), ga, paSa).stops;
    expect(stop.k - stop.kTarget).toBeCloseTo(0.2, 6);
  });

  it('goes up the top string above first position', () => {
    const d2 = SA * 2 * (5 / 3); // tara Dha₂: 8.8 semitones up the E string
    const { stops } = fingerStops(d2, d2, paSa);
    expect(stops).toEqual([expect.objectContaining({ stringId: 'E', finger: null })]);
  });

  it('says when a note is out of reach', () => {
    expect(fingerStops(220, 220, paSa)).toMatchObject({ stops: [], outside: 'below', lowest: 'G' });
    const high = SA * 8;
    expect(fingerStops(high, high, paSa)).toMatchObject({ stops: [], outside: 'above' });
  });
});

describe('where a note is stopped (standard violin)', () => {
  it('B4 is the 1st finger on the A string, G4 the 3rd on the D string', () => {
    expect(fingerStops(493.88, 493.88, violin).stops).toEqual([expect.objectContaining({ stringId: 'A', finger: 1 })]);
    expect(fingerStops(392, 392, violin).stops).toEqual([expect.objectContaining({ stringId: 'D', finger: 3 })]);
  });
});

describe('finger instruction', () => {
  const base: Fingering = { label: 'Ga₃', stops: [], outside: null, lowest: 'G', cents: 0, anya: false, live: true };
  const ga = fingerStops(SA * 1.25, SA * 1.25, paSa);
  const r2 = fingerStops(SA * 2.25, SA * 2.25, paSa);

  it('names the string and finger, and which way to move a finger that is off', () => {
    expect(fingerInstruction({ ...base, ...ga, cents: 4 })).toEqual({ title: 'Ga₃ · D string, 2nd finger', detail: 'In tune' });
    expect(fingerInstruction({ ...base, ...ga, cents: 18 }).detail).toBe('Sharp: slide toward the scroll');
    expect(fingerInstruction({ ...base, ...ga, cents: -18 }).detail).toBe('Flat: slide toward the bridge');
  });

  it('mentions the other string and anya swaras', () => {
    const text = fingerInstruction({ ...base, ...r2, label: 'Ri₂ (tara)', anya: true });
    expect(text.title).toBe('Ri₂ (tara) · E string, 1st finger');
    expect(text.detail).toBe('In tune · not in the raga · or A string, 4th finger');
  });

  it('explains a note below the lowest string', () => {
    expect(fingerInstruction({ ...base, outside: 'below' }).detail).toBe('Lower than your open G string');
  });
});

describe('open string or fingered note (auto)', () => {
  const ctx = tuningContext(carnatic);
  // Ri₁ played 20¢ flat is 92¢ above the open Sa (D) string.
  const flatRi1 = cents(SA * (16 / 15), -20);

  it('while tuning, a pitch within a semitone is taken as the open string', () => {
    const t = resolveWith(flatRi1, ctx);
    expect(t.stringId).toBe('D');
    expect(t.cents).toBeCloseTo(91.7, 1);
  });

  it('while playing notes, only the nearest note counts', () => {
    const t = resolveWith(flatRi1, ctx, NOTE_STRING_RANGE_CENTS);
    expect(t.stringId).toBeNull();
    expect(t.swara).toMatchObject({ id: 'R1', sthayi: 0 });
    expect(t.cents).toBeCloseTo(-20, 6);
    // A slightly sharp open string is still the open string.
    expect(resolveWith(cents(SA, 30), ctx, NOTE_STRING_RANGE_CENTS).stringId).toBe('D');
  });
});
