/**
 * The second road of a corner lot, planned (docs/DECISIONS.md, "Gate 154"). A corner lot has a second county road along one side
 * (sim/layout.ts `cornerL` / `cornerR`); a family may open a second gate on it. The road planner (sim/roadPlan.ts) only knows a county
 * road that runs north and south past the east line, so the ground is turned a quarter about the forty, planned, and the plan turned
 * back: the same search, the same bench, the same prices, the same region's crossings.
 *
 * The second drive heads for the yard and ends where it first meets the first drive (a junction at the first drive's own level), so
 * there is one way in from there on. It is surveyed round what stood on the place when it was ordered (`avoid`), and what it was
 * surveyed round is kept with the choice: a building put up later never moves a road that is already there. Pure (tested).
 */
import type { CreekFrame } from './creekLine';
import { PARCEL_SIZE } from '../game/parcel/parcelTerrain';
import type { ParcelTerrain } from '../game/parcel/parcelTerrain';
import { pickCamp } from '../game/parcel/campSpot';
import { countyRoad, ROAD_W, type CountyRoad } from '../game/region/countyRoad';
import { pinSeed } from './lotSeed';
import { parcelFor, roadPlanFor } from './roadState';
import { planRoad, roadBedOf, type RoadGround, type RoadPlan, type RoadPt } from './roadPlan';
import { RoadBed } from './roadBed';
import type { Pt } from './perimeter';
import type { Rect } from './land';
import type { Site } from './site';
import type { GameState } from './state';

/** Which side of the lot the second road runs along, looking from the front road at the place: `L` past z = 0, `R` past the far side line. */
export type Side = 'L' | 'R';
type SideSite = Pick<Site, 'region' | 'home' | 'lot' | 'creek' | 'timber' | 'listed' | 'entrance'> & Partial<Pick<Site, 'layout' | 'entrance2'>>;

/** The family's second gate: where on the side line, what the road was surveyed round, and when the crew is done (null: it is in). */
export interface SecondGate { x: number; avoid: Array<[number, number, number, number]>; due: number | null }

export const cornerSide = (site: Partial<Pick<Site, 'layout'>>): Side | null => (site.layout?.road === 'cornerL' ? 'L' : site.layout?.road === 'cornerR' ? 'R' : null);

const F = PARCEL_SIZE;
// ── the quarter turn: in the planner's frame the side road runs past the "east" line ──
/** World to the planner's frame. */
export const toSide = (sd: Side, x: number, z: number): Pt => (sd === 'L' ? [F - z, x] : [z, F - x]);
/** The planner's frame to the world. */
export const fromSide = (sd: Side, u: number, v: number): Pt => (sd === 'L' ? [v, F - u] : [F - v, u]);
/** What a heading in the planner's frame is in the world (radians, 0 = +z). */
export const sideTurn = (sd: Side): number => (sd === 'L' ? Math.PI / 2 : -Math.PI / 2);
export const rectToSide = (sd: Side, r: Rect): Rect => { const a = toSide(sd, r.x0, r.z0), b = toSide(sd, r.x1, r.z1); return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) }; };

/** The creek's own frame (sim/creekLine.ts) as seen in the turned ground: the same along-stream and cross-stream coordinates for the same place. */
export function creekFrameToSide(sd: Side, f: CreekFrame | null | undefined): CreekFrame {
  const c = f?.c ?? 1, s = f?.s ?? 0, px = f?.px ?? 0, pz = f?.pz ?? 0;
  const c2 = sd === 'L' ? -s : s, s2 = sd === 'L' ? c : -c;
  const k1 = sd === 'L' ? px * (1 - c) + (F - pz) * s : px + (F - px) * c - pz * s, k2 = sd === 'L' ? pz + px * s + (F - pz) * c : pz - (F - px) * s - pz * c;
  // u = P + (a - P) c2 + (b - Q) s2 and v = Q - (a - P) s2 + (b - Q) c2 hold for every point: solved for the pivot (P, Q)
  const m = 1 - c2, det = m * m + s2 * s2;
  if (det < 1e-9) return { px: 0, pz: 0, c: c2, s: s2 };   // (the turned frame is not turned at all: any pivot does, and a frame that is a plain shift does not occur on a corner lot)
  return { px: (m * k1 + s2 * k2) / det, pz: (m * k2 - s2 * k1) / det, c: c2, s: s2 };
}

