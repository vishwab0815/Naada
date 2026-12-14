import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, restoreSettings, sanitizeSettings, SETTINGS_SCHEMA } from '../settings';

describe('stored settings', () => {
  it('a fresh install starts on A–D–A–D (Sa = D, Sa–Pa–Sa–Pa) in equal temperament', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ temperament: 'equal', shruti: { pc: 2, cents: 0 }, layout: 'sa-pa', mode: 'carnatic' });
  });

  it('settings saved by 1.0.x move to the real tuning once, keeping everything else', () => {
    const saved = {
      schema: 2,
      temperament: 'pure',
      shruti: { pc: 4, cents: 0 },
      layout: 'pa-sa',
      selectedString: 'G',
      tolerance: 3,
      script: 'tamil',
      view: 'gauge',
      presets: [{ id: 'p1', name: 'E · Pa–Sa–Pa–Sa', shruti: { pc: 4, cents: 0 }, layout: 'pa-sa', a4: 440 }],
    };
    const s = restoreSettings(saved);
    expect(s).toMatchObject({ temperament: 'equal', shruti: { pc: 2, cents: 0 }, layout: 'sa-pa', selectedString: 'auto' });
    expect(s).toMatchObject({ tolerance: 3, script: 'tamil', view: 'gauge' });
    expect(s.presets).toHaveLength(1);
    expect('schema' in s).toBe(false);
  });

  it('later choices are kept (no second migration)', () => {
    const saved = {
      schema: SETTINGS_SCHEMA,
      temperament: 'pure',
      shruti: { pc: 7, cents: -12.5 },
      layout: 'custom',
      customStrings: [50, 57, 62, 69],
    };
    const { schema: _schema, ...choices } = saved;
    expect(restoreSettings(saved)).toMatchObject(choices);
  });

  it('damaged values fall back to safe ones', () => {
    const s = sanitizeSettings({ ...DEFAULT_SETTINGS, layout: 'zigzag' as never, customStrings: [1, 2, 3, 4], temperament: 'odd' as never });
    expect(s.layout).toBe('sa-pa');
    expect(s.customStrings).toEqual([55, 62, 69, 76]);
    expect(s.temperament).toBe('equal');
  });
});
