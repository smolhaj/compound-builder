/**
 * The farmland round the place (docs/layout/regions139.md). The terrain shader draws each region's own fields
 * (section lines and center pivots on the Plains, stone-walled hay in New England, contour strips of dairy country)
 * but the field mask stayed off within about 600 ft of the lot, so every place stood in the same bare meadow. This gives
 * the mask up to the line fence and the far side of the county road. Drawing only: the sim, the trees and the ground
 * never read it. Pure (tested).
 */
import { creekDist, creekU } from '../../sim/creekLine';
import type { RegionId } from '../../sim/regions';
import { PARCEL_SIZE, type ParcelTerrain } from '../parcel/parcelTerrain';
import { pastRoadEnd, sideRoadDist, type CountyRoad } from './countyRoad';

/** How much of the open land round the place is farmed: [strength of the fields, share of the land in them]. Regions left out are range, bog or timber. */
export const NEAR_FARM: Partial<Record<RegionId, readonly [number, number]>> = {
  plains: [1, 1], upper_midwest: [1, 0.95], rust_belt: [0.95, 0.75], new_england: [1, 0.85], mountain_west: [0.95, 0.6],
  ozarks: [0.85, 0.6], appalachia: [1, 0.85], hill_country: [0.9, 0.35], pnw: [1, 0.55],
};
/** Regions whose fields lie on the square survey (TerrainRenderer's `plss`). */
const SQUARE = new Set<RegionId>(['plains', 'upper_midwest', 'mountain_west']);
/** Fields give way to the regional landscape's own mask between these distances from the forty. */
const FAR0 = 220, FAR1 = 340;

const sst = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
type Rect = { x0: number; z0: number; x1: number; z1: number };
export interface FarmCtx { parcel: ParcelTerrain; county: CountyRoad; home: Rect; /** Land the family has bought: it stops being somebody's crop. */ owned: readonly Rect[]; farms: ReadonlyArray<{ x: number; z: number }>; noise: (x: number, z: number, seed: number) => number }

/** The farmland share (0-1) at (x, z) near the place, where the land's own cover is `forest`. */
export function nearFarmland(c: FarmCtx, x: number, z: number, forest: number): number {
  const p = c.parcel, k = NEAR_FARM[p.regionId];
  if (!k || p.lot) return 0;   // (a lot archetype's own relief runs on past its line: on its slopes the fields broke up into blotches)
  const out = Math.max(-x, x - PARCEL_SIZE, -z, z - PARCEL_SIZE, 0);
  if (out > FAR1) return 0;
  const inRect = (r: Rect, m: number) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
  if (inRect(c.home, 1.4) || c.owned.some(r => inRect(r, 0.6))) return 0;
  const rx = x - c.county.x(z);
  // (the lot lines run to the road: nothing is sown on the verge)
  if (Math.abs(rx) < 1.7 && !pastRoadEnd(c.county, z, 3)) return 0;
  if (rx < 0 && x > c.home.x1 - 1 && z > c.home.z0 - 1.4 && z < c.home.z1 + 1.4) return 0;   // (nor on the strip between the place and the road)
  const sd = c.county.side;
  if (sideRoadDist(sd, x, z) < 1.6) return 0;
  if (sd && !c.county.end && x > c.home.x0 - 1.4 && x < c.home.x1 + 4) {   // (nor on the strip between a corner lot and its second road)
    const zs = sd.z(x), edge = zs < c.home.z0 ? c.home.z0 : c.home.z1;
    if (Math.abs(zs - edge) < 8 && (z - zs) * (z - edge) <= 0) return 0;
  }
  if (p.hasStream && p.creekHome && creekDist(p.creek, x, z) < 5 && creekU(p.creek, x, z) < PARCEL_SIZE / 2 + 80) return 0;   // (past there the water has sunk away: HomesteadWorld._water)
  if (p.pondOff(x, z) < 1.5) return 0;
  let f = k[0] * (1 - sst(0.18, 0.4, forest)) * (1 - sst(FAR0, FAR1, out));
  if (f <= 0) return 0;
  // some of it lies in rough grass: whole quarters of the survey, or patches a couple of fields across where the fields are not square
  if (k[1] < 1 && SQUARE.has(p.regionId)) {
    const g = surveyGrid(c, p.seed), qx = Math.floor((x - g.origin[0]) / QUARTER), qz = Math.floor((z - g.origin[1]) / QUARTER);
    const s = Math.sin(qx * 12.99 + qz * 78.23 + p.seed % 89) * 43758.55;
    if (!(qx === g.pivot[0] && qz === g.pivot[1]) && s - Math.floor(s) > k[1]) return 0;
  } else if (k[1] < 1) f *= sst(k[1] + 0.06, k[1] - 0.06, 0.5 + 0.9 * (c.noise(x * 0.011 + 3, z * 0.011 - 5, 139 + p.seed % 97) - 0.5) * 2 * 0.62);
  for (const q of c.farms) { const d = Math.max(Math.abs(x - q.x), Math.abs(z - q.z)); if (d < 13) f *= sst(9, 13, d); }
  return f;
}

/** Side of a survey quarter in the terrain shader (units: half a mile less a little). */
export const QUARTER = 135;
/**
 * Where the survey grid's lines run and which quarters matter: the section line on the county road, the other on the lot's
 * own corner (or its second road), and the numbers of the home quarter (never under a pivot) and of one across the road (always, where pivots are).
 */
export function surveyGrid(c: Pick<FarmCtx, 'county' | 'home'>, seed: number): { origin: [number, number]; home: [number, number]; pivot: [number, number] } {
  const sd = c.county.side, x0 = c.county.x(PARCEL_SIZE / 2);
  const zl = sd && !c.county.end && sd.x0 < 0 ? sd.z(PARCEL_SIZE / 2) : c.home.z0 - 0.7;
  // the quarter's hash is its number, so two places with the same numbers would have the same fields: count from a corner of the county picked by the seed
  const a = 3 + seed % 17, b = 3 + Math.floor(seed / 17) % 19;
  const zc = (c.home.z0 + c.home.z1) / 2;
  const row = b + Math.floor((zc - zl) / QUARTER);
  return { origin: [x0 - a * QUARTER, zl - b * QUARTER], home: [a - 1, row], pivot: [a, row] };
}
