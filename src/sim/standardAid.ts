/**
 * Standard only: a neighbor pulls an adult back once from the edge (experiment switch, see docs/review/STANDARD_LETHALITY.md).
 * Pure; no state beyond `Needs.rescued` (the day it happened).
 */
import type { GameState } from './state';
import type { Needs } from './needs';
import { log } from './economy';

const on = (): number => Number(process.env.SL_RESCUE ?? 0);

/** True when the death is held off: the person is brought back to a weak but standing state. */
export function standardPullThrough(s: GameState, p: { first: string; kid: boolean; age: number }, n: Needs, why: string): boolean {
  const k = on();
  if (!k || s.disaster.difficulty !== 'standard' || (p.kid && k < 2) || n.rescued != null) return false;
  n.rescued = Math.floor(s.clock.t);
  n.health = Math.max(n.health, 30);
  n.hunger = Math.min(n.hunger, 9000);
  n.starved = 0;
  if ((n.dry ?? 0) > 4) n.dry = 4;
  if ((n.chill ?? 0) > 20) n.chill = 20;
  s.stock.staples += Number(process.env.SL_FOOD ?? 0);
  for (const h of n.hurt) h.sev = Math.min(h.sev, 40);
  log(s, `${p.first} was past helping. A neighbor came by with water, a hot meal and what medicine they could spare (${why}), and sat the night.`);
  return true;
}
