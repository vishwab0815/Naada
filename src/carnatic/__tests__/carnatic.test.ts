import { describe, expect, it } from 'vitest';
import { centsBetween } from '../../dsp/notes';
import { resolveTarget, tuningContext, resolveWith, type TargetSettings } from '../../tuner/tunings';
import { BUILT_IN_EXERCISES, buildTimeline, findExercise } from '../exercises';
import { gentlerLayout, planLayout } from '../layouts';
import { findRaga, JANYAS, MELA_NAMES, melaScale, ragaSwaras, searchRagas, swaraNaming } from '../ragas';
import { scoreExercise, scoreNote, type PitchSample } from '../scoring';
import { estimateShruti, saFrequencyInOctave } from '../shruti';
import { JUST_CENTS, parseNotation, SWARA_SEMITONE, swaraLabel } from '../swaras';
import { COMMON_TALAS, findTala, SULADI_TALAS } from '../talas';

const E: { pc: number; cents: number } = { pc: 4, cents: 0 };
const SA = 440 * Math.pow(2, -5 / 12); // E4 = 329.6276 Hz
const semis = (ids: string[]) => ids.map((id) => SWARA_SEMITONE[id as keyof typeof SWARA_SEMITONE]);

describe('swaras', () => {
  it('just intonation: pure intervals from Sa and Pa', () => {
    expect(JUST_CENTS[7]).toBeCloseTo(701.955, 3); // Pa 3/2
    expect(JUST_CENTS[4]).toBeCloseTo(386.314, 3); // G3 5/4 — 14¢ below the piano
    expect(JUST_CENTS[5]).toBeCloseTo(498.045, 3); // M1 4/3
    expect(JUST_CENTS[11] - JUST_CENTS[7]).toBeCloseTo(386.314, 3); // N3 = major third above Pa
  });

  it('labels in every script', () => {
    expect(swaraLabel('G3', 'latin')).toBe('Ga₃');
    expect(swaraLabel('S', 'tamil')).toBe('ஸ');
    expect(swaraLabel('R2', 'telugu')).toBe('రి₂');
    expect(swaraLabel('N3', 'kannada')).toBe('ನಿ₃');
    expect(swaraLabel('D1', 'malayalam')).toBe('ധ₁');
    expect(swaraLabel('P', 'devanagari')).toBe('प');
    expect(swaraLabel('M2', 'latin', true)).toBe('M₂');
  });

  it('parses notation with sthayi marks, variants and karvai', () => {
    const { tokens, error } = parseNotation("s r2 g3 | m , | .n s' ṡ n. ||");
    expect(error).toBeNull();
    expect(tokens).toEqual([
      { kind: 'swara', letter: 'S', variant: null, sthayi: 0 },
      { kind: 'swara', letter: 'R', variant: 2, sthayi: 0 },
      { kind: 'swara', letter: 'G', variant: 3, sthayi: 0 },
      { kind: 'swara', letter: 'M', variant: null, sthayi: 0 },
      { kind: 'karvai' },
      { kind: 'swara', letter: 'N', variant: null, sthayi: -1 },
      { kind: 'swara', letter: 'S', variant: null, sthayi: 1 },
      { kind: 'swara', letter: 'S', variant: null, sthayi: 1 },
      { kind: 'swara', letter: 'N', variant: null, sthayi: -1 },
    ]);
    expect(parseNotation('s x').error).toMatch(/x/);
    expect(parseNotation('p2').error).toMatch(/no variants/);
  });
});

describe('shruti', () => {
  it('E shruti, madhya octave = 329.63 Hz', () => {
    expect(saFrequencyInOctave(E, 440, 4)).toBeCloseTo(329.6276, 4);
  });

  it('listens for Sa through octave slips and a tambura Pa', () => {
    const sa = SA * Math.pow(2, -7 / 1200); // E −7¢
    const readings: number[] = [];
    for (let i = 0; i < 40; i++) readings.push(sa * Math.pow(2, ((i % 5) - 2) / 1200));
    for (let i = 0; i < 10; i++) readings.push(sa / 2); // lower octave
    for (let i = 0; i < 12; i++) readings.push(sa * 1.5); // Pa string
    const r = estimateShruti(readings, 440)!;
    expect(r.shruti).toEqual({ pc: 4, cents: -7 });
  });

  it('wraps across the octave boundary (B +45¢ / C −55¢)', () => {
    const f = 246.942 * Math.pow(2, 48 / 1200) * 2; // B4 +48¢
    const r = estimateShruti(new Array(20).fill(0).map((_, i) => f * Math.pow(2, ((i % 3) - 1) * 4 / 1200)), 440)!;
    expect(r.shruti).toEqual({ pc: 11, cents: 48 });
  });

  it('needs enough readings', () => {
    expect(estimateShruti([330, 330], 440)).toBeNull();
  });
});

