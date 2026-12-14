import { useMemo } from 'react';
import { planLayout, type LayoutPlan } from '../carnatic/layouts';
import { findRaga, swaraNaming, type Raga } from '../carnatic/ragas';
import type { Naming } from '../carnatic/grid';
import type { Intonation } from '../carnatic/swaras';
import { useSettings } from './SettingsContext';

export interface CarnaticContext {
  plan: LayoutPlan;
  /** Madhya Sa on this violin (Hz), from the shruti and string layout. */
  madhyaSa: number;
  raga: Raga | null;
  naming: Naming;
  intonation: Intonation;
}

/**
 * Shruti, layout and raga as the practice and lesson screens need them —
 * independent of the tuner's mode (Western/chromatic tuning does not change
 * where Sa is).
 */
export function useCarnatic(): CarnaticContext {
  const { settings } = useSettings();
  const { layout, a4, temperament, ragaId, customStrings } = settings;
  const { pc, cents } = settings.shruti;
  return useMemo(() => {
    const plan = planLayout(layout, { pc, cents }, a4, temperament, customStrings);
    const raga = findRaga(ragaId);
    return { plan, madhyaSa: plan.madhyaSa, raga, naming: swaraNaming(raga), intonation: temperament };
  }, [layout, pc, cents, a4, temperament, ragaId, customStrings]);
}
