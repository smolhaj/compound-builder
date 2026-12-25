/**
 * Where the road side is (docs/DECISIONS.md, "Raids come in by the road"). The frame's road is always on +x (sim/layout.ts), and the
 * way in is the drive the road planner laid (sim/roadPlan.ts): from the county road, through the gate on the line, up to the yard. Several
 * systems used to keep their own idea of it (a raid came up from +z, at right angles to the real gate). They all read this now:
 *
 *  - `approachesOf`  the ways a vehicle can come at the place, with weights. One today (the drive); a second gate adds a second entry.
 *  - `approachFor`   the one this fight uses (drawn by weight; no draw is spent while there is only one).
 *  - `roadBearing`   which way the road side lies from a point: the bearing of the gate on the line.
 *  - `wayIn`         a crew's walk by an approach toward a house: where it meets the family's wall (so the gate on the drive is the gate
 *                    that gets hit), where it starts, and where it leaves the drive for the last stretch.
 *
 * Angles are the frame's (0 = +x, pi/2 = +z); sim/compass.ts turns them into words. Pure, and as cheap as the cached plan.
 */
import type { GameState } from './state';
import type { PerimeterRun, Pt } from './perimeter';
import { countyRoad, pastRoadEnd, roadAt } from '../game/region/countyRoad';
import { roadPlanOf } from './roadState';
import { pinSeed } from './lotSeed';
import { crossings } from './roadGate';
import { routeAt, routeLength } from './laneWalk';
import { solidRun } from './breachMeans';

export interface Approach {
  id: string;
  /** How likely a crew is to take it, against the others. */
  weight: number;
  /** Outside in: along the county road from the open end, in at the mouth, through the gate and up the drive to the yard. */
  path: Pt[];
  /** The gate on the property line. */
  gate: Pt;
  /** Distances back along the path from its inner end (`laneWalk.routeAt` reads them): the gate on the line, and the mouth of the drive on the county road. */
  gateRd: number;
  mouthRd: number;
}

export const WAY = {
  /** How far up the county road the path reaches beyond the mouth of the drive (units; 80 is 1,600 ft). */
  ROAD: 80, STEP: 2,
  /** Where a crew leaves the drive to spread out for the last stretch: this far outside the wall (never past the mouth), or from the house where no wall is in the way. */
  FAN: 6, FAN_MIN: 2, HOUSE: 8,
  /** The farthest a wall on the drive still counts as the line the crew meets (a property line on forty acres lies up to about 52 u from the house). */
  WALL_MAX: 60,
  /** A house further from the drive than this (units) is reached across country. */
  FAR: 24,
  /** How far to the side of the drive a crew comes at the wall: the cap in units, and in radians close in. */
  SIDE: 2.5, SPREAD: 0.2,
} as const;

/** The ways a vehicle can come at this place, the likeliest first. */
export function approachesOf(s: Pick<GameState, 'site' | 'seed'>): Approach[] {
  const plan = roadPlanOf(s), seed = pinSeed(s.site, s.seed), county = countyRoad(s.site.region, seed, s.site.layout);
  const drive: Pt[] = plan.pts.map(p => [p.x, p.z]);
  const mouth = drive[0], h = s.site.home;
  // crews come from the open end of a road that is a dead end; else from the side the gate is on, so they do not file past the front of the house
  const dir = county.end?.kind === 'dead' ? -county.end.dir : mouth[1] >= (h.z0 + h.z1) / 2 ? 1 : -1;
  const out: Pt[] = [];
  for (let d = WAY.ROAD; d >= WAY.STEP; d -= WAY.STEP) { const z = mouth[1] + dir * d; if (!pastRoadEnd(county, z) || county.end?.kind === 'tee') out.push(roadAt(county, z)); }
  const path = [...out, ...drive], mouthRd = routeLength(drive);
  // the gate's distance back from the inner end
  let gateRd = mouthRd, acc = 0, bd = Infinity;
  for (let i = drive.length - 1; i > 0; i--) { const q = drive[i], d = Math.hypot(q[0] - plan.gate.x, q[1] - plan.gate.z); if (d < bd) { bd = d; gateRd = acc; } acc += Math.hypot(q[0] - drive[i - 1][0], q[1] - drive[i - 1][1]); }
  return [{ id: 'drive', weight: 1, path, gate: [plan.gate.x, plan.gate.z], gateRd, mouthRd }];
}

/** The approach a crew takes, drawn by weight with `u` (0-1). */
export function pickApproach(list: readonly Approach[], u: number): Approach {
  let t = u * list.reduce((a, x) => a + x.weight, 0);
  for (const x of list) { if (t < x.weight) return x; t -= x.weight; }
  return list[list.length - 1];
}

