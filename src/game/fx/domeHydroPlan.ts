/**
 * The arcology's in-dome hydroponic bay (pure; drawn by `domeHydro.ts`): a grow hall pad on the dome floor with tiered grow racks (four trays high, LED strips under every shelf), a
 * nutrient tank skid with feed and drain pipes, raised planters and a harvest cart. The sim says a standing arcology feeds everyone under it (`sim/domeShelter.ts`, `sim/dome/live.ts`);
 * this is the food you can see growing. It is found a free patch on the floor after every path, bench, crate, sign, planter and lamp is set, and keeps clear of buildings, the plant
 * machinery, the control block and the vehicle lane; a dome with no room shows none. SCALE v2: 1 unit = 20 ft, a person 0.28 tall, a rack 0.41 (about 8 ft), an aisle 0.22 (4.4 ft).
 *
 * Block frame: `u` along the rows (long axis, toward +u the tanks), `v` across them; the block's centre is (x, z) and `rot` turns it like every piece of the floor dressing
 * (local +u is (cos rot, -sin rot), +v is (sin rot, cos rot) in the dome's frame, x = rho sin a, z = rho cos a).
 */
export type CropKind = 'leaf' | 'herb' | 'berry';
export interface HydroRack { u: number; v: number; len: number; kind: CropKind }
export interface HydroPlan {
  x: number; z: number; rot: number;
  /** Half extents of the pad (the walkable grow hall floor) in the block frame. */
  hx: number; hz: number;
  racks: HydroRack[];
  /** The tanks on the nutrient skid, the skid itself (center u, half u, half v), the feed / drain headers' u and the pump. */
  tanks: Array<{ u: number; v: number }>;
  skid: { u: number; hu: number; hv: number };
  header: { feedU: number; drainU: number; v0: number; v1: number };
  /** Raised planters at the head of the rows and the harvest cart parked in the first aisle. */
  planters: Array<{ u: number; v: number; kind: 'tomato' | 'pepper' | 'cucumber' }>;
  cart: { u: number; v: number; rot: number };
  /** Pools of grow-light spill on the floor (tinted by the renderer). */
  glows: Array<{ x: number; z: number; r: number; tint: 'grow' }>;
}

export const HYDRO = {
  /** Rack length, depth (2.4 ft), row pitch (aisle 0.22 between racks), shelves, shelf pitch and the rack's height. */
  LEN: 1.0, DEPTH: 0.12, PITCH: 0.34, TIERS: 4, SHELF0: 0.04, SHELF_PITCH: 0.09, HEIGHT: 0.408,
  /** Where the racks stand along u, and the planters', feed header's, drain header's and tank skid's u. */
  RACK_U: -0.2, PLANTER_U: -0.9, FEED_U: 0.4, DRAIN_U: 0.45, SKID_U: 0.66,
  HX: 1.02, MARGIN: 0.13,
} as const;

/** The block frame's point (u, v) in the dome's frame. */
export function hydroPoint(h: Pick<HydroPlan, 'x' | 'z' | 'rot'>, u: number, v: number): [number, number] {
  const c = Math.cos(h.rot), s = Math.sin(h.rot);
  return [h.x + u * c + v * s, h.z - u * s + v * c];
}

/** The pad's half depth for `rows` rows. */
export const hydroHalfDepth = (rows: number): number => ((rows - 1) * HYDRO.PITCH + HYDRO.DEPTH) / 2 + HYDRO.MARGIN;

const KINDS: CropKind[] = ['leaf', 'herb', 'berry'];
const PLANTERS: Array<'tomato' | 'pepper' | 'cucumber'> = ['tomato', 'pepper', 'cucumber', 'tomato'];

/** The block's layout for `rows` rows at the centre (x, z) turned by `rot`. */
export function hydroLayout(x: number, z: number, rot: number, rows: number, seed = 1): HydroPlan {
  const hz = hydroHalfDepth(rows), rowV = (i: number): number => (i - (rows - 1) / 2) * HYDRO.PITCH;
  const racks: HydroRack[] = Array.from({ length: rows }, (_, i) => ({ u: HYDRO.RACK_U, v: rowV(i), len: HYDRO.LEN, kind: KINDS[(i + (seed & 3)) % 3] }));
  const tv = Math.min(0.2, hz - 0.14);
  const h: HydroPlan = {
    x, z, rot, hx: HYDRO.HX, hz, racks,
    tanks: [{ u: HYDRO.SKID_U, v: -tv }, { u: HYDRO.SKID_U, v: tv }],
    skid: { u: HYDRO.SKID_U, hu: 0.17, hv: Math.min(hz - 0.04, tv + 0.12) },
    header: { feedU: HYDRO.FEED_U, drainU: HYDRO.DRAIN_U, v0: -(hz - 0.1), v1: hz - 0.1 },
    planters: racks.map((r, i) => ({ u: HYDRO.PLANTER_U, v: r.v, kind: PLANTERS[(i + (seed & 3)) % PLANTERS.length] })),
    cart: { u: -0.58, v: rows % 2 ? rowV(0) + HYDRO.PITCH / 2 : 0, rot: 0.07 },
    glows: [],
  };
  // the grow light spills down the aisles between the racks as a run of overlapping soft pools (not one big disc over the whole pad, which washed the floor out); the outer sides keep only the planters' lamps
  for (let a = 1; a < rows; a++) {
    const av = (a - rows / 2) * HYDRO.PITCH;
    for (let k = 0; k < 6; k++) { const [gx, gz] = hydroPoint(h, -0.68 + k * 0.2, av); h.glows.push({ x: gx, z: gz, r: 0.3, tint: 'grow' }); }
  }
  if (rows < 2) { const [gx, gz] = hydroPoint(h, -0.2, 0); h.glows.push({ x: gx, z: gz, r: 0.6, tint: 'grow' }); }
  return h;
}

/** Sample points over the block's footprint (the pad and a margin), in the dome's frame. */
export function hydroFootprint(h: Pick<HydroPlan, 'x' | 'z' | 'rot' | 'hx' | 'hz'>, step = 0.16, pad = 0.06): Array<[number, number]> {
  const out: Array<[number, number]> = [], a = h.hx + pad, b = h.hz + pad, nu = Math.ceil(2 * a / step), nv = Math.ceil(2 * b / step);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push(hydroPoint(h, -a + 2 * a * i / nu, -b + 2 * b * j / nv));
  return out;
}

/**
 * Find the block a free patch of floor. `ok(x, z)` says whether a point of the floor is clear (buildings, plant, lanes, paths and the rest of the dressing). The patch is searched ring by
 * ring from the dome's middle third outward, the long axis along the tangent, taking four rows if they fit, else three, else two; the start angle follows `seed` so domes differ.
 */
export function hydroPlan(r: number, ok: (x: number, z: number) => boolean, seed = 1): HydroPlan | null {
  const a0 = (seed * 2.399963) % (Math.PI * 2), steps = 36;
  for (const rows of [4, 3, 2]) for (const f of [0.7, 0.62, 0.78, 0.5, 0.86]) for (let k = 0; k < steps; k++) {
    const a = a0 + k * Math.PI * 2 / steps, x = Math.sin(a) * r * f, z = Math.cos(a) * r * f, h = hydroLayout(x, z, a, rows, seed);
    if (hydroFootprint(h).every(([px, pz]) => Math.hypot(px, pz) < r * 0.9 && ok(px, pz))) return h;
  }
  return null;
}
