/**
 * Where the road side is (docs/DECISIONS.md, "Raids come in by the road"). The frame's road is always on +x (sim/layout.ts), and the
 * way in is the drive the road planner laid (sim/roadPlan.ts): from the county road, through the gate on the line, up to the yard. Several
 * systems used to keep their own idea of it (a raid came up from +z, at right angles to the real gate). They all read this now:
 *
 *  - `approachesOf`  the ways a vehicle can come at the place, with weights: the drive, and on a corner lot with a standing second gate the side road
 *                    (sim/sideApproach.ts: the weaker, less watched gate draws more crews).
 *  - `raidRoad`      the one a raid takes, drawn once from the raid itself, so the crew seen on the road, the talk at the gate, the odds and the fight agree.
 *  - `roadBearing`   which way the road side lies from a point: the bearing of the gate on the line.
 *  - `wayIn`         a crew's walk by an approach toward a house: where it meets the family's wall (so the gate on the drive is the gate
 *                    that gets hit), where it starts, and where it leaves the drive for the last stretch.
 *
 * Angles are the frame's (0 = +x, pi/2 = +z); sim/compass.ts turns them into words. Pure, and as cheap as the cached plan.
 */
import type { GameState } from './state';
import { PERIMETER, type PerimeterRun, type Pt } from './perimeter';
import { countyRoad, pastRoadEnd, roadAt } from '../game/region/countyRoad';
import { roadPlanOf } from './roadState';
import { pinSeed } from './lotSeed';
import { crossings } from './roadGate';
import { routeAt, routeLength } from './laneWalk';
import { mulberry32 } from './rng';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { approachWeights, frontRead, readGate, sideApproach } from './sideApproach';
import { sidePlanOf, sideRoute } from './sideRoad';
import { solidRun } from './breachMeans';

export interface Approach {
  id: 'drive' | 'side';
  /** How likely a crew is to take it, against the others. */
  weight: number;
  /** Outside in: along the county road from the open end, in at the mouth, through the gate and up the drive to the yard. */
  path: Pt[];
  /** The gate on the property line. */
  gate: Pt;
  /** Distances back along the path from its inner end (`laneWalk.routeAt` reads them): the gate on the line, and the mouth of the drive on the county road. */
  gateRd: number;
  mouthRd: number;
  /** Two gates only: how well the family watches this one (0 nobody, 1 a tower right over it: sim/sideApproach.ts). Absent on a place with one gate. */
  watched?: number;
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
  /** Over open ground nothing holds them to a line: they come at the near side anywhere within this (radians; the spread every crew had before the road decided). */
  OPEN: 0.4,
} as const;

/** The ways a vehicle can come at this place: the drive first, then the second gate's road where one stands. */
export function approachesOf(s: GameState): Approach[] {
  const front = frontApproach(s), side = sideApproach(s), sp = side && sidePlanOf(s);
  if (!side || !sp) return [front];
  const road = side.way.slice(0, side.way.length - sp.plan.pts.length), drive = sideRoute(sp, roadPlanOf(s));
  // (read all the way in: a yard wall past the junction stands in both ways, so it does not make the side road the open one)
  const rf = frontRead(s), rs = readGate(s, drive, side.gate), [wf, ws] = approachWeights([rf, rs]);
  return [{ ...front, weight: wf, watched: rf.watched }, { id: 'side', weight: ws, watched: rs.watched, path: [...road, ...drive], gate: [side.gate.x, side.gate.z], gateRd: gateBack(drive, side.gate), mouthRd: routeLength(drive) }];
}

/**
 * Two gates to watch (coordinator default for the owner: a second gate comes at the cost of a second raid approach). The eyes and ears of the place are split
 * between two roads, so a crew is seen from this much less far off at a gate nobody stands over, and as far as ever at one a tower sees well.
 */
export const TWO_GATES = { UNSEEN: 0.75 } as const;
/** The share of the usual distance a crew by this approach is seen from: 1 where there is one gate. */
export const seenShare = (a: Pick<Approach, 'watched'>): number => (a.watched === undefined ? 1 : 1 - TWO_GATES.UNSEEN * (1 - a.watched));

/** How many sets of bollards the place takes: one for the drive's gate, one more where the second gate's drive has a gate of its own in a wall. */
export function bollardGates(s: GameState): 1 | 2 {
  const l = approachesOf(s);
  return l.length > 1 && ownGate(s, l) ? 2 : 1;
}
/** Does the side road come to the wall at another place than the drive does (past the junction both use one gate)? */
function ownGate(s: GameState, l: readonly Approach[]): boolean {
  const h = s.structures.find(st => isFinished(st) && isHome(st.kind)) ?? { x: l[0].path[l[0].path.length - 1][0], z: l[0].path[l[0].path.length - 1][1] };
  const a = wayIn(l[0], h, s.perimeter).cross, b = wayIn(l[1], h, s.perimeter).cross;
  return !!b && (!a || Math.hypot(a.x - b.x, a.z - b.z) > 2);
}
/** Which set of bollards stands in the way of a crew by this approach: the first bought is at the drive's gate, the second at the side road's. */
export const bollardSet = (s: GameState, a: Approach): 1 | 2 => (a.id === 'side' ? bollardGates(s) : 1);