/** The bearing of an approach's gate from a point (radians, 0 = +x, pi/2 = +z). */
export const bearingTo = (from: Pt, a: Pick<Approach, 'gate'>): number => Math.atan2(a.gate[1] - from[1], a.gate[0] - from[0]);
/** Which way the road side lies from a point: the main approach's gate. */
export const roadBearing = (s: Pick<GameState, 'site' | 'seed'>, from: Pt): number => bearingTo(from, approachesOf(s)[0]);

export interface WayIn {
  approach: Approach;
  path: Pt[];
  /** From the house toward where the crew comes at it. */
  ang: number;
  /** Where the approach crosses the outermost solid wall on it, its distance from the house and back along the path; null: no wall on it. */
  cross: { x: number; z: number; dist: number; rd: number; runId: string } | null;
  /** Back along the path: where the crew leaves the drive and spreads out. */
  leaveRd: number;
  /** The house stands so far from the drive that the crew has long left it when the fight begins: only the bearing counts. */
  far: boolean;
}

/** A crew's way in by an approach toward a house at `c`. */
export function wayIn(a: Approach, c: { x: number; z: number }, runs: readonly PerimeterRun[]): WayIn {
  const total = routeLength(a.path);
  let cross: WayIn['cross'] = null;
  for (const run of runs) {
    if (!solidRun(run)) continue;
    for (const q of crossings(run.pts, a.path)) {
      const rd = total - q.driveArc, dist = Math.hypot(q.x - c.x, q.z - c.z);
      if (dist <= WAY.WALL_MAX && dist > 1 && (!cross || rd > cross.rd)) cross = { x: q.x, z: q.z, dist, rd, runId: run.id };
    }
  }
  if (cross) return { approach: a, path: a.path, cross, leaveRd: Math.min(cross.rd + WAY.FAN, Math.max(cross.rd + WAY.FAN_MIN, a.mouthRd)), far: false, ang: Math.atan2(cross.z - c.z, cross.x - c.x) };
  // no wall on the drive: they stay on it until it brings them near the house (or as near as it goes)
  let leaveRd = 0, bd = Infinity, bp = routeAt(a.path, 0);
  for (let rd = total; rd >= 0; rd -= 0.5) {
    const p = routeAt(a.path, rd), d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < bd - 1e-6) { bd = d; leaveRd = rd; bp = p; }
    if (d <= WAY.HOUSE) break;
  }
  return { approach: a, path: a.path, cross: null, leaveRd, far: bd > WAY.FAR, ang: bd > 0.5 ? Math.atan2(bp.z - c.z, bp.x - c.x) : bearingTo([c.x, c.z], a) };
}

/**
 * How far back along the path a crew starts: `start` units from the house as the crow flies, but with a wall on the way no further than `run`
 * back from it (a wall on the county road would otherwise put them a quarter mile up the road), and then on the road itself.
 */
export function startRd(w: WayIn, c: { x: number; z: number }, start: number, run: number): number {
  const total = routeLength(w.path);
  let far = w.leaveRd;
  for (; far < total + start; far += 0.5) { const p = routeAt(w.path, far); if (Math.hypot(p.x - c.x, p.z - c.z) >= start) break; }
  return w.cross ? Math.max(w.leaveRd, Math.min(far, Math.max(w.cross.rd + run, w.approach.mouthRd + 2))) : far;
}

/** The spot `rd` back along the way and `lat` to the side of it. */
export function onWay(w: Pick<WayIn, 'path'>, rd: number, lat = 0): { x: number; z: number } {
  const q = routeAt(w.path, rd);
  return { x: q.x - q.dz * lat, z: q.z + q.dx * lat };
}

/** A small angle to the side of the drive, from `u` (0-1): a crew does not walk in on the center line, and comes at the wall by the gate, not at the far end of it. */
export const sideAngle = (w: WayIn, u: number): number => (u - 0.5) * 2 * Math.min(WAY.SPREAD, WAY.SIDE / Math.max(1, w.cross?.dist ?? 0));

/** Where a crew that came by road left its pickup: on the road behind where it starts, pulled over a little, nose the way it was going. Null: it did not start on the road. */
export function parkBehind(s: Pick<GameState, 'site' | 'seed'>, crew: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number; rot: number } | null {
  if (!crew.length) return null;
  const x = crew.reduce((a, u) => a + u.x, 0) / crew.length, z = crew.reduce((a, u) => a + u.z, 0) / crew.length;
  for (const a of approachesOf(s)) {
    const total = routeLength(a.path);
    let rd = -1, bd = 2.5;
    for (let d = 0; d <= total; d += 0.5) { const p = routeAt(a.path, d), q = Math.hypot(p.x - x, p.z - z); if (q < bd) { bd = q; rd = d; } }
    if (rd < 0) continue;
    const at = Math.min(total, Math.max(a.gateRd + 1.5, rd + 4)), p = routeAt(a.path, at), o = onWay(a, at, 0.25);
    return { ...o, rot: Math.atan2(p.dx, p.dz) };
  }
  return null;
}
