/**
 * The second way in for a raid: a corner lot with a second gate (sim/secondGate.ts) can be come at from its side road. This module only
 * says where that way runs and how likely a crew is to take it; which way a given raid comes is the raid planner's to draw. Pure (tested).
 *
 * How to use it: put `sideApproach(s)` beside the front road's own approach in the list the raid planner draws from, with
 * `approachWeights([frontRead, side.read])` as the weights. It is null on every place without a standing second gate.
 */
import { sidePlanOf } from './sideRoad';
import { roadPlanOf } from './roadState';
import { countyRoad } from '../game/region/countyRoad';
import { pinSeed } from './lotSeed';
import { crossings, isBarrierKind } from './roadGate';
import { PERIMETER, runFinished, type Pt } from './perimeter';
import { towerPosts } from './towers';
import type { GameState } from './state';

/** What a crew sees of one gate: how much of a barrier stands there (0 open ground .. 1 a wall nobody gets through), and how well it is watched (0 nobody .. 1 a tower right over it). */
export interface GateRead { barrier: number; watched: number }
export interface SideApproach {
  road: 'side';
  /** The way in: along the side road from out of sight, through the second gate, to where it meets the first drive. */
  way: Pt[];
  gate: { x: number; z: number };
  /** Unit vector pointing out of the gate toward the side road: where the crew comes from. */
  out: Pt;
  read: GateRead;
}

/** How far off along the side road a crew is first drawn (units: 600 ft). */
const FROM = 30;
/** Out to this far a tower or an occupied home watches a gate (units: 600 ft). */
const WATCH_REACH = 30;

const c01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Read the gate where a drive comes in: the strongest finished barrier the drive crosses, and the nearest watch over it. */
export function readGate(s: Pick<GameState, 'perimeter' | 'structures'>, drive: readonly Pt[], gate: { x: number; z: number }): GateRead {
  let barrier = 0;
  for (const run of s.perimeter) if (runFinished(run) && !run.collapsed && isBarrierKind(run.kind) && crossings(run.pts, drive).length) barrier = Math.max(barrier, PERIMETER[run.kind].blocks.people);
  let watched = 0;
  for (const t of towerPosts(s as GameState)) watched = Math.max(watched, 1 - Math.hypot(t.st.x - gate.x, t.st.z - gate.z) / WATCH_REACH);
  return { barrier: c01(barrier), watched: c01(watched) };
}

/**
 * How likely a crew is to come by each way, summing to 1: the weaker, less watched gate draws more, and no way is ever ruled out (two gates
 * alike are even; an open unwatched one beside a strong watched one draws about nine crews in ten).
 */
export function approachWeights(gates: readonly GateRead[]): number[] {
  const raw = gates.map(g => (0.5 + 0.5 * (1 - c01(g.barrier)) + 0.5 * (1 - c01(g.watched))) ** 2), t = raw.reduce((a, b) => a + b, 0) || 1;
  return raw.map(v => v / t);
}

/** The first drive's gate, read the same way. */
export function frontRead(s: GameState): GateRead {
  const p = roadPlanOf(s);
  return readGate(s, p.pts.map(q => [q.x, q.z] as Pt), p.gate);
}

/** The side road's approach, or null while no second gate stands. */
export function sideApproach(s: GameState): SideApproach | null {
  const sp = sidePlanOf(s);
  if (!sp) return null;
  const { plan } = sp, side = countyRoad(s.site.region, pinSeed(s.site, s.seed), s.site.layout).side!, drive = plan.pts.map(q => [q.x, q.z] as Pt), [mx] = drive[0];
  // (they come from the country end of the side road, not from the crossroads, where the front road's crews pass)
  const way: Pt[] = [];
  for (let x = Math.max(side.x0, mx - FROM); x < mx; x += 2) way.push([x, side.z(x)]);
  way.push([mx, side.z(mx)], ...drive);
  return { road: 'side', way, gate: { x: plan.gate.x, z: plan.gate.z }, out: [0, sp.side === 'L' ? -1 : 1], read: readGate(s, drive, plan.gate) };
}
