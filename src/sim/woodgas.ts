/**
 * The wood-gas unit (GDS section 2.5 power list "wood gasifier" and section 5.3 "a mechanic can run the gasifier").
 *
 * A gasifier turns seasoned firewood into a gas the generator runs on, so after the trucks stop the generator is not
 * tied to the fuel track. It is fitted to a finished generator shed (money, hardware and pipe, no new building) and it
 * runs only while someone on the place has the Mechanics to tend it (tar, clinker, a lean mix). It draws the same
 * woodpile as the stove (sim/heating.ts): burning it for power is a cold-night trade-off the player sees.
 *
 * Pure. The numbers are proposals (DECISIONS 2026-12-05): a face cord (a third of a cord, about 500 lb) gives 120 kWh
 * through a small engine after the unit's losses; it costs $1,400 and wants Mechanics 4.
 */
import { bestHand } from './hands';
import { log } from './economy';
import { isFinished } from './construction';
import { hasAll, shortfall, waitingFor, type Stock } from './materials';
import type { GameState } from './state';

export const WOODGAS_KWH_PER_CORD = 120;
export const WOODGAS_LEVEL = 4;
export const WOODGAS_USD = 1400;
export const WOODGAS_MATERIALS: Partial<Stock> = { hardware: 6, pipe: 4 };

export const hasWoodgas = (s: GameState): boolean => !!s.utilities.woodgas;
/** A hand on the place who can tend it. */
export const woodgasTended = (s: GameState): boolean => bestHand(s, 'mechanic') >= WOODGAS_LEVEL;
/** Running now: fitted and tended. */
export const woodgasOn = (s: GameState): boolean => hasWoodgas(s) && woodgasTended(s);

/** Why a unit can't be fitted (null = it can). */
export function woodgasProblem(s: GameState): string | null {
  if (hasWoodgas(s)) return 'There is a wood-gas unit already';
  if (!s.structures.some(x => x.kind === 'generator_shed' && isFinished(x))) return 'Needs a finished generator shed to feed';
  if (!woodgasTended(s)) return `Nobody here has Mechanics ${WOODGAS_LEVEL} to fit and tend it`;
  if (s.money < WOODGAS_USD) return `Costs $${WOODGAS_USD.toLocaleString('en-US')}`;
  if (!hasAll(s.stock, WOODGAS_MATERIALS)) return waitingFor(shortfall(s.stock, WOODGAS_MATERIALS));
  return null;
}

/** Fit it. Returns the reason it can't be done, or null. */
export function fitWoodgas(s: GameState): string | null {
  const why = woodgasProblem(s);
  if (why) return why;
  s.money -= WOODGAS_USD;
  for (const [k, n] of Object.entries(WOODGAS_MATERIALS) as Array<[keyof Stock, number]>) s.stock[k] -= n;
  s.utilities.woodgas = true;
  log(s, 'The wood-gas unit is bolted to the generator: it will run on firewood while a mechanic is there to tend it.');
  return null;
}

/**
 * Draw up to `need` kWh from the woodpile. Returns the kWh made. A cord is burned whole and its rest carried in
 * `u.woodKwh`, so nothing is lost between sub-steps.
 */
export function burnWood(s: GameState, need: number): number {
  const u = s.utilities;
  let made = 0;
  while (made < need - 1e-9) {
    if ((u.woodKwh ?? 0) <= 1e-9) {
      if (s.stock.firewood < 1) break;
      s.stock.firewood -= 1; u.woodKwh = WOODGAS_KWH_PER_CORD;
    }
    const t = Math.min(need - made, u.woodKwh!);
    u.woodKwh! -= t; made += t;
  }
  return made;
}