/** The stretch of the side line the second gate can be on (x), clear of the crossroads and of the back corner; null where the home place does not reach the side road. */
export function entrance2Range(site: Pick<Site, 'home'> & Partial<Pick<Site, 'layout'>>): [number, number] | null {
  const sd = cornerSide(site), h = site.home;
  if (!sd || (sd === 'L' ? h.z0 > 0.5 : h.z1 < F - 0.5)) return null;
  const lo = Math.max(h.x0 + 4, 4), hi = Math.min(F, h.x1) - 9;
  return hi - lo > 4 ? [lo, hi] : null;
}

export interface SidePlan {
  side: Side;
  /** The second drive in world coordinates, from the side road's edge to where it meets the first drive. */
  plan: RoadPlan;
  /** How far along the first drive (units from the front road) it comes in. */
  joinS: number;
  /** Why this drive cannot be built (null: it can). */
  problem: string | null;
}

/** How near a building's walls the second drive's center line may pass (units: the bench and a yard of bank). */
export const KEEP_OFF = 0.8;
/** The second drive joins the first where it comes this near its center line. */
const JOIN_NEAR = 0.5;
const EASE = 4;
/** A loaded truck climbs 12% (sim/laneWalk.ts): the second drive is graded a little under it, or the truck would never use it. */
const TRUCK_GRADE = 0.105;

const cache = new Map<string, SidePlan>();
const keyOf = (site: SideSite, seed: number, x: number, avoid: SecondGate['avoid']): string => `${seed}|${site.region}|${site.creek ? 1 : 0}|${site.timber}|${JSON.stringify(site.lot ?? null)}|${JSON.stringify(site.layout ?? null)}|${site.entrance ?? ''}|${site.home.x0},${site.home.z0},${site.home.x1},${site.home.z1}|side@${x}|${avoid.map(a => a.join(',')).join(';')}`;
export function clearSideCache(): void { cache.clear(); }

const sst = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const inRect = (a: readonly [number, number, number, number], x: number, z: number, pad: number): boolean => x > a[0] - pad && x < a[2] + pad && z > a[1] - pad && z < a[3] + pad;

/** Plan the second drive from the gate at `x` on the side line. Null: this is no corner lot, or the place does not reach its side road. */
export function sidePlanFor(site: SideSite, gameSeed: number, x: number, avoid: SecondGate['avoid'] = [], parcel?: ParcelTerrain): SidePlan | null {
  const range = entrance2Range(site), sd = cornerSide(site);
  if (!range || !sd) return null;
  const seed = pinSeed(site, gameSeed), xc = Math.max(range[0], Math.min(range[1], x)), k = keyOf(site, seed, xc, avoid);
  const hit = cache.get(k);
  if (hit) return hit;
  const p = parcel ?? parcelFor(site, seed), first = roadPlanFor(site, seed, p), county = countyRoad(site.region, seed, site.layout);
  const out = planSide(site, seed, sd, xc, avoid, p, first, county);
  if (cache.size > 24) cache.clear();
  cache.set(k, out);
  return out;
}

/** The ground the second drive is planned on: the natural ground with the county's roads and the first drive's bench in it, in the turned frame. */
export function sideGround(sd: Side, p: ParcelTerrain, bed: RoadBed, blocked: (x: number, z: number) => boolean): RoadGround {
  const at = (u: number, v: number): Pt => fromSide(sd, u, v);
  const h = (x: number, z: number, n: number): number => bed.apply(x, z, p.countyGround(x, z, n).h).h;
  const fr = creekFrameToSide(sd, p.creek.frame);
  const creek = p.wash
    ? { zAt: p.wash, waterY: (x: number) => p.natural(x, p.wash!(x)).h - 0.02, halfWidth: 1.0, frame: creekFrameToSide(sd, null) }
    : { zAt: (u: number) => p.creek.zAt(u), waterY: (u: number) => p.creek.waterY(u), halfWidth: p.creek.halfWidth, frame: fr };
  return {
    h: (u, v) => { const [x, z] = at(u, v); return h(x, z, p.natural(x, z).h); },
    sample: (u, v) => { const [x, z] = at(u, v), n = p.natural(x, z); return { h: h(x, z, n.h), forest: n.forest }; },
    creek, lakeY: p.lakeY,
    still: (u, v) => { const [x, z] = at(u, v); return blocked(x, z) || (!!p.pond && p.pondOff(x, z) < 1.0); },
    cover: (u, v) => { const [x, z] = at(u, v); return p.natural(x, z).forest; },
  };
}

