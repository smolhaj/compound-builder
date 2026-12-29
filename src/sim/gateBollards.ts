/**
 * Bollards are set gate by gate (docs/DECISIONS.md, "Raids 153"): one set stands across one gate. The first set bought is at the drive's gate (so a save from
 * before keeps the set it has there); a second gate with a wall gate of its own needs a second set. `s.stock.bollards` counts the sets. Pure (tested).
 */
import type { GameState } from './state';
import { MATERIALS } from './materials';
import { PERIMETER } from './perimeter';
import { MIN_VEHICLE_GATE } from './roadGate';
import { bollardGates } from './roadSide';
import { sideWord } from './secondGate';
import { FACING_WORD, facingOf } from './compass';

const sets = (s: GameState): number => Math.floor(s.stock.bollards ?? 0);
export const bollardPrice = (): number => MATERIALS.bollards.price ?? 0;

/** The gates that take a set, the drive's first, in words, and whether each has one. Walls laid out but not yet built count: the posts can go in with them. */
export function bollardSpots(s: GameState): Array<{ name: string; fitted: boolean }> {
  const built = { ...s, perimeter: s.perimeter.map(r => (r.finishedAt === null ? { ...r, finishedAt: 0, done: r.hours } : r)) }, k = bollardGates(built);
  return [{ name: k > 1 ? `the gate on the ${FACING_WORD[facingOf(s.site)]} road` : 'the road gate', fitted: sets(s) >= 1 }, ...(k > 1 ? [{ name: `the gate on the ${sideWord(s.site)} road`, fitted: sets(s) >= 2 }] : [])];
}

/** Why no (further) set can be fitted now; null: one can. */
export function fitBollardsProblem(s: GameState): string | null {
  if (bollardSpots(s).every(x => x.fitted)) return 'already fitted';
  if (s.disaster.tracks.stores < 0.5) return 'no installer and no stock: the stores are closed';
  return s.money < bollardPrice() ? 'not enough money' : null;
}
/** Buy a set and have it put in at the next gate without one. Null on success, else why not. */
export function fitBollards(s: GameState): string | null {
  const why = fitBollardsProblem(s);
  if (why) return why;
  s.money -= bollardPrice(); s.stock.bollards = sets(s) + 1;
  return null;
}

/**
 * The line shown where a wall gets its road gate: a crew comes in by the drive (sim/roadSide.ts), and a truck goes for the gate. It names the gate that lacks them, and with two gates says how both stand. Null
 * without a vehicle gate in a wall that stops people, once every gate has its set, or when the stores that sell and set them are shut.
 */
export function bollardAdvice(s: GameState): { line: string; price: number; problem: string | null } | null {
  if (s.disaster.tracks.stores < 0.5) return null;
  if (!s.perimeter.some(r => PERIMETER[r.kind].blocks.people >= 0.5 && r.gates.some(g => !g.sally && !g.breach && g.w >= MIN_VEHICLE_GATE))) return null;
  const spots = bollardSpots(s), bare = spots.filter(x => !x.fitted);
  if (!bare.length) return null;
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1), risk = 'Raiders who come by road can ram a gate with a truck; a set turns 7 such trucks in 10.';
  const line = spots.length < 2 ? 'The road gate has no bollards, and raiders who come by road can ram it with a truck. A set turns 7 such trucks in 10.'
    : bare.length > 1 ? `Neither gate has bollards, and each needs its own set. The first goes to ${bare[0].name}, the next to ${bare[1].name}. ${risk}`
    : `${cap(spots.find(x => x.fitted)!.name)} has its bollards; ${bare[0].name} still needs a set. ${risk}`;
  return { line, price: bollardPrice(), problem: fitBollardsProblem(s) };
}
