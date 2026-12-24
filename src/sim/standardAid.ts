/**
 * Standard only: a neighbor pulls a person back once from the edge (docs/DECISIONS.md 2026-12-04 "Standard lethality", docs/review/STANDARD_LETHALITY.md).
 *
 * Measured on the same 103 Standard bot games, a household's first year ended in a wipe 23 percent of the time, and most of those were slow deaths
 * (hunger after a raid stripped the pantry, an untreated infection, thirst, cold), not lost fights. When someone's health would reach zero from one of
 * those, once per person, a neighbor or a rider on the road comes by with water, a hot meal and what medicine they can spare, sits the night, and leaves
 * a sack of staples (about three weeks of the household's food) and a little medicine: one course of antibiotics, a box of dressings and a packet of
 * rehydration salts (2026-12-24: in the twelve expert games wiped in years two and three all but one of the people lost to a wound or an illness died with none
 * of the three in the house, most of them within two months of this visit). The person is weak, not well: the cause is still there, so the family has the time it
 * takes to fix it, once each. Cozy has its own floor (sim/starvation.ts) and Hardcore is permadeath; both read other rules and never reach this. Pure; the only state is `Needs.rescued`.
 */
import type { GameState } from './state';
import type { Needs } from './needs';
import { log } from './economy';

export const AID = {
  /** Health the person is brought back to, and the hunger they are left with (below the 15,000 where health falls hard). */
  HEALTH: 30, HUNGER: 9000,
  /** Dehydration and cold strain left after the visit. */
  DRY: 4, CHILL: 20,
  /** Most a wound or illness is left at. */
  SEV: 40,
  /** Staples left on the porch, in stock units (80,000 kcal each: about ten days for two adults and two children, twenty with the stores they still have). */
  STAPLES: 2,
  /** Medicine left with them, one of each: a course of antibiotics, a medical kit (about ten wound-days of dressings), rehydration salts. */
  MEDICINE: { antibiotics: 1, meds: 1, ors: 1 },
} as const;

/** Whether the rule applies to this run (Standard only). */
export const aidOn = (s: Pick<GameState, 'disaster'>): boolean => s.disaster.difficulty === 'standard';

/** True when the death is held off: the person is left weak but standing, and it will not happen for them again. */
export function standardPullThrough(s: GameState, p: { first: string }, n: Needs, why: string): boolean {
  if (!aidOn(s) || n.rescued != null || n.died != null) return false;
  n.rescued = Math.floor(s.clock.t);
  n.health = Math.max(n.health, AID.HEALTH);
  n.hunger = Math.min(n.hunger, AID.HUNGER);
  n.starved = 0;
  if ((n.dry ?? 0) > AID.DRY) n.dry = AID.DRY;
  if ((n.chill ?? 0) > AID.CHILL) n.chill = AID.CHILL;
  for (const h of n.hurt) h.sev = Math.min(h.sev, AID.SEV);
  s.stock.staples += AID.STAPLES;
  for (const [k, q] of Object.entries(AID.MEDICINE) as Array<[keyof typeof AID.MEDICINE, number]>) s.stock[k] = (s.stock[k] ?? 0) + q;
  log(s, `${p.first} was past helping${why ? ` (${why})` : ''}. A neighbor came by with water, a hot meal and what medicine they could spare, sat the night, and left a sack of staples, a course of antibiotics, dressings and rehydration salts.`);
  return true;
}
