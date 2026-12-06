import { describe, expect, it } from 'vitest';
import {
  chooseTool,
  hasFineTuner,
  instruction,
  PEG_ENTER_CENTS,
  PEG_EXIT_CENTS,
  tuneAction,
} from '../guidance';

describe('tuneAction', () => {
  it('tightens a flat string and loosens a sharp one', () => {
    expect(tuneAction(-12, 2)).toBe('tighten');
    expect(tuneAction(7, 2)).toBe('loosen');
  });

  it('holds inside the tolerance or while locked', () => {
    expect(tuneAction(1.9, 2)).toBe('hold');
    expect(tuneAction(-2, 2)).toBe('hold');
    expect(tuneAction(4, 2, true)).toBe('hold');
  });
});

describe('chooseTool', () => {
  it('uses the fine tuner for small corrections and the peg for big ones', () => {
    expect(chooseTool(8, null)).toBe('fine');
    expect(chooseTool(PEG_ENTER_CENTS + 1, null)).toBe('peg');
  });

  it('has hysteresis between the two tools', () => {
    const between = (PEG_ENTER_CENTS + PEG_EXIT_CENTS) / 2;
    expect(chooseTool(between, 'peg')).toBe('peg');
    expect(chooseTool(between, 'fine')).toBe('fine');
    expect(chooseTool(PEG_EXIT_CENTS - 1, 'peg')).toBe('fine');
  });

  it('always uses the peg on a string without a fine tuner', () => {
    expect(chooseTool(3, 'fine', false)).toBe('peg');
  });
});

describe('hasFineTuner', () => {
  it('follows the fine tuner setting', () => {
    expect(['G', 'D', 'A', 'E'].map((s) => hasFineTuner(s, 'all'))).toEqual([true, true, true, true]);
    expect(['G', 'D', 'A', 'E'].map((s) => hasFineTuner(s, 'e'))).toEqual([false, false, false, true]);
    expect(['G', 'D', 'A', 'E'].map((s) => hasFineTuner(s, 'none'))).toEqual([false, false, false, false]);
  });
});

describe('instruction', () => {
  it('names the string, tool and direction', () => {
    expect(instruction({ stringId: 'D', tool: 'peg', action: 'tighten', cents: -40, live: true }, null).title).toBe(
      'Tighten the D peg',
    );
    expect(instruction({ stringId: 'E', tool: 'fine', action: 'loosen', cents: 6, live: true }, null)).toEqual({
      title: 'Loosen the E fine tuner',
      detail: 'Turn the screw anticlockwise.',
    });
    expect(instruction({ stringId: 'A', tool: 'fine', action: 'hold', cents: 0.5, live: true }, null).title).toBe(
      'A string is in tune',
    );
  });

  it('prompts for a string when nothing is heard', () => {
    expect(instruction(null, 'G').title).toBe('Bow the G string');
    expect(instruction(null, null).title).toBe('Bow an open string');
  });
});
