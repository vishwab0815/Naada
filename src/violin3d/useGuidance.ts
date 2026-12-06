import { useState } from 'react';
import type { TunerTarget } from '../tuner/tunings';
import { chooseTool, hasFineTuner, tuneAction, type FineTuners, type Guidance, type TuneTool } from './guidance';

/** Turns the tuner's reading into advice, remembering the last tool per string (hysteresis). */
export function useGuidance(
  target: TunerTarget | null,
  live: boolean,
  tolerance: number,
  locked: boolean,
  fineTuners: FineTuners,
): Guidance | null {
  const [memory, setMemory] = useState<{ stringId: string; tool: TuneTool } | null>(null);
  const stringId = target?.stringId;
  if (!target || !stringId) return null;

  const previous = memory?.stringId === stringId ? memory.tool : null;
  const tool = chooseTool(Math.abs(target.cents), previous, hasFineTuner(stringId, fineTuners));
  if (memory?.stringId !== stringId || memory.tool !== tool) setMemory({ stringId, tool });

  return { stringId, tool, action: tuneAction(target.cents, tolerance, locked), cents: target.cents, live };
}
