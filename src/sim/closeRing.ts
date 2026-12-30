/**
 * "Close the ring" (owner goals pass, 2026-12-01): a one-click order on the Settle-in ring goal. It stakes a priced, closed chain-link wall around the
 * family's homes (a compound ring: the cheapest wall the goal accepts, so a family with a modest purse can close it) with the road gate cut in. The
 * plan is the same pure wall plan the Fortify and Wall-my-property tools use (sim/propertyWall.ts); nothing is bought until the player taps, and the
 * card shows the price first. Better walls stay in the Defense tab: the order is only the first ring. Pure (tested).
 */
import { isHome } from './blueprints';
import { log } from './economy';
import { nearest } from './enclosure';
import { buildingRects } from './obstacles';
import { planRun, PERIMETER, runFinished, type PerimeterKind, type Pt } from './perimeter';
import { once } from './readOnce';
import { crossings, isBarrierKind } from './roadGate';
import { ringCount } from './rings';
import { outlineCuts } from './ringShape';
import { planPropertyWall, regionFromRects, type PropertyGeometry, type WallPlan } from './propertyWall';
import type { Rect } from './land';
import type { GameState } from './state';

/** The wall the order stakes: a real fence a crew must cut or climb (stops 55% of a crowd), the cheapest closed ring the goal accepts. */
export const CLOSE_RING_WALL: PerimeterKind = 'chain_link';
/** How far past the outermost home the ring stands (world units, 1 = 20 ft), and its least side. */
export const CLOSE_RING_MARGIN = 3, CLOSE_RING_MIN_SIDE = 10;

/** The yard the ring encloses: the box around every home (finished or staked), grown by a margin, clipped to the home block. */
export function closeRingRect(s: GameState): Rect {
  const h = s.site.home;
  const homes = s.structures.filter(st => isHome(st.kind) && !st.unplaced);
  const xs = homes.length ? homes.map(st => st.x) : [(h.x0 + h.x1) / 2], zs = homes.length ? homes.map(st => st.z) : [(h.z0 + h.z1) / 2];
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const hw = Math.max(CLOSE_RING_MIN_SIDE / 2, (Math.max(...xs) - Math.min(...xs)) / 2 + CLOSE_RING_MARGIN);
  const hd = Math.max(CLOSE_RING_MIN_SIDE / 2, (Math.max(...zs) - Math.min(...zs)) / 2 + CLOSE_RING_MARGIN);
  const w = Math.min(hw, (h.x1 - h.x0) / 2), d = Math.min(hd, (h.z1 - h.z0) / 2);
  const x = Math.min(h.x1 - w, Math.max(h.x0 + w, cx)), z = Math.min(h.z1 - d, Math.max(h.z0 + d, cz));
  return { x0: x - w, z0: z - d, x1: x + w, z1: z + d };
}

/** The ring is one closed run around the homes: a creek crossing would cut it into pieces that never read as a ring, so the order leaves creek bars to the Defense tab. */
const closed = (geo: PropertyGeometry): PropertyGeometry => ({ ...geo, creekZ: undefined });

/** The new ring keeps this far off every wall already there (world units): nearer than 0.75 the plan leaves the stretch to the old wall, and the ring comes out in open pieces. */
const CLEAR = 0.95;
/** Steps a side of the yard may be moved in (negative) or out (positive) when something stands where it would run. */
const STEPS = [0, -1, 1, 2, 3.5, 5, 7];

const isLoop = (r: { pts: readonly Pt[] }): boolean => r.pts.length > 3 && Math.hypot(r.pts[0][0] - r.pts.at(-1)![0], r.pts[0][1] - r.pts.at(-1)![1]) < 0.6;

/** The gap between an axis-parallel segment and a polyline (0 where they cross). */
function gapTo(a: Pt, b: Pt, pts: readonly Pt[]): number {
  if (crossings([a, b], pts).length) return 0;
  let d = Math.min(nearest(pts, a[0], a[1]).d, nearest(pts, b[0], b[1]).d);
  for (const p of pts) d = Math.min(d, nearest([a, b], p[0], p[1]).d);
  return d;
}