describe('violin layouts', () => {
  it('E shruti, Pa–Sa–Pa–Sa: B3 E4 B4 E5 (thickest → thinnest)', () => {
    const p = planLayout('pa-sa', E, 440, 'pure');
    expect(p.strings.map((s) => `${s.id}:${s.swara}${s.sthayi}:${s.note.name}${s.note.octave}`)).toEqual([
      'G:P-1:B3', 'D:S0:E4', 'A:P0:B4', 'E:S1:E5',
    ]);
    expect(p.strings.map((s) => s.semitoneChange)).toEqual([4, 2, 2, 0]);
    expect(p.madhyaSa).toBeCloseTo(SA, 3);
    expect(p.strings[0].frequency).toBeCloseTo(SA * 0.75, 3); // pure fourth below Sa
    expect(p.strings[2].frequency).toBeCloseTo(SA * 1.5, 3); // pure fifth
    expect(p.strings[3].frequency).toBeCloseTo(SA * 2, 3);
    expect(p.strings[0].tension).toBe('very-tight');
  });

  it('E shruti, Sa–Pa–Sa–Pa: E3 B3 E4 B4', () => {
    const p = planLayout('sa-pa', E, 440, 'pure');
    expect(p.strings.map((s) => `${s.note.name}${s.note.octave}`)).toEqual(['E3', 'B3', 'E4', 'B4']);
    expect(p.strings.map((s) => s.semitoneChange)).toEqual([-3, -3, -5, -5]);
    expect(p.madhyaSa).toBeCloseTo(SA, 3);
  });

  it('picks the octave that keeps strings near normal tension', () => {
    const d = planLayout('pa-sa', { pc: 2, cents: 0 }, 440, 'pure'); // D: A3 D4 A4 D5
    expect(d.strings.map((s) => `${s.note.name}${s.note.octave}`)).toEqual(['A3', 'D4', 'A4', 'D5']);
    const g = planLayout('sa-pa', { pc: 7, cents: 0 }, 440, 'pure'); // G: G3 D4 G4 D5
    expect(g.strings.map((s) => s.semitoneChange)).toEqual([0, 0, -2, -2]);
  });

  it('fine cents and equal intonation', () => {
    const p = planLayout('pa-sa', { pc: 4, cents: -10 }, 440, 'equal');
    expect(centsBetween(p.madhyaSa, SA)).toBeCloseTo(-10, 2);
    expect(centsBetween(p.strings[2].frequency, p.madhyaSa)).toBeCloseTo(700, 6);
  });

  it('suggests the gentler layout', () => {
    expect(gentlerLayout(E, 440)).toBe('sa-pa');
    expect(gentlerLayout({ pc: 2, cents: 0 }, 440)).toBe('pa-sa');
  });
});

