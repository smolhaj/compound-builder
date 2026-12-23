/**
 * Buildable comfort (GDS §2.4: "a fire pit, a kids' play area, porches ... raise morale"): three small kit pieces the player
 * places, each lifting the household a little when it stands within a short walk of the home. Pure (tested).
 *
 *   fire_pit    evenings around the fire: the same for everyone; a lit fire after dark is a give-away (`firePitGlow`, read by blackout.ts)
 *   play_area   swings, a slide and a sandbox: the children most, the grown-ups a little for watching them
 *   porch       a roofed deck on the house (it must stand against a finished home): the same for everyone
 *
 * No stacking: the second piece of a kind adds a quarter of the first, a third adds nothing, and the pieces together stop at
 * `PIECES_MAX` strain points (sim/mind.ts "a place worth living in", with the derived comfort of sim/comfort.ts under one total cap).
 */
import { KIT, footprint, type KitPieceDef } from '../game/buildkit/kit';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { furnishPoints } from './furnishSets';
import type { GameState, Structure } from './state';

export const COMFORT_PIECES = ['fire_pit', 'play_area', 'porch'] as const;
export type ComfortPiece = (typeof COMFORT_PIECES)[number];
export const isComfortPiece = (k: string): k is ComfortPiece => (COMFORT_PIECES as readonly string[]).includes(k);

/** Every number here is tunable. */
export const COMFORT_PIECE = {
  /** Strain points of relief for the first piece of a kind, for a grown-up and for a child. */
  fire_pit: { adult: 1.0, kid: 1.0 },
  play_area: { adult: 0.4, kid: 1.4 },
  porch: { adult: 0.8, kid: 0.8 },
} as const satisfies Record<ComfortPiece, { adult: number; kid: number }>;
/** Share of a kind's points the 1st, 2nd and later pieces of that kind add. */
export const DIMINISH: readonly number[] = [1, 0.25, 0];
/** How far from the nearest home a piece still counts (world units; 1 unit is about 20 ft, so about 160 ft). */
export const WALK = 8;
/** A porch counts only when its footprint is this close to a home's (it is a porch FOR a house). */
export const ATTACH = 0.5;
/** The most all the pieces together give. */
export const PIECES_MAX = 2.5;
/** What a lit fire pit adds to the road exposure after dark once the grid is down (sim/blackout.ts `lightLines`): the 1st and the 2nd, then the cap. */
export const FIRE_GLOW = { first: 0.8, next: 0.2, max: 1.0 } as const;

const rectGap = (a: { x0: number; z0: number; x1: number; z1: number }, b: { x0: number; z0: number; x1: number; z1: number }): number =>
  Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));
const box = (st: Structure, def: KitPieceDef) => footprint(def, st.x, st.z, st.rot, false);

/** The finished homes (where the household lives). */
const homesOf = (s: GameState): Structure[] => s.structures.filter(st => isFinished(st) && isHome(st.kind));

/** Does this finished piece count: close enough to a home, and a porch against one? */
function counts(st: Structure, homes: readonly Structure[]): boolean {
  const def = KIT[st.kind];
  if (!def) return false;
  if (st.kind === 'porch') return homes.some(h => KIT[h.kind] && rectGap(box(st, def), box(h, KIT[h.kind])) <= ATTACH);
  return homes.some(h => Math.hypot(h.x - st.x, h.z - st.z) <= WALK);
}

/** The finished comfort pieces that count, by kind (a count per kind). */
export function piecesCounted(s: GameState): Record<ComfortPiece, number> {
  const out: Record<ComfortPiece, number> = { fire_pit: 0, play_area: 0, porch: 0 };
  const homes = homesOf(s);
  if (!homes.length) return out;
  for (const st of s.structures) if (isComfortPiece(st.kind) && isFinished(st) && counts(st, homes)) out[st.kind]++;
  return out;
}

/** Points from `n` pieces of one kind at `each` points for the first. */
export const kindPoints = (n: number, each: number): number => { let t = 0; for (let i = 0; i < n; i++) t += each * (DIMINISH[Math.min(i, DIMINISH.length - 1)]); return t; };

/** Strain points of relief the built pieces give one person. */
export function piecePoints(s: GameState, kid: boolean): number {
  const n = piecesCounted(s);
  let t = 0;
  for (const k of COMFORT_PIECES) t += kindPoints(n[k], COMFORT_PIECE[k][kid ? 'kid' : 'adult']);
  t += furnishPoints(s);   // the main home's furnishing sets (sim/furnishSets.ts): a nudge, under the same cap
  return Math.min(PIECES_MAX, t);
}

/** Exposure points a lit fire pit adds after dark (0 with none built). */
export function firePitGlow(s: GameState): number {
  const n = s.structures.filter(st => st.kind === 'fire_pit' && isFinished(st)).length;
  return Math.min(FIRE_GLOW.max, n > 0 ? FIRE_GLOW.first + (n - 1) * FIRE_GLOW.next : 0);
}

/** Why a piece placed here would not help yet (null: it does), for the stake-out note. */
export function comfortProblem(s: GameState, kind: string, x: number, z: number, rot: number): string | null {
  if (!isComfortPiece(kind)) return null;
  const homes = homesOf(s);
  if (!homes.length) return 'no finished home yet: it lifts the household only once a house stands';
  const def = KIT[kind];
  if (kind === 'porch') return homes.some(h => KIT[h.kind] && rectGap(footprint(def, x, z, rot, false), box(h, KIT[h.kind])) <= ATTACH) ? null : 'a porch has to stand against a finished house to count';
  return homes.some(h => Math.hypot(h.x - x, h.z - z) <= WALK) ? null : 'too far from the house to count: within about 160 ft';
}
