/**
 * Shade at noon on the winter solstice (GDS §6 sun overlay; docs/GDS_AUDIT.md Q4). The sun is lowest and due south, so a shadow falls
 * straight north and is as long as it ever gets: what is shaded then is shaded all winter, which is what decides a solar array's
 * worst month and the one garden bed that never thaws. Pure (tested). The world is x east, z south, 1 unit = 6 m.
 *
 *   - hills: the ground itself (a ridge south of a point shades it when it rises above the sun's line);
 *   - buildings and walls: a box of its height;
 *   - trees: a crown box. A conifer holds its needles, a broadleaf is bare (it still casts a thin shadow: `BARE_LEAF`).
 */
import type { RegionId } from './regions';

/** Degrees north, near the middle of each region's homestead country. */
export const REGION_LAT: Record<RegionId, number> = {
  mountain_west: 44, appalachia: 37, desert: 34, north_woods: 46.5, plains: 40, pnw: 46, upper_midwest: 44.5,
  new_england: 43.5, ozarks: 37, hill_country: 30.3, rust_belt: 41,
};
export const SOLSTICE_TILT = 23.44;
/** How much of a bare broadleaf crown's light is cut at midwinter (twigs and trunk). */
export const BARE_LEAF = 0.3;
/** At or above this fraction of a patch in shade at noon, call it "shaded" in words. */
export const SHADED = 0.5;

/** Sun height above the horizon at noon on the winter solstice, degrees. */
export function winterNoonElevation(latDeg: number): number { return Math.max(1, 90 - latDeg - SOLSTICE_TILT); }

export interface ShadeBox {
  /** Footprint, world units. */
  x0: number; x1: number; z0: number; z1: number;
  /** Top, in world height (ground at the foot + its height). */
  top: number;
  /** 1 = solid; a bare tree is `BARE_LEAF`. */
  opacity: number;
  kind: 'building' | 'tree';
}

export interface ShadeTree { x: number; y: number; z: number; kind: 'conifer' | 'broad' | 'oval' | 'longleaf' | 'juniper' | 'mesquite' | 'paloverde' | 'saguaro'; scale: number; sy: number }

/** Tree crown as a box: half-width and top (world units, 1 u = 20 ft: a mature conifer is ~2.3 u = 46 ft). Desert trees are low and open. */
export function treeBox(t: ShadeTree): ShadeBox {
  const conifer = t.kind === 'conifer' || t.kind === 'longleaf';
  const desert = DESERT_SHADE[t.kind as string];
  const h = (desert ? desert.h : conifer ? 2.3 : 1.9) * t.scale * t.sy, r = (desert ? desert.r : conifer ? 0.3 : 0.55) * t.scale;
  return { x0: t.x - r, x1: t.x + r, z0: t.z - r, z1: t.z + r, top: t.y + h, opacity: desert ? desert.opacity : conifer ? 1 : BARE_LEAF, kind: 'tree' };
}

/** Desert trees: height and crown half-width at scale 1 (a saguaro is a thin column, a mesquite a wide airy crown). */
const DESERT_SHADE: Record<string, { h: number; r: number; opacity: number }> = {
  juniper: { h: 0.9, r: 0.5, opacity: 1 },
  mesquite: { h: 1.0, r: 0.8, opacity: 0.55 },
  paloverde: { h: 0.95, r: 0.6, opacity: 0.5 },
  saguaro: { h: 1.6, r: 0.12, opacity: 1 },
};

/** How tall a kind of building stands, world units (storeys 0.6-0.7 u, a roof on top; panels tilted; underground nothing). */
export function buildingHeight(kind: string, category?: string): number {
  if (/^dome_/.test(kind)) return 0;   // glazed or low: a dome throws no shade box (its own shell is drawn; what stands under it is judged on its own)
  if (/^bunker_|root_cellar|escape_tunnel|underground|^well|septic|cistern_buried/.test(kind)) return 0;
  if (/tower|lookout/.test(kind)) return 2.2;
  if (kind === 'solar_array') return 0.35;
  if (/greenhouse|polytunnel|high_tunnel/.test(kind)) return 0.45;
  if (/garden|field|orchard|pond|moat/.test(kind)) return 0;
  if (kind === 'fire_pit') return 0;
  if (kind === 'play_area') return 0.45;
  if (kind === 'porch') return 0.5;
  if (category === 'home') return 1.25;
  if (category === 'work' || category === 'food') return 0.9;
  if (category === 'power') return 0.6;
  if (category === 'water' || category === 'sanitation') return 0.5;
  return 0.8;
}

export interface ShadeScene {
  /** Natural plus graded ground height. */
  ground: (x: number, z: number) => number;
  boxes: readonly ShadeBox[];
  /** Sun elevation, degrees. */
  elevation: number;
  /** Let the ground itself cast shade (default yes). */
  hills?: boolean;
  /** Unit vector toward the south on this place (sim/compass.ts); absent: +z. */
  south?: readonly [number, number];
}

/** Fraction of light cut at a point (0 lit .. 1 dark) by the hill and the boxes. `skip` ignores boxes the point stands under (its own building). */
/** A box in the axes of the sun (x across the light, z toward the south): the sides stay square, since a place faces one of the four quarters. */
function facingBox(b: ShadeBox, sx: number, sz: number): ShadeBox {
  const p0 = b.x0 * sz - b.z0 * sx, p1 = b.x1 * sz - b.z1 * sx, t0 = b.x0 * sx + b.z0 * sz, t1 = b.x1 * sx + b.z1 * sz;
  return { ...b, x0: Math.min(p0, p1), x1: Math.max(p0, p1), z0: Math.min(t0, t1), z1: Math.max(t0, t1) };
}

