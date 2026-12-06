/**
 * What the 3D violin tells the player to do: which string, which tool
 * (peg or fine tuner) and which way to turn it.
 */

export type TuneTool = 'peg' | 'fine';
export type TuneAction = 'tighten' | 'loosen' | 'hold';
export type FineTuners = 'all' | 'e' | 'none';

export interface Guidance {
  stringId: string;
  tool: TuneTool;
  action: TuneAction;
  /** Signed deviation from the string's target, in cents. */
  cents: number;
  /** Sound is present right now (false while the last reading is held). */
  live: boolean;
}

/**
 * Fine tuners only travel a little way, so bigger corrections belong to the
 * peg. Separate enter/exit thresholds stop the advice flickering between
 * the two near the boundary.
 */
export const PEG_ENTER_CENTS = 30;
export const PEG_EXIT_CENTS = 20;

export function hasFineTuner(stringId: string, fineTuners: FineTuners): boolean {
  return fineTuners === 'all' || (fineTuners === 'e' && stringId === 'E');
}

export function chooseTool(absCents: number, previous: TuneTool | null, fineTuner = true): TuneTool {
  if (!fineTuner) return 'peg';
  const limit = previous === 'peg' ? PEG_EXIT_CENTS : PEG_ENTER_CENTS;
  return absCents > limit ? 'peg' : 'fine';
}

/** Flat strings need tightening (higher tension raises the pitch). */
export function tuneAction(cents: number, tolerance: number, locked = false): TuneAction {
  if (locked || Math.abs(cents) <= tolerance) return 'hold';
  return cents < 0 ? 'tighten' : 'loosen';
}

export function instruction(g: Guidance | null, pinned: string | null): { title: string; detail: string } {
  if (!g) {
    return {
      title: pinned ? `Bow the ${pinned} string` : 'Bow an open string',
      detail: pinned ? 'Naada will show you which way to turn.' : 'Naada finds the string and shows you which way to turn.',
    };
  }
  if (g.action === 'hold') return { title: `${g.stringId} string is in tune`, detail: 'Leave it there.' };
  const verb = g.action === 'tighten' ? 'Tighten' : 'Loosen';
  if (g.tool === 'peg') {
    return {
      title: `${verb} the ${g.stringId} peg`,
      detail: g.action === 'tighten' ? 'Turn it toward the scroll, pressing in gently.' : 'Turn it toward you, a little at a time.',
    };
  }
  return {
    title: `${verb} the ${g.stringId} fine tuner`,
    detail: g.action === 'tighten' ? 'Turn the screw clockwise.' : 'Turn the screw anticlockwise.',
  };
}
