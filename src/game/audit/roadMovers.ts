/**
 * Where the things that drive the county road really are, against what stands beside it (docs/layout/roads147.md): the pavement of any road layout, and the ways of the traffic,
 * the raid's crew and the delivery truck across a built place.
 */
import { onFarmstead } from '../../engine/world/houses/farmstead';
import { CORNER_R, ROAD_W, TURNAROUND_R, pastRoadEnd, roadAt, type CountyRoad } from '../region/countyRoad';
import { fitVehiclePose, wheelBase } from '../props/vehiclePose';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import { crownRadius, lowCrown } from '../parcel/parcelTrees';
import { LANE } from '../../sim/roadTraffic';
import type { HomesteadWorld } from '../HomesteadWorld';

const HALF = ROAD_W / 2, SIDE_HALF = ROAD_W * 0.43;
/** How far (x, z) is from the county road's pavement, the cross road's, the rounded corners between them or a dead end's turnaround (0 on it). */
export function offPavement(c: CountyRoad, x: number, z: number): number {
  const e = c.end, sd = c.side, slope = (f: (v: number) => number, v: number): number => Math.hypot(1, f(v + 0.3) - f(v - 0.3) === 0 ? 0 : (f(v + 0.3) - f(v - 0.3)) / 0.6);
  let d = Infinity;
  if (!pastRoadEnd(c, z)) d = Math.abs(x - c.x(z)) / slope(c.x, z) - HALF;
  if (e?.kind === 'dead') d = Math.min(d, Math.hypot(x - c.x(e.z), z - e.z) - TURNAROUND_R);
  if (sd && x > sd.x0 && x < sd.x1) d = Math.min(d, Math.abs(z - sd.z(x)) / slope(v => sd.z(v), x) - SIDE_HALF);
  if (e?.kind === 'tee' && sd) {
    const a = Math.abs(x - c.x(z)) - HALF, b = e.dir * (sd.z(x) - z) - SIDE_HALF;
    if (a > 0 && b > 0 && a < CORNER_R && b < CORNER_R) d = Math.min(d, CORNER_R - Math.hypot(CORNER_R - a, CORNER_R - b) > 0 ? Infinity : 0);
  }
  return Math.max(0, d);
}

export interface MoverHit { what: string; x: number; z: number; detail: string }
/** Every place a vehicle passes on its way past the place or to its yard, both lanes, out to `reach` either side of the gate: nothing solid, no water over the surface, no step in the road. */
export function roadMoverHits(w: HomesteadWorld, reach = 150): MoverHit[] {
  const out: MoverHit[] = [], c = w.county, gz = w.access.drive[0][1];
  const p = w.parcel, solid = w as unknown as { onBuilding(x: number, z: number, pad?: number, porch?: boolean): boolean };
  const road = (x: number, z: number): number => (Math.abs(x - c.x(z)) < ROAD_W ? w.countyY(x, z) : w.groundAt(x, z));
  const at = (what: string, x: number, z: number, y: number): void => {
    if (solid.onBuilding(x, z, 0.1, false)) out.push({ what: `${what} through a building`, x, z, detail: '' });
    if (onFarmstead(w.farms, x, z, 0)) out.push({ what: `${what} through a farmyard`, x, z, detail: '' });
    if (w.treeSpecs.some(t => Math.abs(t.x - x) < 0.24 && Math.abs(t.z - z) < 0.24)) out.push({ what: `${what} through a tree`, x, z, detail: '' });
    if (p.openWater(x, z) && y < p.waterLevel(x, z)) out.push({ what: `${what} under water`, x, z, detail: `${(p.waterLevel(x, z) - y).toFixed(2)} deep` });
  };
  for (const o of [-LANE, LANE]) {
    let py: number | null = null;
    for (let z = gz - reach; z <= gz + reach; z += 0.5) {
      if (c.end?.kind === 'dead' && pastRoadEnd(c, z)) { py = null; continue; }
      const [ax, az] = roadAt(c, z - 0.5), [bx, bz] = roadAt(c, z + 0.5), [mx, mz] = roadAt(c, z), n = Math.hypot(bx - ax, bz - az) || 1, x = mx + o * (bz - az) / n, zz = mz - o * (bx - ax) / n, y = road(x, zz);
      at('road', x, zz, y);
      // (inside the terrain's fine core only: farther out the ground's cells are longer than a car and the road rides their facets, BACKLOG "roads147")
      if (py !== null && zz > -20 && zz < PARCEL_SIZE + 20 && Math.abs(y - py) > 0.55) out.push({ what: 'a step in the road', x, z: zz, detail: (y - py).toFixed(2) });
      py = y;
    }
  }
  const t = w.truck, fords = w.plan.structures.filter(q => q.kind === 'ford' || q.kind === 'low_water');
  // (a ford or a low-water slab is driven through water by design; a slab under more than about 2 ft is logged, BACKLOG "roads147")
  const wade = (x: number, z: number): boolean => fords.some(f => w.plan.pts.some(q => q.s > f.s0 - 1.5 && q.s < f.s1 + 1.5 && Math.hypot(q.x - x, q.z - z) < 0.8)) && p.waterLevel(x, z) - t.surfaceAt(x, z) < 0.13;
  for (const leg of t.ways()) for (let i = 1; i < leg.length; i++) {
    const a = leg[i - 1], b = leg[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 0; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (!wade(x, z)) at('truck', x, z, a[2] ?? t.surfaceAt(x, z)); }
  }
  return out;
}

