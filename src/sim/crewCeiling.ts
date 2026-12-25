/**
 * A crew-size ceiling against the household, first two years, Standard and Cozy (docs/DECISIONS.md 2026-12-07 "Crew ceiling"; Cozy since 2026-12-24).
 *
 * The lethal raids on small families are crews of ten or more against households of four or fewer (about 1.5 dead a raid; crews of nine or fewer kill 0.2 to 0.6).
 * The earlier cap (sim/smallFamily.ts `earlyWaveCap`, 548 days, draft #581) only read the wave branch and read as noise. This one clamps every hostile crew at the one
 * place they all pass (`encounters.gateDay`, last step before the card is shown): at most `TIMES` heads for each person who can fight, never under `FLOOR`, for `DAYS`
 * after the hit. Menace is kept, not removed: what a wave loses to the ceiling is owed (`WaveState.owed`) and the first wave after the window brings up to half of
 * its own size again on top, so a household that is still small at month 24 meets the crew it was spared. Pure.
 *
 * Hardcore has an opening of its own (`HARD_OPEN`, 2026-12-24): a looser ceiling for the first six months only, with nothing owed, and no savage crew in the
 * first year. The heads alone changed nothing for a family that hides (measured: docs/DECISIONS.md "Balance fixes 137, part 3"); what ended those games was one
 * crew, savage or back a second time, coming into the timber after them.
 */
import type { GameState } from './state';
import { raidLimits } from './difficulty';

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

/** Hardcore's opening: the first waves are ones a small family can live through; the climb after it is untouched. */
export const HARD_OPEN = {
  /** Days after the hit a crew is held to `TIMES` heads for each person who can fight (never under CEIL.FLOOR), and a crew that comes back does not track a hiding family into the timber. */
  DAYS: 180, TIMES: 3.5,
  /** Days after the hit in which the crews are hard at worst: the ones that kill for its own sake come later (`encounters.raiderTemper`). */
  SAVAGE_FROM: 365,
} as const;
const hardWithin = (s: Pick<GameState, 'disaster' | 'clock'>, days: number): boolean => s.disaster.difficulty === 'hardcore' && !!s.disaster.kind && s.clock.t - s.disaster.hitAt <= days;
/** Whether a crew that would be savage is only hard now (Hardcore's first year). */
export const savageHeld = (s: Pick<GameState, 'disaster' | 'clock'>): boolean => hardWithin(s, HARD_OPEN.SAVAGE_FROM);

/** Whether a hard crew that comes back still leaves the timber alone (Hardcore's first six months). */
export const trackHeld = (s: Pick<GameState, 'disaster' | 'clock'>): boolean => hardWithin(s, HARD_OPEN.DAYS);

/** People who can fight: alive, not gone, an adult or a teen of 15 or more (away or not). */
export function fightersOf(s: Pick<GameState, 'people' | 'personState'>): number {
  return s.people.reduce((a, p, i) => a + (s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone' && (!p.kid || p.age >= 15) ? 1 : 0), 0);
}

/** Whether the two-year ceiling (the one that is owed back) applies now: Standard or Cozy, a disaster under way, inside the window. */
export const ceilingOn = (s: Pick<GameState, 'disaster' | 'clock'>): boolean =>
  CEIL.ON && raidLimits(s.disaster) && !!s.disaster.kind && s.clock.t - s.disaster.hitAt <= CEIL.DAYS;

/** The most heads a hostile crew may bring now (Infinity when the ceiling is off). */
export function crewCeiling(s: GameState): number {
  if (CEIL.ON && hardWithin(s, HARD_OPEN.DAYS)) return Math.max(CEIL.FLOOR, Math.ceil(HARD_OPEN.TIMES * fightersOf(s)));
  return ceilingOn(s) ? Math.max(CEIL.FLOOR, Math.ceil(CEIL.TIMES * fightersOf(s))) : Infinity;
}

/**
 * The size a wave arrives at: `rolled` held to the ceiling, or (past the window) with what earlier waves were held back owed on top.
 * Returns the heads and the new owed total (what the caller stores). Pure.
 */
export function waveHeads(s: GameState, rolled: number, owed: number): { size: number; owed: number } {
  if (!CEIL.ON || !raidLimits(s.disaster)) return { size: rolled, owed };
  const cap = crewCeiling(s);
  if (cap !== Infinity) return { size: Math.min(rolled, cap), owed: owed + Math.max(0, rolled - cap) };
  if (owed <= 0) return { size: rolled, owed: 0 };
  return { size: rolled + Math.min(owed, Math.ceil(rolled * CEIL.PAYBACK)), owed: 0 };
}
