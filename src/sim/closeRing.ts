/**
 * "Close the ring" (owner goals pass, 2026-12-01): a one-click order on the Settle-in ring goal. It stakes a priced, closed chain-link wall around the
 * family's homes (a compound ring: the cheapest wall the goal accepts, so a family with a modest purse can close it) with the road gate cut in. The
 * plan is the same pure wall plan the Fortify and Wall-my-property tools use (sim/propertyWall.ts); nothing is bought until the player taps, and the
 * card shows the price first. Better walls stay in the Defense tab: the order is only the first ring. Pure (tested).
 */
import { isHome } from './blueprints';
import { log } from './economy';
import { planRun, PERIMETER, runFinished, type PerimeterKind, type Pt } from './perimeter';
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

export function planCloseRing(s: GameState, geo: PropertyGeometry = {}): WallPlan {
  return planPropertyWall(s, CLOSE_RING_WALL, closed(geo), { region: regionFromRects([closeRingRect(s)]), garage: false, gate: true });
}

/** What the order costs (cash for the buyable goods; the family's own logs are not priced). */
export const closeRingCost = (s: GameState, geo: PropertyGeometry = {}): number => Math.round(planCloseRing(s, geo).cost);

/** Is a closed ring already staked and not yet standing (so the order is not offered twice)? */
export function ringUnderway(s: GameState): boolean {
  return s.perimeter.some(r => !runFinished(r) && PERIMETER[r.kind].blocks.people >= 0.5 && r.pts.length > 3
    && Math.hypot(r.pts[0][0] - r.pts.at(-1)![0], r.pts[0][1] - r.pts.at(-1)![1]) < 0.6);
}

/** Stake the ring on the family's list. Returns the number of runs laid (0 when it is already staked or the land is walled already). */
export function layCloseRing(s: GameState, geo: PropertyGeometry = {}): number {
  if (ringUnderway(s)) return 0;
  const plan = planCloseRing(s, geo);
  let n = 0;
  for (const r of plan.runs) { planRun(s, r.kind, r.pts.map(p => [p[0], p[1]] as Pt), r.gates.map(g => ({ ...g })), 0, true); n++; }
  if (n) log(s, `Staked a closed chain-link ring around the homes (about $${Math.round(plan.cost).toLocaleString('en-US')} in materials): the family builds it as the goods come in.`);
  return n;
}
