/**
 * A crew-size ceiling against the household, first two years, Standard only (docs/DECISIONS.md 2026-12-07 "Crew ceiling").
 *
 * The lethal raids on small families are crews of ten or more against households of four or fewer (about 1.5 dead a raid; crews of nine or fewer kill 0.2 to 0.6).
 * The earlier cap (sim/smallFamily.ts `earlyWaveCap`, 548 days, draft #581) only read the wave branch and read as noise. This one clamps every hostile crew at the one
 * place they all pass (`encounters.gateDay`, last step before the card is shown): at most `TIMES` heads for each person who can fight, never under `FLOOR`, for `DAYS`
 * after the hit. Menace is kept, not removed: what a wave loses to the ceiling is owed (`WaveState.owed`) and the first wave after the window brings up to half of
 * its own size again on top, so a household that is still small at month 24 meets the crew it was spared. Pure; Cozy and Hardcore never read it.
 */
import type { GameState } from './state';
import type { Difficulty } from './difficulty';

export const CEIL = {
  ON: true,
  /** Days after the hit the ceiling holds (24 months). */
  DAYS: 730,
  /** Heads of a crew for each person who can fight. */
  TIMES: 2.5,
  /** A crew is never held under this many heads. */
  FLOOR: 3,
  /** The wave after the window brings at most this share of its own size on top of it, from what the ceiling held back. */
  PAYBACK: 0.5,
} as const;

/** People who can fight: alive, not gone, an adult or a teen of 15 or more (away or not). */
export function fightersOf(s: Pick<GameState, 'people' | 'personState'>): number {
  return s.people.reduce((a, p, i) => a + (s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone' && (!p.kid || p.age >= 15) ? 1 : 0), 0);
}

/** Whether the ceiling applies now: Standard, a disaster under way, inside the window. */
export const ceilingOn = (s: Pick<GameState, 'disaster' | 'clock'>): boolean =>
  CEIL.ON && (s.disaster.difficulty ?? 'standard') === ('standard' satisfies Difficulty) && !!s.disaster.kind && s.clock.t - s.disaster.hitAt <= CEIL.DAYS;

/** The most heads a hostile crew may bring now (Infinity when the ceiling is off). */
export function crewCeiling(s: GameState): number {
  return ceilingOn(s) ? Math.max(CEIL.FLOOR, Math.ceil(CEIL.TIMES * fightersOf(s))) : Infinity;
}

/**
 * The size a wave arrives at: `rolled` held to the ceiling, or (past the window) with what earlier waves were held back owed on top.
 * Returns the heads and the new owed total (what the caller stores). Pure.
 */
export function waveHeads(s: GameState, rolled: number, owed: number): { size: number; owed: number } {
  if (!CEIL.ON || (s.disaster.difficulty ?? 'standard') !== 'standard') return { size: rolled, owed };
  const cap = crewCeiling(s);
  if (cap !== Infinity) return { size: Math.min(rolled, cap), owed: owed + Math.max(0, rolled - cap) };
  if (owed <= 0) return { size: rolled, owed: 0 };
  return { size: rolled + Math.min(owed, Math.ceil(rolled * CEIL.PAYBACK)), owed: 0 };
}