describe('Carnatic tuner targets (the pinned-string fix)', () => {
  const base: TargetSettings = {
    mode: 'carnatic', a4: 440, temperament: 'pure', selectedString: 'auto',
    shruti: E, layout: 'pa-sa', ragaId: null,
  };

  it('auto: open strings are named by swara and physical string', () => {
    const t = resolveTarget(247.5, base);
    expect(t.stringId).toBe('G');
    expect(t.swara).toMatchObject({ id: 'P', sthayi: -1 });
    expect(t.cents).toBeCloseTo(centsBetween(247.5, SA * 0.75), 4);
  });

  it('pinned G string measures against Pa (B3), not Western G3', () => {
    const t = resolveTarget(247.22, { ...base, selectedString: 'G' });
    expect(t.stringId).toBe('G');
    expect(Math.abs(t.cents)).toBeLessThan(0.1);
    // A string still at Western G3 must read ≈ 4 semitones flat → tighten.
    expect(resolveTarget(196, { ...base, selectedString: 'G' }).cents).toBeCloseTo(-401.96, 1);
  });

  it('between strings it names the nearest swara (just intonation)', () => {
    const r2 = SA * (9 / 8);
    const t = resolveTarget(r2 * Math.pow(2, 3 / 1200), base);
    expect(t.stringId).toBeNull();
    expect(t.swara).toMatchObject({ id: 'R2', sthayi: 0, inRaga: true });
    expect(t.cents).toBeCloseTo(3, 4);
    // G3 is 386¢: an equal-tempered G♯4 (400¢) reads +14¢ sharp.
    const gs = resolveTarget(415.305, base);
    expect(gs.swara?.id).toBe('G3');
    expect(gs.cents).toBeCloseTo(13.7, 1);
  });

  it('flags anya swaras in a raga and uses its names', () => {
    const ctx = tuningContext({ ...base, ragaId: 'mohanam' });
    const ma = resolveWith(SA * (4 / 3), ctx);
    expect(ma.swara).toMatchObject({ id: 'M1', inRaga: false });
    const ga = resolveWith(SA * 1.25, ctx);
    expect(ga.swara).toMatchObject({ id: 'G3', inRaga: true });
    const kanakangi = tuningContext({ ...base, ragaId: 'mela-1' });
    expect(resolveWith(SA * (9 / 8), kanakangi).swara?.id).toBe('G1');
  });

  it('sthayi follows octaves (tara Sa wraps upward)', () => {
    const t = resolveTarget(SA * 2 * Math.pow(2, -20 / 1200) * 2, base);
    expect(t.swara).toMatchObject({ id: 'S', sthayi: 2 });
  });
});

describe('ragas', () => {
  it('all 72 melakartas: names and the chakra rule', () => {
    expect(MELA_NAMES).toHaveLength(72);
    expect(melaScale(15)).toEqual(['S', 'R1', 'G3', 'M1', 'P', 'D1', 'N3']); // Mayamalavagowla
    expect(melaScale(22)).toEqual(['S', 'R2', 'G2', 'M1', 'P', 'D2', 'N2']); // Kharaharapriya
    expect(melaScale(29)).toEqual(['S', 'R2', 'G3', 'M1', 'P', 'D2', 'N3']); // Shankarabharanam
    expect(melaScale(65)).toEqual(['S', 'R2', 'G3', 'M2', 'P', 'D2', 'N3']); // Kalyani
    expect(melaScale(1)).toEqual(['S', 'R1', 'G1', 'M1', 'P', 'D1', 'N1']);
    expect(melaScale(72)).toEqual(['S', 'R3', 'G3', 'M2', 'P', 'D3', 'N3']);
    const seen = new Set<string>();
    for (let n = 1; n <= 72; n++) {
      const st = semis(melaScale(n));
      for (let i = 1; i < 7; i++) expect(st[i]).toBeGreaterThan(st[i - 1]);
      seen.add(st.join(','));
    }
    expect(seen.size).toBe(72);
  });

  it('every janya uses only its parent mela’s swaras', () => {
    for (const r of JANYAS) {
      const parent = new Set(melaScale(r.mela));
      for (const id of ragaSwaras(r)) expect(parent.has(id), `${r.name}: ${id}`).toBe(true);
    }
  });

  it('naming and search', () => {
    expect(swaraNaming(findRaga('mela-1')).names[2]).toBe('G1');
    expect(swaraNaming(null).names[3]).toBe('G2');
    expect(searchRagas('kalyani')[0].mela).toBe(65);
    expect(searchRagas('15').map((r) => r.name)).toContain('Mayamalavagowla');
  });
});