function planSide(site: SideSite, seed: number, sd: Side, xc: number, avoid: SecondGate['avoid'], p: ParcelTerrain, first: RoadPlan, county: CountyRoad): SidePlan {
  const side = county.side!, h = site.home, camp = pickCamp(p, h);
  // (the camp is kept off like a building: the first drive ends beside it)
  const keep: SecondGate['avoid'] = [...avoid, [camp.x - 1.1, camp.z - 1.1, camp.x + 1.1, camp.z + 1.1]];
  const blocked = (x: number, z: number): boolean => keep.some(a => inRect(a, x, z, KEEP_OFF + 0.35));
  const ground = sideGround(sd, p, roadBedOf(first), blocked);
  const rect = rectToSide(sd, { x0: h.x0, z0: Math.max(0, h.z0), x1: Math.min(F, h.x1), z1: Math.min(F, h.z1) }), gv = toSide(sd, xc, 0)[1];
  const local = planRoad({
    region: site.region, seed: seed + 5077, ground, rect,
    frontage: { x: rect.x1, zMin: gv - 1.6, zMax: gv + 1.6, band: [gv - 1.6, gv + 1.6] },
    county: v => { const x = fromSide(sd, 0, v)[0]; return toSide(sd, x, side.z(x))[0]; },
    roadHalf: ROAD_W * 0.43, yard: toSide(sd, first.yard[0], first.yard[1]), gradeCap: TRUCK_GRADE, easy: site.layout?.drive === 'easy',   // (long bends where the first drive has them)
  });
  const { plan, joinS } = joinFirst(turnBack(sd, local), first);
  let problem: string | null = null;
  const inside = plan.pts.filter(q => q.s > plan.pts[plan.gateAt].s);
  if (plan.pts.some(q => p.pond && p.pondOff(q.x, q.z) < 0.4)) problem = 'the pond is in the way';
  else if (inside.some(q => keep.some(a => inRect(a, q.x, q.z, 0.45)))) problem = 'a building stands in the way';
  else if (plan.phase === 4 || plan.maxGradePct > 22) problem = 'the ground is too steep, or there is no way through';
  else if (plan.lengthU < 3) problem = 'the first drive already runs along that side';
  return { side: sd, plan, joinS, problem };
}

/** A plan made in the turned frame, back in the world. */
export function turnBack(sd: Side, p: RoadPlan): RoadPlan {
  const at = (u: number, v: number): Pt => fromSide(sd, u, v), t = sideTurn(sd);
  const w = <T extends { x: number; z: number }>(o: T): T => { const [x, z] = at(o.x, o.z); return { ...o, x, z }; };
  return { ...p, pts: p.pts.map(w), gate: { ...w(p.gate), rot: p.gate.rot + t }, yard: at(p.yard[0], p.yard[1]), structures: p.structures.map(x => ({ ...w(x), rot: x.rot + t })), hairpins: p.hairpins.map(w), signature: `side${sd}:${p.signature}` };
}

/** Nearest point of a drive: how far, where along it, and its height there. */
export function onDrive(pts: readonly RoadPt[], x: number, z: number): { d: number; s: number; x: number; z: number; y: number } {
  let best = { d: Infinity, s: 0, x: 0, z: 0, y: 0 };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
    const qx = a.x + dx * t, qz = a.z + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best.d) best = { d, s: a.s + (b.s - a.s) * t, x: qx, z: qz, y: a.y + (b.y - a.y) * t };
  }
  return best;
}