/**
 * Where the ring goes: the yard of `closeRingRect` when nothing stands on its line, else the yard nearest to it whose line keeps clear of every wall already there and of open water
 * (and of buildings, when it can). Null when there is none: `why` names what is in the way. The ring is only offered when it will count as one once it stands (`ringCount`).
 */
function findRing(s: GameState, geo: PropertyGeometry): { plan: WallPlan | null; why: string | null } {
  const base = closeRingRect(s), h = s.site.home, g = closed(geo);
  const walls = s.perimeter.filter(r => r.pts.length > 1 && (isBarrierKind(r.kind) || r.kind === 'creek_bars')), builds = buildingRects(s, { domes: true });
  const planOf = (r: Rect): WallPlan => planPropertyWall(s, CLOSE_RING_WALL, g, { region: regionFromRects([r]), garage: false, gate: true });
  // what stands on one side of the yard: a wall or water (2 / 3: it cannot run there), or how many buildings it would cut
  const side = (a: Pt, b: Pt): { stop: 0 | 2 | 3; cuts: number } => {
    let stop: 0 | 2 | 3 = walls.some(r => gapTo(a, b, r.pts) < CLEAR) ? 2 : 0;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
    if (!stop && g.water) for (let i = 0; i <= n && !stop; i++) if (g.water(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) stop = 3;
    return { stop, cuts: stop ? 0 : builds.filter(q => outlineCuts([a, b], [q], 0.15, false)).length };
  };
  const sides = (r: Rect) => [side([r.x0, r.z0], [r.x1, r.z0]), side([r.x1, r.z0], [r.x1, r.z1]), side([r.x0, r.z1], [r.x1, r.z1]), side([r.x0, r.z0], [r.x0, r.z1])];
  // it holds the homes together: one closed run, and the readouts will call it a ring
  const holds = (p: WallPlan): boolean => p.runs.length === 1 && isLoop(p.runs[0])
    && ringCount({ ...s, perimeter: [...s.perimeter, { id: 'plan', kind: p.kind, pts: p.runs[0].pts, gates: p.runs[0].gates, done: 1, hours: 1, supplied: true, finishedAt: s.clock.t }] }) > 0;
  const at = sides(base);
  if (at.every(x => !x.stop && !x.cuts)) { const plan = planOf(base); if (holds(plan)) return { plan, why: null }; }
  // the places each side can take: a step in or out, or just past a wall that stands near it
  const near = walls.map(r => ({ x0: Math.min(...r.pts.map(q => q[0])), x1: Math.max(...r.pts.map(q => q[0])), z0: Math.min(...r.pts.map(q => q[1])), z1: Math.max(...r.pts.map(q => q[1])) }))
    .filter(q => q.x0 < base.x1 + CLEAR && q.x1 > base.x0 - CLEAR && q.z0 < base.z1 + CLEAR && q.z1 > base.z0 - CLEAR).slice(0, 4);
  const spots = (v: number, out: 1 | -1, lo: number, hi: number, past: number[]) => [...new Set([...STEPS.map(d => v + out * d), ...past.filter(q => (q - v) * out > 0).map(q => q + out * (CLEAR + 0.05))].map(q => Math.min(hi, Math.max(lo, q))))]
    .map(q => ({ v: q, cost: (q - v) * out >= 0 ? Math.abs(q - v) : 2 * Math.abs(q - v) }));
  const X0 = spots(base.x0, -1, h.x0, h.x1, near.map(q => q.x0)), X1 = spots(base.x1, 1, h.x0, h.x1, near.map(q => q.x1));
  const Z0 = spots(base.z0, -1, h.z0, h.z1, near.map(q => q.z0)), Z1 = spots(base.z1, 1, h.z0, h.z1, near.map(q => q.z1));
  const open: Array<{ r: Rect; cost: number }> = [];
  // every yard is four of the same few hundred sides: each is looked at once, kept by the places of its three lines (the plain numbers, not a text key: thousands of yards a day asked for one)
  type Side = ReturnType<typeof side>;
  const kept = (n: number, m: number, k: number, f: (i: number, j: number, l: number) => Side) => { const memo = new Array<Side | undefined>(n * m * k); return (i: number, j: number, l: number): Side => (memo[(i * m + j) * k + l] ??= f(i, j, l)); };
  const alongX = (Z: typeof Z0) => kept(X0.length, X1.length, Z.length, (a, b, l) => side([X0[a].v, Z[l].v], [X1[b].v, Z[l].v]));
  const alongZ = (X: typeof X0) => kept(Z0.length, Z1.length, X.length, (c, d, l) => side([X[l].v, Z0[c].v], [X[l].v, Z1[d].v]));
  const top = alongX(Z0), bottom = alongX(Z1), left = alongZ(X0), right = alongZ(X1);
  X0.forEach((a, i) => X1.forEach((b, j) => {
    if (b.v - a.v <= 4) return;
    Z0.forEach((c, k) => {
      const t = top(i, j, k); if (t.stop) return;
      Z1.forEach((d, l) => {
        if (d.v - c.v <= 4) return;
        const r = right(k, l, j), u = bottom(i, j, l), w = left(k, l, i);
        if (r.stop || u.stop || w.stop) return;
        open.push({ r: { x0: a.v, x1: b.v, z0: c.v, z1: d.v }, cost: a.cost + b.cost + c.cost + d.cost + 40 * (t.cuts + r.cuts + u.cuts + w.cuts) });
      });
    });
  }));
  open.sort((p, q) => p.cost - q.cost);
  for (const q of open.slice(0, 6)) { const plan = planOf(q.r); if (holds(plan)) return { plan, why: null }; }
  return { plan: null, why: at.some(x => x.stop === 3) ? 'open water runs through the yard, so no fence closes round the homes' : at.some(x => x.stop === 2) ? 'an older fence stands in the way on every side' : 'the homes stand too far apart for one yard' };
}

const found = (s: GameState, geo: PropertyGeometry) => (Object.keys(geo).length ? findRing(s, geo) : once(s, 'closeRing', () => findRing(s, geo)));

/** The plan the order lays: one closed run, or (`runs` empty) nothing, when `closeRingProblem` has the reason. */
export function planCloseRing(s: GameState, geo: PropertyGeometry = {}): WallPlan {
  return found(s, geo).plan ?? { ...planPropertyWall(s, CLOSE_RING_WALL, {}, { region: { loops: [], contains: () => false }, gate: false }) };
}

/** Why the order cannot be given (null = it can). Asked before anything is staked or paid. */
export function closeRingProblem(s: GameState, geo: PropertyGeometry = {}): string | null {
  if (ringCount(s) >= 1) return 'a closed wall already stands round the homes';
  if (ringUnderway(s)) return 'a ring is already going up';
  return found(s, geo).why;
}

/** What the order costs (cash for the buyable goods; the family's own logs are not priced). */
export const closeRingCost = (s: GameState, geo: PropertyGeometry = {}): number => Math.round(planCloseRing(s, geo).cost);

/** Is a closed ring already staked and not yet standing (so the order is not offered twice)? */
export function ringUnderway(s: GameState): boolean {
  return s.perimeter.some(r => !runFinished(r) && PERIMETER[r.kind].blocks.people >= 0.5 && isLoop(r));
}

/** Stake the ring on the family's list. Returns the number of runs laid (0 when `closeRingProblem` has a reason). */
export function layCloseRing(s: GameState, geo: PropertyGeometry = {}): number {
  if (closeRingProblem(s, geo)) return 0;
  const plan = planCloseRing(s, geo);
  let n = 0;
  for (const r of plan.runs) { planRun(s, r.kind, r.pts.map(p => [p[0], p[1]] as Pt), r.gates.map(g => ({ ...g })), 0, true); n++; }
  if (n) log(s, `Staked a closed chain-link ring around the homes (about $${Math.round(plan.cost).toLocaleString('en-US')} in materials): the family builds it as the goods come in.`);
  return n;
}
