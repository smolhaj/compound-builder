/**
 * The county road past the parcel, the region's way (docs/DECISIONS.md,
 * "Roads follow the land"): it runs north-south just east of the forty and its
 * line is read straight from the region the way real rural roads lie.
 *
 *  - Plains: ruler-straight on the section line, with a right-angle jog (a
 *    correction line) a half mile off either side of the place;
 *  - Appalachia: a hollow road, many short bends following the creek;
 *  - Mountain West: long easy curves along the range front;
 *  - Pacific Northwest, New England, Ozarks, Hill Country, Rust Belt: winding
 *    to the degree the land is (0.5-0.9 of the hollow road);
 *  - Desert: nearly straight caliche with a gentle bend around the arroyo head;
 *  - North Woods / Upper Midwest: gravel with gentle curves.
 * Pure (tested). The sim never reads this; the world, the delivery truck and the
 * fences do. `x(z)` is the road's centre line.
 */
import type { RegionId } from '../../sim/regions';
import { mulberry32 } from '../../sim/rng';
import type { SiteLayout } from '../../sim/layout';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';

/** Road surface width (≈ 6 m gravel). */
export const ROAD_W = 1.0;
/** The county road runs this far north and south of the parcel. */
export const ROAD_EXTENT = 700;

/** A second road running across the frame: its center line z(x) from x0 to x1. A corner lot's comes in from the country behind the place and ends at the county road; the road of a T junction opposite the place starts there; the cross road a county road ends at runs both ways. */
export interface SideRoad { z(x: number): number; x0: number; x1: number }
/** Where the county road stops: at `z`, running toward `dir`; at a cross road (`tee`) or for good (`dead`: a turnaround). `x(z)` goes on beyond it, but there is no road there. */
export interface RoadEnd { z: number; dir: -1 | 1; kind: 'tee' | 'dead' }
export interface CountyRoad { x(z: number): number; region: RegionId; side?: SideRoad | null; end?: RoadEnd | null }

const sst = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** [amplitude of the long wave, its scale (sin(z / scale)), amplitude of the short wave, its scale]: world units. The largest sum is 1.85, so the road never comes nearer than 1.5 to the line. */
const WAVES: Record<RegionId, [number, number, number, number]> = {
  mountain_west: [1.6, 85, 0.6, 31],
  appalachia: [1.3, 9, 0.55, 3.9],
  desert: [0.7, 40, 0.15, 14],
  north_woods: [0.9, 22, 0.3, 8],
  plains: [0, 1, 0, 1],
  pnw: [1.15, 13, 0.5, 5],
  upper_midwest: [0.8, 24, 0.25, 9],
  new_england: [1.1, 11, 0.55, 4.5],
  ozarks: [1.2, 13, 0.5, 5.5],
  hill_country: [0.85, 20, 0.3, 7],
  rust_belt: [1.0, 16, 0.4, 6],
};

/** Radius of the turnaround a dead-end road stops in (units; 1.5 is 30 ft: a school bus can just get round). */
export const TURNAROUND_R = 1.5;
/** Beyond the corner the road swings away from the place: how far off the corner it starts, how far out it goes, over what length. */
const BEND = { FROM: 9, OUT: 78, RUN: 105 } as const;

/** The county road past this place; a layout (sim/layout.ts) bends it away past one corner, or adds a second road along one side. */
export function countyRoad(region: RegionId, seed: number, layout?: SiteLayout | null): CountyRoad {
  const base = straightRoad(region, seed), lay = layout?.road;
  if (!lay) return base;
  if (lay === 'bendL' || lay === 'bendR') {
    // the road comes in at an angle: past the corner it runs off aslant for a few hundred yards, then straightens again
    const off = (z: number) => { const d = (lay === 'bendL' ? -z : z - PARCEL_SIZE) - BEND.FROM; return d <= 0 ? 0 : BEND.OUT * sst(0, 1, d / BEND.RUN); };
    return { region, x: z => base.x(z) + off(z) };
  }
  const r0 = mulberry32(seed * 5381 + 177);
  if (lay === 'deadL' || lay === 'deadR') { const l = lay === 'deadL', off = DEAD_AT + 4 * r0(); return { region, x: base.x, end: { z: l ? -off : PARCEL_SIZE + off, dir: l ? -1 : 1, kind: 'dead' } }; }
  if (lay === 'teeL' || lay === 'teeR') {
    // (the cross road lies on the next survey line, one forty past the corner)
    const l = lay === 'teeL', zE = l ? -PARCEL_SIZE - 3.6 : 2 * PARCEL_SIZE + 3.6, xE = base.x(zE), a = region === 'plains' ? 0 : 1.1, q = r0() * 6.28;
    return { region, x: base.x, end: { z: zE, dir: l ? -1 : 1, kind: 'tee' }, side: { z: x => zE + a * Math.sin(x / 31 + q) * sst(4, 26, Math.abs(x - xE)), x0: -190, x1: xE + 260 } };
  }
  if (lay === 'across') {
    const zc = PARCEL_SIZE * (0.22 + 0.56 * r0()), xc = base.x(zc), a = region === 'plains' ? 0 : 3.2, q = r0() * 6.28;
    return { region, x: base.x, side: { z: x => zc + a * (Math.sin(x / 34 + q) - Math.sin(xc / 34 + q)) * sst(3, 40, x - xc), x0: xc, x1: xc + 260 } };
  }
  const left = lay === 'cornerL', z0 = left ? -3.6 : PARCEL_SIZE + 3.6, r = mulberry32(seed * 5381 + 77), p = r() * 6.28, amp = region === 'plains' ? 0 : 0.5;
  const z = (x: number) => z0 + amp * Math.sin(x / 26 + p) * sst(PARCEL_SIZE + 3, PARCEL_SIZE - 18, x);
  return { region, x: base.x, side: { z, x0: -190, x1: base.x(z0) } };
}

