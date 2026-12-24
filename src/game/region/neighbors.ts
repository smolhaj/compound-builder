/**
 * neighbors — the farms around the homestead (GDS §5.5: neighbors with
 * history; for now just their farmsteads on the land). Seeded per parcel:
 * a few Cache Valley / Gallatin Valley style farms on the plain east and
 * south of the parcel, on gentle ground clear of the creek and the reservoir.
 */
import { creekDist, creekY } from '../../sim/creekLine';
import type { Farmstead } from '../../engine/world/houses/farmstead';
import { sideRoadDist, type SideRoad } from './countyRoad';
import { PARCEL_SIZE, type ParcelTerrain } from '../parcel/parcelTerrain';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A farmstead's yard is about 9 u (180 ft) across each way; with the road's half width and a verge the yard keeps this far from the county road's center line. */
export const FARM_ROAD_CLEAR = 14;

/** Open water at (x, z): the lake, or the creek's own channel (a low pocket of the ground below the creek's level is a dip, not water: the same rule as the stray-things audit). */
export function openWater(t: ParcelTerrain, x: number, z: number): boolean {
  return t.isCreek(x, z) && (t.lakeY !== null || (creekY(t.creek, x, z) > -40 && creekDist(t.creek, x, z) < t.creek.halfWidth + 0.6));
}

/**
 * `road` is the county road's center line x at a given z. A farmstead is never sited with its yard on that road or on open water (Overlap 102: some seeds put a
 * neighbor's barn on the county road, or a yard in the lake or the creek's flood channel).
 */
export function planNeighbors(t: ParcelTerrain, count = 3, road?: (z: number) => number, side?: SideRoad | null): Farmstead[] {
  const rnd = mulberry32(t.seed * 31 + 5);
  const out: Farmstead[] = [];
  const c = PARCEL_SIZE / 2;
  const wy = t.region.waterY ?? -Infinity;
  for (let tries = 0; tries < 400 && out.length < count; tries++) {
    // mostly east / south-east / north-east on the plain (the range is west)
    const a = (rnd() - 0.5) * Math.PI * 1.4;
    const d = 70 + rnd() * 150;
    const x = c + Math.cos(a) * d, z = c + Math.sin(a) * d;
    if (Math.max(Math.abs(x - c), Math.abs(z - c)) < c + 22) continue;   // off the parcel and its trees
    if (out.some(f => Math.hypot(f.x - x, f.z - z) < 60)) continue;
    // a level yard, dry, away from the creek
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[-9, -9], [9, -9], [-9, 9], [9, 9], [0, 0]]) {
      const h = t.height(x + dx, z + dz);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (hi - lo > 1.2 || lo < wy + 0.6) continue;
    if (creekDist(t.creek, x, z) < 16) continue;
    if (road && [-11, 0, 11].some(dz => Math.abs(x - road(z + dz)) < FARM_ROAD_CLEAR)) continue;
    if (side && [-11, 0, 11].some(dx => sideRoadDist(side, x + dx, z) < FARM_ROAD_CLEAR)) continue;
    if ([[-11, -11], [11, -11], [-11, 11], [11, 11], [0, 0], [0, 11], [0, -11], [11, 0], [-11, 0]].some(([dx, dz]) => openWater(t, x + dx, z + dz))) continue;
    const rot = Math.floor(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.1;
    out.push({ x, z, rot, big: rnd() < 0.35 });
  }
  return out;
}
