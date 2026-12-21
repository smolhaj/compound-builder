/**
 * Furnishing sets (docs/buildkit/buildkit-pass.md): small groups of furniture the family puts into a finished home:
 * dining and pantry, a bedroom, a sitting room, a workroom. Beds and the stove already come with the house and are what the
 * sim counts; a set adds the rest and does not change who sleeps where. Pure rules (tested); the geometry is
 * game/buildkit/furnishDress.ts, which packs each set against a free wall.
 *
 * What it costs and gives, all through what exists:
 *   - one bundle of lumber from stock (the one table of 2025 prices in sim/materials.ts);
 *   - a tenth of a strain point of comfort a set for the main home, four sets together 0.4, counted with the comfort
 *     pieces (sim/comfortPieces.ts) under their cap, so it is a nudge and never a tool for morale.
 */
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { KIT, CELL } from '../game/buildkit/kit';
import { ALL_SETS, FURNISH_SETS, ROOM_KITS, SET_DEF, type FurnishSet, type FurnishSetDef } from './furnishSetDefs';
import { setOrderFor } from './roomJobs';
import type { GameState, Structure } from './state';

export { ALL_SETS, FURNISH_SETS, ROOM_KITS, SET_DEF, type FurnishSet, type FurnishSetDef };

/** Per set: lumber bundles it takes, and the strain points of comfort it gives (adult and child alike). */
export const SET_COST = { lumber: 1 } as const;
export const SET_COMFORT = 0.1;
export const SET_COMFORT_MAX = 0.4;

/** Homes take sets. */
export const takesSets = (kind: string): boolean => !!KIT[kind] && KIT[kind].sleeps > 0 && isHome(kind) && !KIT[kind].level;

/** The sets a structure has (only the real ones, once each). */
export const setsOf = (st: Pick<Structure, 'furnish'>): FurnishSet[] => ALL_SETS.filter(f => st.furnish?.includes(f));

/** Floor, in square meters, a set takes by itself. */
const areaM2 = (f: FurnishSet): number => SET_DEF[f].wM * SET_DEF[f].dM;

/**
 * How many square meters of floor a home has free for sets: the footprint inside the walls less about 70 percent for the
 * furniture it already has, the stairs and the walking room. An estimate for the card; the drawing packs the sets for real
 * and leaves out one that does not fit.
 */
export function freeFloorM2(kind: string): number {
  const d = KIT[kind];
  if (!d) return 0;
  const w = d.cellsX * CELL * 6 - 0.6, l = d.cellsZ * CELL * 6 - 0.6;
  return Math.max(0, w * l * 0.3);
}

/** Why a set cannot go in now (null: it can). */
export function furnishProblem(s: GameState, st: Structure, set: FurnishSet): string | null {
  if (!takesSets(st.kind)) return 'only a home takes furnishing sets';
  if (!isFinished(st)) return 'finish the house first';
  if (st.furnish?.includes(set)) return 'already in';
  const used = setsOf(st).reduce((a, f) => a + areaM2(f), 0);
  if (used + areaM2(set) > freeFloorM2(st.kind)) return 'no room left on the floor';
  if ((s.stock.lumber ?? 0) < SET_COST.lumber) return 'needs a bundle of lumber';
  return null;
}

export function installSet(s: GameState, id: string, set: FurnishSet): string | null {
  const st = s.structures.find(x => x.id === id);
  if (!st) return 'no such building';
  const why = furnishProblem(s, st, set);
  if (why) return why;
  s.stock.lumber -= SET_COST.lumber;
  st.furnish = [...setsOf(st), set];
  return null;
}

/** Take a set out (the lumber is not given back: it was worked into furniture). */
export function removeSet(s: GameState, id: string, set: FurnishSet): void {
  const st = s.structures.find(x => x.id === id);
  if (!st) return;
  const left = setsOf(st).filter(f => f !== set);
  if (left.length) st.furnish = left; else delete st.furnish;
}

/**
 * Furnish what fits and what the lumber covers, in the order the home's job asks for (sim/roomJobs.ts: a family with children
 * gets the schoolroom corner early, a place with guns the gun room, a crowded home the bunk room). Returns how many went in.
 */
export function autoFurnish(s: GameState, id: string): number {
  const st = s.structures.find(x => x.id === id);
  if (!st) return 0;
  let n = 0;
  for (const f of setOrderFor(s, st)) if (!furnishProblem(s, st, f)) { installSet(s, id, f); n++; }
  return n;
}

/** The home that counts: the biggest finished one (where the family sleeps). */
export function mainHome(s: GameState): Structure | null {
  let best: Structure | null = null;
  for (const st of s.structures) if (isFinished(st) && takesSets(st.kind) && (!best || KIT[st.kind].sleeps > KIT[best.kind].sleeps)) best = st;
  return best;
}

/** Strain points of comfort the main home's sets give one person. */
export function furnishPoints(s: GameState): number {
  const h = mainHome(s);
  return h ? Math.min(SET_COMFORT_MAX, setsOf(h).length * SET_COMFORT) : 0;
}