function straightRoad(region: RegionId, seed: number): CountyRoad {
  const base = PARCEL_SIZE + 3.4;
  const r = mulberry32(seed * 7919 + 101);
  const [a1, l1, a2, l2] = WAVES[region];
  const p1 = r() * 6.28, p2 = r() * 6.28;
  if (region === 'plains') {
    // the survey grid: straight, with a right-angle jog on each side of the place (a correction line)
    const jn = (r() < 0.5 ? -1 : 1), j1 = -(80 + r() * 90), j2 = PARCEL_SIZE + 80 + r() * 120;
    return { region, x: (z: number) => base - 0.1 + jn * 1.3 * sst(j1 - 0.8, j1 + 0.8, z) - jn * 1.3 * sst(j2 - 0.8, j2 + 0.8, z) };
  }
  return { region, x: (z: number) => base + a1 * Math.sin(z / l1 + p1) + a2 * Math.sin(z / l2 + p2) };
}

/** How far past the corner a dead-end road stops at the least (units; 14 is 280 ft). Short of the neighbor's creek (ParcelTerrain: from about 22 u off the corner), so the turnaround never fills a channel. */
const DEAD_AT = 14;
/** The curb return at a T junction: the pavement is rounded off by this much, so a car can take the corner without leaving it (24 ft; `roadEnd.cornerGeometry`). */
export const CORNER_R = 1.2;
/** Corner radius of the way round a T junction. */
const TURN_R = 1.6;
/** A point of the way traffic takes, `z` along the county road: past a T it goes round the corner and off along the cross road (away from the place). */
export function roadAt(c: Pick<CountyRoad, 'x' | 'end' | 'side'>, z: number): [number, number] {
  const e = c.end;
  if (!e || e.kind !== 'tee' || !c.side) return [c.x(z), z];
  const t = e.dir * (z - e.z) + TURN_R;
  if (t <= 0) return [c.x(z), z];
  const xE = c.x(e.z), arc = TURN_R * Math.PI / 2;
  // (the road reaches the corner a little off `xE` where it winds: the arc starts there and closes on the cross road)
  if (t < arc) { const f = t / TURN_R, off = c.x(e.z - e.dir * TURN_R) - xE; const x = xE + off * (1 - Math.sin(f)) + TURN_R * (1 - Math.cos(f)); return [x, e.z - e.dir * TURN_R * (1 - Math.sin(f)) + (c.side.z(x) - e.z) * sst(0, 1, t / arc)]; }   // (and onto the cross road where it really runs: a corner lot's front road winds)
  const x = xE + TURN_R + t - arc;
  return [x, c.side.z(x)];
}
/** Units of road per unit of `z` along the way at `z`: more than 1 where the road runs aslant (a bend). Traffic moves and keeps its distance along the road, not along z. */
export function roadStretch(c: Pick<CountyRoad, 'x' | 'end' | 'side'>, z: number): number { const [ax, az] = roadAt(c, z - 0.5), [bx, bz] = roadAt(c, z + 0.5); return Math.max(0.7, Math.hypot(bx - ax, bz - az)); }
/** Is there no county road at `z` (past its end)? */
export const pastRoadEnd = (c: Pick<CountyRoad, 'end'>, z: number, pad = 0): boolean => !!c.end && c.end.dir * (z - c.end.z) > pad;

/** Distance from the side road's center line (Infinity where there is none). */
export const sideRoadDist = (side: SideRoad | null | undefined, x: number, z: number): number => (side && x > side.x0 - 1 && x < side.x1 + 0.5 ? Math.abs(z - side.z(x)) : Infinity);
/** Is (x, z) on a county road (the one past the front, or a corner lot's second one), plus `pad`? */
export const onCountyRoad = (c: CountyRoad, x: number, z: number, pad = 0): boolean => (Math.abs(x - c.x(z)) < ROAD_W / 2 + pad && !pastRoadEnd(c, z, TURNAROUND_R + pad)) || (c.end?.kind === 'dead' && Math.hypot(x - c.x(c.end.z), z - c.end.z) < TURNAROUND_R + pad) || sideRoadDist(c.side, x, z) < ROAD_W / 2 + pad;

/** County road center line, sampled every `step` units (to its end, when it has one). */
export function roadLine(c: CountyRoad, step = 4): Array<[number, number]> {
  const out: Array<[number, number]> = [], e = c.end, stop = e ? e.z - (e.kind === 'tee' ? e.dir * ROAD_W * 0.42 : 0) : 0;
  if (e?.dir === -1) out.push([c.x(stop), stop]);
  for (let z = -ROAD_EXTENT; z <= PARCEL_SIZE + ROAD_EXTENT; z += step) if (!e || e.dir * (stop - z) > 0.05) out.push([c.x(z), z]);
  if (e?.dir === 1) out.push([c.x(stop), stop]);
  return out;
}