/** The share of 0 to 1 this raid draws its road with: the same for everything that shows or fights it. */
export const raidDraw = (seed: number, id: string): number => { let h = 17; for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0; return mulberry32((seed * 7411 + h) | 0)(); };
/** The road a raid (an encounter by its id) comes in by. */
export const raidRoad = (s: GameState, id: string): Approach => { const l = approachesOf(s); return l.length > 1 ? pickApproach(l, raidDraw(s.seed, id)) : l[0]; };

/** How far back along a drive (outside in) the gate is. */
function gateBack(drive: readonly Pt[], gate: { x: number; z: number }): number {
  let out = routeLength(drive), acc = 0, bd = Infinity;
  for (let i = drive.length - 1; i > 0; i--) { const q = drive[i], d = Math.hypot(q[0] - gate.x, q[1] - gate.z); if (d < bd) { bd = d; out = acc; } acc += Math.hypot(q[0] - drive[i - 1][0], q[1] - drive[i - 1][1]); }
  return out;
}

function frontApproach(s: Pick<GameState, 'site' | 'seed'>): Approach {
  const plan = roadPlanOf(s), seed = pinSeed(s.site, s.seed), county = countyRoad(s.site.region, seed, s.site.layout);
  const drive: Pt[] = plan.pts.map(p => [p.x, p.z]);
  const mouth = drive[0], h = s.site.home;
  // crews come from the open end of a road that is a dead end; else from the side the gate is on, so they do not file past the front of the house
  const dir = county.end?.kind === 'dead' ? -county.end.dir : mouth[1] >= (h.z0 + h.z1) / 2 ? 1 : -1;
  const out: Pt[] = [];
  for (let d = WAY.ROAD; d >= WAY.STEP; d -= WAY.STEP) { const z = mouth[1] + dir * d; if (!pastRoadEnd(county, z) || county.end?.kind === 'tee') out.push(roadAt(county, z)); }
  const path = [...out, ...drive], mouthRd = routeLength(drive);
  return { id: 'drive', weight: 1, path, gate: [plan.gate.x, plan.gate.z], gateRd: gateBack(drive, plan.gate), mouthRd };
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
export const roadBearing = (s: Pick<GameState, 'site' | 'seed'>, from: Pt): number => bearingTo(from, frontApproach(s));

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
  const ang = bd > 0.5 ? Math.atan2(bp.z - c.z, bp.x - c.x) : bearingTo([c.x, c.z], a), far = bd > WAY.FAR;
  return { approach: a, path: a.path, cross: null, leaveRd, far, ang: far ? squareOn(c, ang, runs) : ang };
}
/**
 * The tunnel (or tunnel-bridge) the way in by road runs into, if that is what stands across the drive: its door is the way through, so a crew works the door
 * (sim/doorBreach.ts) as it does where the ground leaves no other way. A fallen one is only a heap in the way.
 */
export function roadDoor(s: Pick<GameState, 'perimeter'>, w: WayIn): { id: string; at: [number, number] } | null {
  const run = w.cross ? s.perimeter.find(r => r.id === w.cross!.runId) : undefined;
  return run && PERIMETER[run.kind].vehicleWay && !run.collapsed && !run.dropped ? { id: run.id, at: [w.cross!.x, w.cross!.z] } : null;
}
/**
 * A crew that comes over open ground (no drive, no gate to make for) goes at the wall square on, at the stretch of it that faces them, not at the corner that happens to
 * lie on the straight line from the road: `ang` turned to the foot of the outermost solid stretch it meets (or its nearer end, where the foot is off it).
 */
function squareOn(c: { x: number; z: number }, ang: number, runs: readonly PerimeterRun[]): number {
  const dx = Math.cos(ang), dz = Math.sin(ang);
  let best = 0, out = ang;
  for (const run of runs) {
    if (!solidRun(run)) continue;
    for (let i = 1; i < run.pts.length; i++) {
      const [x0, z0] = run.pts[i - 1], ex = run.pts[i][0] - x0, ez = run.pts[i][1] - z0, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const rx = x0 - c.x, rz = z0 - c.z, d = (rx * ez - rz * ex) / den, u = (rx * dz - rz * dx) / den;
      if (d <= best || d > WAY.WALL_MAX || u < 0 || u > 1) continue;
      const f = Math.max(0, Math.min(1, -(rx * ex + rz * ez) / (ex * ex + ez * ez)));
      best = d; out = Math.atan2(rz + ez * f, rx + ex * f);
    }
  }
  return out;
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
export const sideAngle = (w: WayIn, u: number): number => (u - 0.5) * 2 * (w.far ? WAY.OPEN : Math.min(WAY.SPREAD, WAY.SIDE / Math.max(1, w.cross?.dist ?? 0)));

/** Where a crew that came by road left its pickup: on the road behind where it starts, pulled over a little, nose the way it was going. Null: it did not start on the road. */
export function parkBehind(s: GameState, crew: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number; rot: number } | null {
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
