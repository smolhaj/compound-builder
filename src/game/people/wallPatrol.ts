/**
 * The wall-top patrol in peace time (presentation only: no sim reads it). A finished patrol walkway (sim/walkway.ts) had nobody on it unless
 * a household member happened to be posted to the wall, so a fortress read as empty. This lays a sentry's route along the deck (the same line the deck
 * geometry follows, broken at a gatehouse garage) and walks one figure up and down it, with a pause at each end to look out, on the family's own
 * figure layer (FamilyRenderer extras: no new draw call, no shadow caster). Pure (tested): the world hands in the ground height.
 */
import { FIG_POSE, FIG_TOOL, stridePhase } from '../../engine/world/people/figureKit';
import { deckHeight, walkRuns } from '../../sim/walkway';
import { inGarage } from '../../sim/garage';
import type { GameState } from '../../sim/state';
import { walkerAt } from './DomeStaff';

type Pt3 = [number, number, number];
export interface PatrolRoute { /** Deck centre line: x, z and the deck's top. */ pts: Pt3[]; length: number }
export interface PatrolFigure { x: number; y: number; z: number; rot: number; moving: boolean; phase: number; armed: boolean }

const M = 1 / 6;
/** Longest stretch one sentry walks (world units, about 140 m): a figure at 0.34 u/s is a four-minute lap there and back. */
export const PATROL_MAX = 24;
/** How far apart the route's points are (the deck's own bays are 3 u for steel and concrete, 12 ft for a container). */
const STEP = 1.2;

/** The top of the deck above the ground at a bay, by the host wall (as `wall_walk` in perimeterGeometry: level walls at the high point of the bay). */
export function topOf(kind: string, ground: (x: number, z: number) => number, x: number, z: number): number {
  const bay = kind === 'container_wall' || kind === 'container_stack' ? 12.2 * M : 3 * M;
  let hi = -1e9;
  for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) hi = Math.max(hi, ground(x + k * bay / 4, z + j * bay / 4));
  const H = deckHeight({ kind: kind as never });
  if (kind === 'container_wall' || kind === 'container_stack') return hi + 0.015 + H + 0.02 * M;
  if (kind === 'concrete_wall') return hi + 0.02 + H + 0.12 * M + 0.02 * M;
  if (kind === 'stone_wall') return hi + 0.02 + H + 0.2 * M + 0.02 * M;
  return ground(x, z) + H + 0.02 * M;
}

/** The sentry routes (one for a short deck, two for a long one): up to PATROL_MAX units of the longest finished deck clear of any gatehouse garage. Empty without a deck. */
export function patrolRoutes(game: GameState, ground: (x: number, z: number) => number): PatrolRoute[] {
  const decks = walkRuns(game).sort((a, b) => b.host.pts.length - a.host.pts.length);
  const host = decks[0]?.host;
  if (!host || host.pts.length < 2) return [];
  // sample the wall line, keep the points clear of a garage, and cut it into stretches at each garage
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < host.pts.length; i++) {
    const [x, z] = host.pts[i];
    if (i > 0) { const [px, pz] = host.pts[i - 1], n = Math.floor(Math.hypot(x - px, z - pz) / STEP); for (let k = 1; k < n; k++) pts.push([px + (x - px) * k / n, pz + (z - pz) * k / n]); }
    pts.push([x, z]);
  }
  const chunks: Array<Array<[number, number]>> = [[]];
  for (const p of pts) { if (inGarage(game, p[0], p[1], 0.2)) { if (chunks.at(-1)!.length) chunks.push([]); } else chunks.at(-1)!.push(p); }
  const lengthOf = (c: ReadonlyArray<readonly [number, number]>) => { let L = 0; for (let i = 1; i < c.length; i++) L += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); return L; };
  const best = chunks.filter(c => c.length >= 3).sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  if (!best) return [];
  const take = (c: Array<[number, number]>, fromEnd: boolean): Pt3[] => {
    const src = fromEnd ? [...c].reverse() : c, out: Pt3[] = [];
    let L = 0;
    for (let i = 0; i < src.length; i++) {
      if (i > 0) L += Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]);
      if (L > PATROL_MAX) break;
      out.push([src[i][0], src[i][1], topOf(host.kind, ground, src[i][0], src[i][1])]);
    }
    return fromEnd ? out.reverse() : out;
  };
  const total = lengthOf(best);
  const routes = [take(best, false)];
  if (total > PATROL_MAX * 2.2) routes.push(take(best, true));
  return routes.filter(r => r.length >= 3).map(r => ({ pts: r, length: lengthOf(r.map(p => [p[0], p[1]] as [number, number])) }));
}

/** Where a sentry on `route` is at time t (seconds): up the deck, a pause, back, a pause (people/DomeStaff walkerAt). `armed`: rifle slung. */
export function patrolAt(route: PatrolRoute, t: number, offset: number, armed: boolean): PatrolFigure {
  const w = walkerAt(route.pts.map(p => [p[0], p[1]] as [number, number]), t, offset);
  const L = route.length, s = Math.max(0, Math.min(L, w.dist <= L ? w.dist : 2 * L - w.dist));
  let y = route.pts[0][2], acc = 0;
  for (let i = 1; i < route.pts.length; i++) {
    const a = route.pts[i - 1], b = route.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= acc + l || i === route.pts.length - 1) { y = a[2] + (b[2] - a[2]) * (l ? Math.max(0, Math.min(1, (s - acc) / l)) : 0); break; }
    acc += l;
  }
  return { x: w.x, y, z: w.z, rot: w.rot, moving: w.moving, phase: w.moving ? stridePhase(w.dist, 1, 0.5) : 0, armed };
}

/** The figure pose of a sentry (FigurePose fields; the caller adds scale 1 and the wear). */
export const patrolPose = (f: PatrolFigure) => ({ x: f.x, y: f.y, z: f.z, rot: f.rot, scale: 1, pose: f.armed ? FIG_POSE.RIFLE : FIG_POSE.STAND, phase: f.phase, amp: f.moving ? 0.5 : 0, tool: f.armed ? FIG_TOOL.RIFLE : FIG_TOOL.NONE });