export function shadeAt(sc: ShadeScene, x0: number, z0: number, index?: BoxIndex, skip?: (b: ShadeBox) => boolean): number {
  let x = x0, z = z0;
  const tan = Math.tan(sc.elevation * Math.PI / 180), gy = sc.ground(x, z);
  let lit = 1;
  const sx = sc.south ? sc.south[0] : 0, sz = sc.south ? sc.south[1] : 1;
  // hills: march south until the sun's line is above any possible ridge
  for (let d = 0.5, miss = 0; sc.hills !== false && d < 60; d += 0.5) {
    const rise = (sc.south ? sc.ground(x + sx * d, z + sz * d) : sc.ground(x, z + d)) - gy;
    if (rise > d * tan + 0.02) { lit = 0; break; }
    if (rise < d * tan - 6) { if (++miss > 8) break; } else miss = 0;
  }
  if (lit === 0) return 1;
  for (const q of (index ? index.near(sc.south ? x * sz - z * sx : x) : sc.boxes)) {
    const b = sc.south ? facingBox(q, sx, sz) : q;
    if (sc.south) { const p = x0 * sz - z0 * sx, t = x0 * sx + z0 * sz; x = p; z = t; }
    if (x < b.x0 || x > b.x1 || z > b.z1) continue;
    const reach = (b.top - gy) / tan;           // how far north of the box's south face its shadow runs
    if (reach <= 0) continue;
    if (z < b.z0 - reach) continue;
    if (z >= b.z0 && z <= b.z1 && b.kind === 'building') continue;   // under the roof itself: not "in shade", it is the building
    if (skip?.(q)) continue;
    lit *= 1 - b.opacity;
    if (lit < 0.02) return 1;
  }
  return 1 - lit;
}

/** Boxes bucketed by x column, so a grid pass does not test every tree for every cell. */
export class BoxIndex {
  private readonly _cols = new Map<number, ShadeBox[]>();
  private readonly _cell: number;
  constructor(boxes0: readonly ShadeBox[], cell = 2, south?: readonly [number, number]) {
    const boxes = south ? boxes0.map(b => ({ b, f: facingBox(b, south[0], south[1]) })) : boxes0.map(b => ({ b, f: b }));
    this._cell = cell; const _cell = cell;
    for (const { b, f } of boxes) for (let c = Math.floor(f.x0 / _cell); c <= Math.floor(f.x1 / _cell); c++) { let a = this._cols.get(c); if (!a) this._cols.set(c, a = []); a.push(b); }
  }
  near(x: number): readonly ShadeBox[] { return this._cols.get(Math.floor(x / this._cell)) ?? []; }
}

export interface ShadeGrid { nx: number; nz: number; x0: number; z0: number; step: number; shade: Float32Array }

/** The shade of every cell of a terrain grid (cell centers). */
export function shadeGrid(sc: ShadeScene, grid: { nx: number; nz: number; x0: number; z0: number; step: number }): ShadeGrid {
  const idx = new BoxIndex(sc.boxes, 2, sc.south), shade = new Float32Array(grid.nx * grid.nz);
  for (let j = 0; j < grid.nz; j++) for (let i = 0; i < grid.nx; i++) shade[j * grid.nx + i] = shadeAt(sc, grid.x0 + i * grid.step, grid.z0 + j * grid.step, idx);
  return { ...grid, shade };
}

export interface SiteShade { id: string; kind: string; x: number; z: number; pct: number; by: 'hill' | 'trees' | 'buildings' | null }

/** Share of a rectangle in shade (a 5 x 5 sample), and what mostly causes it. Its own building (when it is one) casts nothing on itself. */
export function rectShade(sc: ShadeScene, r: { x0: number; x1: number; z0: number; z1: number }, own?: ShadeBox): { pct: number; by: SiteShade['by'] } {
  const idx = new BoxIndex(sc.boxes, 2, sc.south);
  let sum = 0, n = 0; const by = { hill: 0, trees: 0, buildings: 0 };
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
    const x = r.x0 + (r.x1 - r.x0) * (a + 0.5) / 5, z = r.z0 + (r.z1 - r.z0) * (b + 0.5) / 5;
    const s = shadeAt(sc, x, z, idx, bx => bx === own); sum += s; n++;
    if (s > 0.05) {
      const noHill = shadeAt({ ...sc, hills: false }, x, z, idx, bx => bx === own);
      if (noHill < s - 0.05) by.hill++;
      else { const bld = shadeAt({ ...sc, boxes: sc.boxes.filter(q => q.kind === 'building') }, x, z, undefined, bx => bx === own); if (bld >= s - 0.05) by.buildings++; else by.trees++; }
    }
  }
  const pct = Math.round(100 * sum / n);
  const top = (Object.entries(by) as Array<['hill' | 'trees' | 'buildings', number]>).sort((p, q) => q[1] - p[1])[0];
  return { pct, by: pct >= 5 && top[1] > 0 ? top[0] : null };
}

export const SHADE_WORDS: Record<NonNullable<SiteShade['by']>, string> = { hill: 'the hill to the south', trees: 'trees to the south', buildings: 'a building to the south' };

/** One line for a solar array or a bed: "Solar array: 62% shaded at noon on Dec 21 by trees to the south". */
export function shadeLine(name: string, s: { pct: number; by: SiteShade['by'] }): string {
  if (s.pct < 5) return `${name}: full sun at noon on Dec 21`;
  return `${name}: ${s.pct}% shaded at noon on Dec 21${s.by ? ` by ${SHADE_WORDS[s.by]}` : ''}`;
}