/**
 * Coming in at the mouth of the drive: every step from the road's crown onto the drive, as each mover sees the ground (the traffic and whoever turns in from it on foot, a
 * raid's crew, the delivery truck). `step` is the most any of them drops or climbs over `d` units (a car's wheelbase), `apart` the most two of them stand at different heights on one spot,
 * `bump` the most the pavement of either lane kinks over a car's length anywhere along the front line (a bank standing over the road at the end of a bridge).
 */
export function mouthSteps(w: HomesteadWorld, d = 0.5): { step: number; apart: number; bump: number; bumpAt: number } {
  const c = w.county, line = w.access.drive, [gx, gz] = line[0], way: Array<[number, number]> = [];
  for (let x = c.x(gz) + LANE; x > gx + 0.1; x -= 0.1) way.push([x, gz]);
  for (let i = 1; i < line.length && Math.hypot(line[i][0] - gx, line[i][1] - gz) < 5; i++) { const a = line[i - 1], b = line[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1)); for (let k = 0; k < n; k++) way.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  const eyes: Array<(x: number, z: number) => number> = [(x, z) => (Math.abs(x - c.x(z)) < ROAD_W / 2 ? w.countyY(x, z) : w.groundAt(x, z)), w.roadTopAt, (x, z) => w.truck.surfaceAt(x, z)];
  let step = 0, apart = 0;
  const lag = Math.round(d / 0.1);
  way.forEach(([x, z], i) => {
    const y = eyes.map(f => f(x, z));
    apart = Math.max(apart, Math.max(...y) - Math.min(...y));
    if (i >= lag) { const [px, pz] = way[i - lag]; eyes.forEach((f, k) => { step = Math.max(step, Math.abs(y[k] - f(px, pz))); }); }
  });
  let bump = 0, bumpAt = 0;
  for (let z = w.home.z0; z <= w.home.z1; z += 0.125) for (const o of [-LANE, LANE]) {
    const f = (q: number): number => w.countyY(c.x(q) + o, q), k = Math.abs(f(z + 0.5) - 2 * f(z) + f(z - 0.5));
    if (k > bump) { bump = k; bumpAt = z; }
  }
  return { step, apart, bump, bumpAt };
}

/**
 * Anything planted that stands on a road, a drive or where they meet: a trunk or a low crown (juniper, mesquite, an open-grown fir, a young tree) over the surface, a crown of any
 * height over the turn into the drive, a sage, a willow or a rock. Empty: nothing.
 */
export function plantedOnWays(w: HomesteadWorld): string[] {
  const out: string[] = [], mouths = w.mouths(), at = (x: number, z: number): string => `at (${x.toFixed(1)}, ${z.toFixed(1)})`;
  const nearMouth = (x: number, z: number, r: number): boolean => mouths.some(m => Math.hypot(x - m[0], z - m[1]) < 1 + r);
  for (const t of w.treeSpecs) {
    const r = crownRadius(t);
    if (w.onAccess(t.x, t.z, lowCrown(t) ? r * 0.9 : 0.1)) out.push(`a ${t.kind} on the road ${at(t.x, t.z)}`);
    else if (nearMouth(t.x, t.z, r)) out.push(`a ${t.kind} over the mouth ${at(t.x, t.z)}`);
  }
  for (const c of w.lowCover) if (w.onAccess(c.x, c.z, c.r * 0.9)) out.push(`${c.h === 0.12 ? 'a rock' : 'a shrub'} on the road ${at(c.x, c.z)}`);
  return out;
}

/** The worst gap (u) under a wheel of a 60 ft rig and of a car taking the corner of a T, on the ground as drawn. */
export function teeWheelGap(w: HomesteadWorld, length: number): number {
  const c = w.county, T = c.end!;
  let worst = 0;
  for (let k = -4; k <= 4; k += 0.25) for (const o of [-LANE, LANE]) {
    const z = T.z + k, [ax, az] = roadAt(c, z - 0.5), [bx, bz] = roadAt(c, z + 0.5), [mx, mz] = roadAt(c, z), n = Math.hypot(bx - ax, bz - az) || 1, b = wheelBase(0.31, length);
    worst = Math.max(worst, fitVehiclePose(w.groundAt, mx + o * (bz - az) / n, mz - o * (bx - ax) / n, Math.atan2(bx - ax, bz - az), b.hx, b.hz, 0.5).hover);
  }
  return worst;
}
