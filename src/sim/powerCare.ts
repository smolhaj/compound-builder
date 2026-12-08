/**
 * Generator care (depth: power, tools and repair; docs/depth/power.md). Pure; mutates the draft it is handed.
 *
 * A generator wears with the hours it runs. Every hour adds to `utilities.gen.hours` (stale gas counts 1.4 times),
 * and the care loop is learnable:
 *   - at SERVICE_AT hours it runs rough and the oil is dark (a warning, once per service);
 *   - a hand with Electrical or Mechanics 4 or better services it on their own when it falls due, if a hardware kit is on the shelf;
 *   - past FAIL_AT hours each running day risks a seizure (Standard difficulty only), cut by `faultFactor`'s hand;
 *   - a seized generator makes nothing until repaired (0.5 kit); Mechanics under 2 can botch the first try.
 * Cozy and Hardcore keep the generator exactly as it was: no wear, no warnings, no seizures.
 */
import { log } from './economy';
import { bestHand, bestLevel, practice } from './skills';
import { lifeOf } from './shelf';
import type { GameState } from './state';

export interface GenCare { hours: number; /** Botched repair tries since the last good one (each retry rolls differently). */ tries?: number; /** The service warning was given for this stretch. */ warned?: boolean; /** Services done, repairs done (tallies). */ serviced?: number; repaired?: number }

export const GEN = { SERVICE_AT: 80, FAIL_AT: 140, STALE_K: 1.4, SERVICE_KIT: 0.1, REPAIR_KIT: 0.5, MAX_P: 0.3, SERVICE_HOURS: 2, REPAIR_HOURS: 5, AUTO_LEVEL: 4, BOTCH_BELOW: 2, BOTCH_P: 0.3 } as const;

/** The best hand with engines and wiring on the place: the higher of Electrical and Mechanics (the manual's thresholds read this). */
export const handAt = (s: GameState): number => Math.max(bestLevel(s, 'electrical'), bestLevel(s, 'mechanic'));
/** Seizure odds fall 7 percent a level above 3, never below 60 percent of the base. */
export const faultK = (s: GameState): number => Math.max(0.6, 1 - 0.07 * Math.max(0, handAt(s) - 3));

export const careOf = (s: GameState): GenCare => (s.utilities.gen ??= { hours: 0 });
export const readCare = (s: GameState): GenCare => s.utilities.gen ?? { hours: 0 };
const standard = (s: GameState) => (s.disaster.difficulty ?? 'standard') === 'standard';

/** Gas past its shelf life gums the carburetor. */
export const staleGas = (s: GameState): boolean => s.stock.fuel > 0 && (s.shelf?.age.fuel ?? 0) > lifeOf(s, 'fuel');

/** The chance a running day past the limit seizes the generator. */
export function seizeChance(s: GameState): number {
  const over = readCare(s).hours - GEN.FAIL_AT;
  return over <= 0 || !standard(s) ? 0 : Math.min(GEN.MAX_P, over / 300) * faultK(s);
}

/** A readout line for the Power section, or null when the generator is fine. */
export function careNote(s: GameState): string | null {
  const c = readCare(s);
  if (!s.structures.some(x => x.kind === 'generator_shed')) return null;
  if (s.utilities.broken.some(id => s.structures.find(x => x.id === id)?.kind === 'generator_shed')) return 'The generator is seized: select it in Projects and press Repair (half a hardware kit).';
  if (c.hours >= GEN.SERVICE_AT) return `The generator is overdue for a service (${Math.round(c.hours)} run hours): oil, filter and plug, a tenth of a hardware kit.${staleGas(s) ? ' Stale gas is making it worse.' : ''}`;
  return c.hours >= 20 ? `The generator has run ${Math.round(c.hours)} hours since its last service (due at ${GEN.SERVICE_AT}).` : null;
}

/** Service the generator: new oil, filter and plug. Null = done, else the reason. */
export function serviceGenerator(s: GameState): string | null {
  if (!s.structures.some(x => x.kind === 'generator_shed')) return 'There is no generator.';
  const c = careOf(s);
  if (c.hours < 10) return 'It was just serviced.';
  if (s.stock.hardware < GEN.SERVICE_KIT) return 'Needs a little hardware (oil, a filter, a plug).';
  s.stock.hardware -= GEN.SERVICE_KIT;
  c.hours = 0; c.warned = false; c.serviced = (c.serviced ?? 0) + 1;
  const p = bestHand(s, 'mechanic');
  if (p) practice(s, p.id, 'mechanic', GEN.SERVICE_HOURS);
  log(s, 'Serviced the generator: fresh oil, a new filter and plug.');
  return null;
}

/** Repair a seized generator. Returns true when it runs again. */
export function repairGenerator(s: GameState, id: string): boolean {
  const u = s.utilities;
  if (!u.broken.includes(id) || s.stock.hardware < GEN.REPAIR_KIT) return false;
  s.stock.hardware -= GEN.REPAIR_KIT;
  const p = bestHand(s, 'mechanic');
  if (p) practice(s, p.id, 'mechanic', GEN.REPAIR_HOURS);
  const day = Math.floor(s.clock.t), c = careOf(s);
  const botch = handAt(s) < GEN.BOTCH_BELOW && ((Math.sin(day * 12.9898 + s.seed * 78.233 + (c.repaired ?? 0) + (c.tries ?? 0) * 17.31) * 43758.5453) % 1 + 1) % 1 < GEN.BOTCH_P;
  if (botch) { log(s, 'The first repair did not take (the crank pin was put in wrong). The parts are spent; try again, or let someone with Mechanics 2 do it.'); c.tries = (c.tries ?? 0) + 1; return false; }
  u.broken = u.broken.filter(x => x !== id);
  c.tries = 0; c.hours = 0; c.warned = false; c.repaired = (c.repaired ?? 0) + 1;
  log(s, 'The generator is repaired and runs again.');
  return true;
}

/**
 * The day's wear: `runHours` the generator ran yesterday. Services itself when a skilled hand is on the place, warns, and may seize.
 * `rnd` is the day's roll (0..1). Call from `balanceDay` after the sources have run.
 */
export function generatorDay(s: GameState, runHours: number, rnd: number): void {
  if (!standard(s)) return;   // Cozy and Hardcore keep the generator as it was
  const gens = s.structures.filter(x => x.kind === 'generator_shed' && !s.utilities.broken.includes(x.id));
  if (!gens.length) return;
  const c = careOf(s);
  if (runHours > 0) c.hours += runHours * (staleGas(s) ? GEN.STALE_K : 1);
  if (c.hours >= GEN.SERVICE_AT && handAt(s) >= GEN.AUTO_LEVEL && s.stock.hardware >= GEN.SERVICE_KIT) { serviceGenerator(s); return; }
  if (c.hours >= GEN.SERVICE_AT && !c.warned) {
    c.warned = true;
    log(s, `The generator is running rough and the oil is dark (${Math.round(c.hours)} hours since a service)${staleGas(s) ? '; the stale gas is gumming it up' : ''}. A service is a tenth of a hardware kit; wait much longer and it will seize.`);
  }
  if (runHours > 0 && rnd < seizeChance(s)) {
    s.utilities.broken.push(gens[0].id);
    log(s, 'The generator seized: a rod let go. It makes nothing until it is repaired (half a hardware kit and a few hours).');
  }
}
