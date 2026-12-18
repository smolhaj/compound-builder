/**
 * Drought well work (docs/depth/disasters.md). On Standard the drought's well decisions change the water the well gives, not just the log:
 * a rig that goes deeper (done early, in the warning months, it is cheaper and not yet booked) holds a well near full yield; lowering the
 * pump and cleaning the screen by hand buys about a month; a rig shared with neighbors holds most of it. Cozy and Hardcore are unchanged.
 * Pure; reads the saved decision records (felt card `drought:well`, warning card `d_well`), no new state.
 */
import type { GameState } from './state';
import { feltOf } from './felt/state';
import { fireDepthOn } from './fireResponse';

export type WellWork = 'none' | 'rig' | 'share' | 'dig';

export function wellWorkOf(s: Pick<GameState, 'disaster'>): WellWork {
  const phys = (s.disaster.fx?.physical as { cards?: Record<string, { done?: string }> } | undefined)?.cards?.d_well?.done;
  if (phys === 'rig') return 'rig';
  const late = feltOf(s)?.cards.done['drought:well'];
  return late === 'rig' || late === 'share' || late === 'dig' ? late : 'none';
}

/** The yield floor the work holds (0: none) and the days the decline is put off. */
export function droughtWellFix(s: Pick<GameState, 'disaster'>): { floor: number; delay: number } {
  if (!fireDepthOn(s)) return { floor: 0, delay: 0 };
  switch (wellWorkOf(s)) {
    case 'rig': return { floor: 0.9, delay: 0 };
    case 'share': return { floor: 0.7, delay: 0 };
    case 'dig': return { floor: 0, delay: 30 };
    default: return { floor: 0, delay: 0 };
  }
}

/** Dollars: the deeper bore before the rush, and what the same rig costs once the whole county is calling (the felt card's price). */
export const WELL_RIG_EARLY_USD = (people: number): number => Math.round((2800 + people * 100) / 25) * 25;