/** End the second drive where it first meets the first one, at the first one's level, and price what is left. */
export function joinFirst(p: RoadPlan, first: RoadPlan): { plan: RoadPlan; joinS: number } {
  let i = p.gateAt + 1, hit = onDrive(first.pts, p.pts[Math.min(i, p.pts.length - 1)].x, p.pts[Math.min(i, p.pts.length - 1)].z);
  for (; i < p.pts.length; i++) { hit = onDrive(first.pts, p.pts[i].x, p.pts[i].z); if (hit.d < JOIN_NEAR) break; }
  const cut = Math.min(i, p.pts.length - 1);
  // (the last station within reach is replaced by the point on the first drive's center line)
  const kept = p.pts.slice(0, Math.max(2, cut)).map(q => ({ ...q })), last = kept[kept.length - 1];
  const end: RoadPt = { x: hit.x, z: hit.z, y: hit.y, bank: 0, s: last.s + Math.hypot(hit.x - last.x, hit.z - last.z) };
  const pts = [...kept, end], off = hit.y - last.y, S = end.s;
  // the last stretch eases onto the first drive's level, so a truck turns off one onto the other without a step (but never a deck or a slab)
  const hard = p.structures.filter(x => x.kind !== 'culvert' && x.kind !== 'arch_culvert' && x.kind !== 'cattle_guard' && x.kind !== 'pass');
  const from = Math.max(S - Math.max(EASE, Math.abs(off) * 100), 0, ...hard.filter(x => x.s0 < S).map(x => Math.min(S - 0.5, x.s1)));
  for (const q of kept) if (q.s > from) { q.y += off * sst((q.s - from) / Math.max(0.5, S - from)); q.bank *= 1 - sst((q.s - from) / Math.max(0.5, S - from)); }
  const structures = p.structures.filter(x => x.s1 <= S - 0.2), clip = <T extends { s0: number; s1: number }>(l: T[]): T[] => l.filter(x => x.s0 < S - 1).map(x => ({ ...x, s1: Math.min(x.s1, S - 0.5) }));
  const k = S / Math.max(1e-6, p.lengthU), gone = new Map<string, number>();
  for (const x of p.structures) if (!structures.includes(x)) gone.set(x.kind, (gone.get(x.kind) ?? 0) + x.usd);
  const goneUsd = [...gone.values()].reduce((a, b) => a + b, 0), struct = structures.reduce((a, x) => a + x.usd, 0), kUsd = p.engineer ? 1.25 : 1;
  const usd = Math.round(((p.usd / kUsd - goneUsd - struct) * k + struct) * kUsd / 100) * 100;
  let maxG = 0;
  for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) if (pts[b].s - pts[a].s >= 5) { maxG = Math.max(maxG, Math.abs(pts[b].y - pts[a].y) / (pts[b].s - pts[a].s)); break; }
  const plan: RoadPlan = {
    ...p, pts, yard: [end.x, end.z], structures, walls: clip(p.walls), rails: clip(p.rails), hairpins: p.hairpins.filter(x => x.s < S - 0.5),
    lengthU: S, lengthM: Math.round(S * 6), lengthFt: Math.round(S * 6 * 3.28084), straightM: Math.round(Math.hypot(end.x - pts[0].x, end.z - pts[0].z) * 6),
    maxGradePct: Math.round(Math.max(maxG, 0) * 1000) / 10, earthM3: Math.round(p.earthM3 * k), driveMin: Math.round(p.driveMin * k * 10) / 10, usd: Math.max(3000, usd), days: Math.max(4, Math.round(p.days * (0.4 + 0.6 * k))), signature: `${p.signature}:${Math.round(S * 6)}`,
  };
  return { plan, joinS: hit.s };
}

/** The second drive of this place while it stands (or null): what the world, the walls and the raids read. A drive still being built counts only with `building`. */
export function sidePlanOf(s: Pick<GameState, 'site' | 'seed'>, building = false): SidePlan | null {
  const e = s.site?.entrance2;
  return e && (building || e.due === null) ? sidePlanFor(s.site, s.seed, e.x, e.avoid) : null;
}
/** Its center line, from the side road's edge to the junction. */
export function sideDriveOf(s: Partial<Pick<GameState, 'site' | 'seed'>>): Pt[] | null {
  if (!s.site?.entrance2) return null;
  const p = sidePlanOf(s as Pick<GameState, 'site' | 'seed'>);
  return p ? p.plan.pts.map(q => [q.x, q.z] as Pt) : null;
}

/** The way from the side road all the way to the yard: the second drive, then the rest of the first one. */
export function sideRoute(second: SidePlan, first: RoadPlan): Pt[] {
  return [...second.plan.pts.map(q => [q.x, q.z] as Pt), ...first.pts.filter(q => q.s > second.joinS + 0.4).map(q => [q.x, q.z] as Pt)];
}

/** The bench of both drives as one bed: at the junction the nearer road wins, and both are at one level there. */
export function bothBeds(first: RoadPlan, second: SidePlan | null): RoadBed {
  const a = roadBedOf(first);
  return second ? RoadBed.join(a, roadBedOf(second.plan)) : a;
}
