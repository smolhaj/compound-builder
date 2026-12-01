/**
 * Early-game and raid fairness (audit 2026-11-30). Pure helpers the siege clock, the battle sim and the order card read.
 *
 *   gentleFirstWave  Wave 1 on Standard against a place with no defense at all is never a wipe: the crew opens with a demand (pay, pass, talk,
 *                    bluff or shoot) and a crew that cannot demand (a horde, savages) is cut down to a scare. Once there is any defense score
 *                    the wave is as rolled.
 *   cutHoldS         Cutting a fence is slow, loud work: bolt cutters at wire hold the crew at the line a while and the watch hears it.
 *                    This is the job of chain link: a delay and a warning (not a stopper; a ram still opens it).
 *   fallbackEdge     When the crew outnumbers the rifles, giving up the wall for the shorter, barricaded line pays: they need a bigger edge to
 *                    break it and fewer rounds land.
 *   hideShare        When a wall falls, the family that has somewhere to hide (a bunker, a tunnel, an inner ring) gets some of its people into it
 *                    before the crew arrives, so the fall costs fewer lives. Never applies to the dome's own rule (domeImmune threats do not reach it).
 *   orderOdds        The odds each order gives the family, from seeded rehearsals of the same fight (UI: the order card).
 */
import type { Difficulty } from './difficulty';
import type { PerimeterKind } from './perimeter';
import type { RaidOrderKind } from './battleTypes';

export const FAIR = {
  /** Wave 1 on Standard with a defense score at or under this is gentle. */
  GENTLE_DS: 0.02,
  /** The size cut on a gentle wave-1 crew that cannot open with a demand. */
  GENTLE_CUT: 0.5,
  /** Seconds at the line spent cutting, by fence. A hole through wire is slow; a wall is climbed or rammed instead. */
  CUT_S: { chain_link: 9 } as Partial<Record<PerimeterKind, number>>,
  /** How much a fallback raises the outnumbered threshold at the barricaded line (x), and how many fewer rounds land at full odds. */
  FALLBACK_OUT_K: 2.2,
  FALLBACK_HIT: 0.25,
  /** Share of the household that can reach a hiding place before the crew is through (by place), to HIDE_CAP. */
  HIDE: { bunker: 0.8, tunnel: 0.6, ring: 0.4 } as const,
} as const;

export type HideKind = keyof typeof FAIR.HIDE;

/** Is this wave 1 on Standard with nothing defended (so it should open with a demand, not a wipe)? */
export function gentleFirstWave(n: number, difficulty: Difficulty | undefined, ds: number): boolean {
  return n === 1 && (difficulty ?? 'standard') === 'standard' && ds <= FAIR.GENTLE_DS;
}

/**
 * Cozy only: a place with no defense at all (no rifles, no wall) is a scare on every wave, not a wipe: the crew opens with a demand and a savage one
 * softens to hard, the same as Standard's wave 1. Standard and Hardcore keep the cliff (it is the lesson); Cozy's lesson is a bill, not a funeral.
 */
export function gentleCozy(difficulty: Difficulty | undefined, ds: number): boolean {
  return difficulty === 'cozy' && ds <= FAIR.GENTLE_DS;
}

/** Seconds a crew spends cutting the fence at the line (0 for walls it climbs or rams). */
export const cutHoldS = (kind: string): number => FAIR.CUT_S[kind as PerimeterKind] ?? 0;

/** Fallback's edge when outnumbered: ratio = crew rifles / defender rifles. Returns the threshold multiplier and the hit multiplier (1 = none). */
export function fallbackEdge(ratio: number): { outK: number; hit: number } {
  const k = Math.max(0, Math.min(1, (ratio - 1) / 2));
  return { outK: 1 + (FAIR.FALLBACK_OUT_K - 1) * k, hit: 1 - FAIR.FALLBACK_HIT * k };
}

/** The share of the family that gets to cover when a wall falls, given the best hiding place there is (null: none). */
export function hideShare(best: HideKind | null, warned: boolean): number {
  if (!best) return 0;
  return Math.min(0.9, FAIR.HIDE[best] * (warned ? 1 : 0.6));
}

export interface OrderOdds { order: RaidOrderKind; win: number; lost: number; n: number }
/** Odds of holding (not breached or overrun) per order from a rehearsal function (`run(order, i)` returns true when the family held). */
export function orderOdds(run: (order: RaidOrderKind, i: number) => boolean, n = 8, orders: readonly RaidOrderKind[] = ['hold', 'fallback', 'counter']): OrderOdds[] {
  return orders.map(order => { let w = 0; for (let i = 0; i < n; i++) if (run(order, i)) w++; return { order, win: w / n, lost: 1 - w / n, n }; });
}
export const oddsWord = (p: number): string => (p >= 0.8 ? 'good' : p >= 0.55 ? 'fair' : p >= 0.3 ? 'poor' : 'grim');