describe('talas', () => {
  it('Adi = Chatusra jati Triputa: clap 1 2 3 · clap wave · clap wave', () => {
    const adi = findTala('adi');
    expect(adi.beats.map((b) => b.kriya)).toEqual(['clap', 'finger', 'finger', 'finger', 'clap', 'wave', 'clap', 'wave']);
  });

  it('beat counts', () => {
    const n = (id: string) => findTala(id).beats.length;
    expect(n('rupaka')).toBe(6);
    expect(n('misra-chapu')).toBe(7);
    expect(n('khanda-chapu')).toBe(5);
    expect(n('khanda-ata')).toBe(14);
    expect(n('misra-jhampa')).toBe(10);
    expect(n('tisra-triputa')).toBe(7);
    expect(n('dhruva-chatusra')).toBe(14);
    expect(SULADI_TALAS).toHaveLength(35);
    expect(COMMON_TALAS.length).toBeGreaterThan(5);
  });
});

describe('exercises', () => {
  it('sarali varisai 1: 16 swaras over two avartanas of Adi', () => {
    const ex = findExercise('sarali-1')!;
    const { timeline } = buildTimeline(ex, 60, 1, 'pure');
    expect(timeline!.notes).toHaveLength(16);
    expect(timeline!.beats).toBe(16);
    expect(timeline!.notes[2]).toMatchObject({ swara: 'G3', sthayi: 0 });
    expect(timeline!.notes[7]).toMatchObject({ swara: 'S', sthayi: 1, cents: 1200 });
    expect(timeline!.duration).toBe(16);
  });

  it('karvai lengthens the previous swara', () => {
    const { timeline } = buildTimeline(findExercise('sarali-5')!, 60, 2, 'pure');
    const pa = timeline!.notes[4];
    expect(pa).toMatchObject({ swara: 'P', length: 2 });
    expect(pa.end - pa.start).toBeCloseTo(1, 6); // two half-beat slots in 2nd speed
    expect(timeline!.slots).toBe(32);
  });

  it('alankaram 1 (Dhruva) starts and ends as taught', () => {
    const ex = findExercise('alankaram-dhruva')!;
    const lines = ex.notation.split(' || ');
    expect(lines[0]).toBe('s r g m | g r | s r g r | s r g m');
    expect(lines[4]).toBe("p d n s' | n d | p d n d | p d n s'");
    expect(lines[5]).toBe("s' n d p | d n | s' n d n | s' n d p");
    expect(lines[lines.length - 1]).toBe('m g r s | r g | m g r g | m g r s');
  });

  it('every built-in exercise parses', () => {
    for (const ex of BUILT_IN_EXERCISES) {
      expect(buildTimeline(ex, 60, 1, 'pure').error, ex.id).toBeNull();
    }
  });
});

describe('scoring', () => {
  const ex = findExercise('sarali-1')!;
  const { timeline } = buildTimeline(ex, 60, 1, 'pure');
  const notes = timeline!.notes;

  const play = (offset: (i: number) => number | null, hop = 0.02): PitchSample[] => {
    const out: PitchSample[] = [];
    for (let t = 0; t < timeline!.duration; t += hop) {
      const i = Math.min(notes.length - 1, Math.floor(t));
      const o = offset(i);
      out.push({ t, cents: o === null ? null : notes[i].cents + o });
    }
    return out;
  };

  it('perfect playing scores 100', () => {
    expect(scoreExercise(notes, play(() => 2)).score).toBe(100);
  });

  it('flat, sharp, wrong, octave and missing', () => {
    expect(scoreNote(notes[2], play(() => -25)).verdict).toBe('flat');
    expect(scoreNote(notes[2], play(() => 22)).verdict).toBe('sharp');
    expect(scoreNote(notes[2], play(() => 100)).verdict).toBe('wrong');
    expect(scoreNote(notes[2], play(() => -1200)).verdict).toBe('octave');
    expect(scoreNote(notes[2], play(() => null)).verdict).toBe('missing');
  });

  it('late arrival', () => {
    const samples = play(() => 0).map((s) => {
      const into = s.t - Math.floor(s.t);
      return Math.floor(s.t) === 3 && into < 0.5 ? { t: s.t, cents: notes[2].cents } : s;
    });
    expect(scoreNote(notes[3], samples).verdict).toBe('late');
  });

  it('reports the swara that needs work', () => {
    const report = scoreExercise(notes, play((i) => (notes[i].swara === 'G3' ? -18 : 1)));
    expect(report.tip).toMatch(/G3 is 18¢ flat/);
    expect(report.perSwara.find((p) => p.swara === 'G3')!.meanDeviation).toBeCloseTo(-18, 6);
  });
});
