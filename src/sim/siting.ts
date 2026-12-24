/**
 * Siting (docs/DECISIONS.md, "Siting the starter compound"): where a compound stands on its ground. Pure, deterministic, cheap.
 *
 * Two layers, in this order:
 *  1. HARD rules, named, each a reason a site is physically wrong (a flood plain, a rock-fall zone under a cliff, the lip of a drop,
 *     no drivable spur from the yard, a solar array or garden in the winter shadow of a hill to the south, a privy uphill of the well).
 *     They sit on top of the kit's own placement rules (`siteProblem`: water, slope, pad clash, parcel edge) and never replace them.
 *  2. A SCORE that only ranks sites that pass: shelter (rock or a rise behind, to the north), flat room for the whole layout, water within
 *     reach, a short level spur from the yard, the sun on the ground, not on the skyline, not in a basin, not at the lot's edge.
 *
 * Units: world units (1 u = 6 m = 20 ft); z grows to the south, so the sun stands at +z and a hill to the north (-z) never shades.
 */
import type { KitPieceDef, SiteQuery } from '../game/buildkit/kit';
import { shadeAt, winterNoonElevation } from './shade';
import type { Rect } from './land';
import { planPad } from './retainPlan';

export type SitingProblem = 'flood_plain' | 'rockfall_zone' | 'drop_edge' | 'no_spur' | 'hill_shade' | 'north_facing' | 'downhill_of_privy' | 'flood_foul' | 'buried_pad' | 'in_basin';

export const SITING_TEXT: Record<SitingProblem, string> = {
  flood_plain: 'Too near the creek or lake: the flood would reach it. Move up the bank, or back from the water',
  rockfall_zone: 'Too close to the foot of a cliff: rock falls there. Set it back from the face',
  drop_edge: 'On the lip of a drop: the ground falls away steeply beside it. Move back from the edge',
  no_spur: 'There is no drivable way in from the yard: a cliff or water crosses it, or it climbs too steeply',
  hill_shade: 'A hill to the south shades it all winter: solar and a garden need the sun. Move it north of the ridge, or onto open ground',
  north_facing: 'This ground faces north and stays cold and shaded: a garden wants a level or south-facing bed',
  downhill_of_privy: 'It would stand downhill of the privy',
  buried_pad: 'The ground rises just behind it: its wall would be buried in the hill with no retaining wall to hold it. Move it onto level ground, or out from the slope',
  flood_foul: 'A flood would reach it and foul the water: a well, a septic field or a privy goes above the flood line (10 ft over the creek or lake) or well back from it',
  in_basin: 'A closed basin where water and cold air pool: move to a rise or the open side',
};
export const SITING_WORDS: Record<SitingProblem, string> = {
  flood_plain: 'on the creek or lake flood plain',
  rockfall_zone: 'under a cliff, in the rock-fall zone',
  drop_edge: 'on the lip of a drop',
  no_spur: 'no drivable way in from the yard',
  hill_shade: 'in the winter shadow of a hill to the south',
  north_facing: 'on a north-facing slope',
  downhill_of_privy: 'downhill of the privy',
  buried_pad: 'dug into the hill with no retaining wall',
  flood_foul: 'in the flood zone, where a flood would foul it',
  in_basin: 'in a closed basin where water and cold air pool',
};

/** A cliff: ground steeper than this (rise over run), as in `lots.CLIFF_SLOPE`. */
export const CLIFF = 0.7;
/** A flat pad: at most this slope, as in `lots.PAD_SLOPE`. */
export const FLAT = 0.12;
/** The creek's flood plain stands less than this above its water line (`terrain.ts` FLOOD_RISE, 3 m). */
export const FLOOD_RISE = 0.5;
/** A drive can climb this much over any 2 u stretch (a rise over run of 0.15: 15 %), and a spur at most this long (u). */
export const SPUR_GRADE = 0.15;
/** Rock-fall: no house within this many units of a cliff base per unit of the face's height, at least `ROCKFALL_MIN`. */
export const ROCKFALL_PER_U = 0.5, ROCKFALL_MIN = 1.6;
/** Winter noon shade that rules out solar and a garden (share of light cut by the hill alone). */
export const HILL_SHADE_MAX = 0.35;

/** The ground of a place sampled on a one-unit lattice and remembered: every question below reads it. */
export class Ground {
  private hm = new Map<number, number>();
  private wm = new Map<number, boolean>();
  readonly q: SiteQuery;
  /** Unit vector toward the south (absent: +z). */
  readonly south: readonly [number, number] | undefined;
  constructor(q: SiteQuery) { this.q = q; this.south = q.south; }
  private k(x: number, z: number): number { return Math.round(x) * 100003 + Math.round(z); }
  h(x: number, z: number): number { const k = this.k(x, z); let v = this.hm.get(k); if (v === undefined) { v = this.q.height(Math.round(x), Math.round(z)); this.hm.set(k, v); } return v; }
  wet(x: number, z: number): boolean { const k = this.k(x, z); let v = this.wm.get(k); if (v === undefined) { v = this.q.water(Math.round(x), Math.round(z)); this.wm.set(k, v); } return v; }
  /** Slope (rise over run) by central differences 1 u apart. */
  slope(x: number, z: number): number {
    // (heights are read at the rounded point, and rounding commutes with a whole-unit step, so the slope of a point is the slope of its rounded point: one answer per cell)
    const k = this.k(x, z); let v = this.sm.get(k);
    if (v === undefined) { const rx = Math.round(x), rz = Math.round(z); v = Math.hypot(this.h(rx + 1, rz) - this.h(rx - 1, rz), this.h(rx, rz + 1) - this.h(rx, rz - 1)) / 2; this.sm.set(k, v); }
    return v;
  }
  private sm = new Map<number, number>();
  /** floodedAt's answers by exact point (x, then z). */
  readonly fm = new Map<number, Map<number, boolean>>();
}

/** How fast the ground climbs toward the south (rise over run, over `d` units each way): over 0 it falls to the north. */
const southRise = (G: Ground, x: number, z: number, d: number): number => {
  const [sx, sz] = G.south ?? [0, 1];
  return (G.h(x + sx * d, z + sz * d) - G.h(x - sx * d, z - sz * d)) / (2 * d);
};

const AZ = 16;
const rays = Array.from({ length: AZ }, (_, i) => { const a = i / AZ * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as const; });

export interface Readout {
  /** Grade across the 3 u around the point. */
  slope: number;
  /** Share (0-1) of the 16 compass rays blocked by rising ground within 15 u (300 ft): 10 degrees above the eaves. Of those to the north, to the south. */
  shelter: number; northBlocked: number; southBlocked: number;
  /** A cliff face 3 to 10 u away on the north half that rises 1 u or more above the point: backed by rock. */
  cliffBack: boolean;
  /** Nearest water in units (Infinity beyond 25), and how far the point stands above it. */
  waterU: number; aboveWaterU: number;
  /** Flat dry ground (1 u cells) within 9 u. */
  flatCells: number;
  /** Units to the lot's nearest edge. */
  edgeU: number;
  /** Height over the mean of the ring at 14 u (+: on a rise, the skyline; -: a bowl). */
  stand: number;
  /** The share of the 16 rays whose ground 12 u out is 0.5 u higher or more: 1 is a closed basin. */
  basin: number;
  /** 0 (north-facing) .. 1 (south-facing): which way the ground falls around the point. */
  southness: number;
  /** The rise to the cliff base rock-fall zone: the tallest face within 12 u and its nearest foot distance. */
  faceU: number; footU: number;
}

/** Nearest water within `reach` u (Infinity beyond it), and how far the point (at height h0) stands above the water's edge there. */
function nearWater(G: Ground, x: number, z: number, h0: number, reach: number): { waterU: number; aboveWaterU: number } {
  let waterU = Infinity, aboveWaterU = Infinity;
  for (let r = 1; r <= reach && waterU === Infinity; r++) {
    for (let a = 0; a < 24; a++) {
      const px = x + Math.cos(a / 24 * Math.PI * 2) * r, pz = z + Math.sin(a / 24 * Math.PI * 2) * r;
      if (G.wet(px, pz)) { waterU = r; aboveWaterU = Math.min(aboveWaterU, h0 - G.h(px, pz)); }
    }
  }
  return { waterU, aboveWaterU };
}

export function readout(G: Ground, home: Rect, x: number, z: number): Readout {
  const h0 = G.h(x, z), eye = h0 + 0.4;
  let blocked = 0, nb = 0, sb = 0, nn = 0, ns = 0, basin = 0, cliffBack = false;
  let faceU = 0, footU = Infinity;
  for (const [ca, sa] of rays) {
    let hit = false;
    for (let r = 1; r <= 15; r++) if (G.h(x + ca * r, z + sa * r) - eye > 0.21 * r) { hit = true; break; }
    const toS = G.south ? ca * G.south[0] + sa * G.south[1] : sa;
    if (toS < -0.3) { nn++; if (hit) nb++; } else if (toS > 0.3) { ns++; if (hit) sb++; }
    if (hit) blocked++;
    if (G.h(x + ca * 12, z + sa * 12) - h0 > 0.5) basin++;
    for (let r = 2; r <= 12; r++) {
      const px = x + ca * r, pz = z + sa * r;
      if (G.slope(px, pz) > CLIFF && G.h(px, pz) > h0 - 0.05) {
        // the face: how far it rises over the next 6 u
        let top = G.h(px, pz); for (let t = 1; t <= 6; t++) top = Math.max(top, G.h(px + ca * t, pz + sa * t));
        const rise = top - h0;
        if (rise > 0.6) { if (r < footU || (r === footU && rise > faceU)) { footU = r; faceU = rise; } else if (rise > faceU && r <= footU + 3) faceU = rise; }
        if (toS < -0.3 && r >= 3 && r <= 10 && rise >= 1) cliffBack = true;
        break;
      }
    }
  }
  const { waterU, aboveWaterU } = nearWater(G, x, z, h0, 25);
  let flat = 0;
  for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
    if (i * i + j * j > 81) continue;
    const px = x + i, pz = z + j;
    if (px < home.x0 + 1 || pz < home.z0 + 1 || px > home.x1 - 1 || pz > home.z1 - 1) continue;
    if (!G.wet(px, pz) && G.slope(px, pz) <= FLAT) flat++;
  }
  let ring = 0; for (const [ca, sa] of rays) ring += G.h(x + ca * 14, z + sa * 14);
  const gz = southRise(G, x, z, 6);
  const hs = [G.h(x - 1.5, z - 1.5), G.h(x + 1.5, z - 1.5), G.h(x - 1.5, z + 1.5), G.h(x + 1.5, z + 1.5), h0];
  return {
    slope: (Math.max(...hs) - Math.min(...hs)) / 3,
    shelter: blocked / AZ, northBlocked: nn ? nb / nn : 0, southBlocked: ns ? sb / ns : 0, cliffBack,
    waterU, aboveWaterU, flatCells: flat,
    edgeU: Math.min(x - home.x0, home.x1 - x, z - home.z0, home.z1 - z),
    stand: h0 - ring / AZ, basin: basin / AZ,
    southness: Math.max(0, Math.min(1, 0.5 - gz * 2.5)),
    faceU, footU,
  };
}

/** The steepest 2 u stretch of the straight spur from the yard to a point (rise over run), and whether water or a cliff lies across it. */
export function spurOf(G: Ground, from: { x: number; z: number }, x: number, z: number): { maxGrade: number; blocked: boolean; lenU: number } {
  const len = Math.hypot(x - from.x, z - from.z), n = Math.max(1, Math.ceil(len / 2));
  let maxGrade = 0, blocked = false;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    const ax = from.x + (x - from.x) * a, az = from.z + (z - from.z) * a, bx = from.x + (x - from.x) * b, bz = from.z + (z - from.z) * b;
    maxGrade = Math.max(maxGrade, Math.abs(G.h(bx, bz) - G.h(ax, az)) / Math.max(0.5, Math.hypot(bx - ax, bz - az)));
    if (G.wet(bx, bz) || G.slope(bx, bz) > CLIFF) blocked = true;
  }
  return { maxGrade, blocked, lenU: len };
}

/** Why a HOME may not stand here (null: sound). `yard` is where the drive ends (the camp's yard). */
export function homeProblem(G: Ground, home: Rect, x: number, z: number, yard: { x: number; z: number } | null, read?: Readout): SitingProblem | null {
  const r = read ?? readout(G, home, x, z);
  if (r.waterU < 5 && r.aboveWaterU < FLOOD_RISE) return 'flood_plain';
  if (r.footU < Infinity && r.footU < Math.max(ROCKFALL_MIN, r.faceU * ROCKFALL_PER_U)) return 'rockfall_zone';
  for (const [ca, sa] of rays) for (let d = 1; d <= 3; d++) if (G.h(x, z) - G.h(x + ca * d, z + sa * d) > 1.5 && G.slope(x + ca * d, z + sa * d) > CLIFF) return 'drop_edge';
  if (r.basin >= 0.85 && r.waterU < 25) return 'in_basin';
  if (yard) { const s = spurOf(G, yard, x, z); if (s.blocked || s.maxGrade > SPUR_GRADE) return 'no_spur'; }
  return null;
}

/** Why a piece that needs the sun (solar, a garden) may not stand here: hill shade at winter noon, or a north-facing slope. */
export function sunProblem(G: Ground, lat: number, x: number, z: number): SitingProblem | null {
  const sh = shadeAt({ ground: (a, b) => G.h(a, b), boxes: [], elevation: winterNoonElevation(lat), south: G.south }, x, z);
  if (sh > HILL_SHADE_MAX) return 'hill_shade';
  const gz = southRise(G, x, z, 2);
  if (gz > 0.06) return 'north_facing';   // the ground climbs to the south: it falls to the north
  return null;
}

/** The sites' score (higher is better). Only meaningful for sites that pass `homeProblem`. */
export function siteScore(r: Readout, yardU: number, spurGrade: number): number {
  // shelter: rock or a rise behind (north), open to the south, a share blocked overall that is neither bare nor a pit
  let s = 12 * r.northBlocked - 10 * r.southBlocked;
  s -= 6 * Math.max(0, r.shelter - 0.6) * 4;
  if (r.cliffBack) s += 7;
  s += 12 * Math.min(1, r.flatCells / 90) - 40 * r.slope;
  if (r.waterU <= 14) s += 5; else if (r.waterU <= 25) s += 2;
  s -= 0.45 * yardU + 40 * Math.max(0, spurGrade - 0.06);
  s += 4 * r.southness;
  s -= 4 * Math.max(0, r.stand - 1);
  s -= 3 * Math.max(0, 8 - r.edgeU);
  s -= 8 * Math.max(0, r.basin - 0.5);
  return s;
}

// ── hand placement ──

const grounds = new WeakMap<SiteQuery, Ground>();
/** The remembered ground of a query (heights and water do not change under a place). */
export const groundOf = (q: SiteQuery): Ground => { let g = grounds.get(q); if (!g) { g = new Ground(q); grounds.set(q, g); } return g; };

const OPEN_GROUND = /^(garden|field|orchard|terrace_|helipad|barnyard|solar_farm|equipment_yard|vehicle_yard|motor_court|dome_|bunker|root_cellar|well_|cistern|septic)/;
const CELL_U = 0.5;
const CLIFF_RISE = 1.2, CLIFF_REACH = 3, CLIFF_SLOPE = 0.7;   // (a little under the gate's 1.5 / 0.8: the search keeps clear of the margin)
/** Does ground climb steeply just uphill of the footprint (rise over 1.5 u within 3 u, at over 0.8)? Measured from the floor the footprint is graded to (its mean height). */
function underCliff(def: KitPieceDef, x: number, z: number, rot: number, q: SiteQuery): boolean {
  // (the footprint without the front, turned by quarter turns; CELL is 1/3 u as in the kit: a type-only import keeps the modules from a cycle)
  const odd = Math.abs(Math.round(rot)) % 2 === 1, hx = (odd ? def.cellsZ : def.cellsX) * CELL_U / 2, hz = (odd ? def.cellsX : def.cellsZ) * CELL_U / 2;
  const r = { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
  let sum = 0, n = 0;
  for (const [px, pz] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1], [x, z]]) { sum += q.height(px, pz); n++; }
  const floor = sum / n;
  for (const m of [1, 2, CLIFF_REACH]) {
    const x0 = r.x0 - m, x1 = r.x1 + m, z0 = r.z0 - m, z1 = r.z1 + m;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, ax = x0 + (x1 - x0) * t, az = z0 + (z1 - z0) * t;
      for (const [px, pz] of [[ax, z0], [ax, z1], [x0, az], [x1, az]]) { const rise = q.height(px, pz) - floor; if (rise > CLIFF_RISE && rise / m > CLIFF_SLOPE) return true; }
    }
  }
  return false;
}

/**
 * Pieces that need the sun's ground in winter (a household's solar), and the garden, which also needs a slope that does not face north. The utility
 * `solar_farm` is not here: it is open ground sited for the year's yield, and on a mountain lot no spot escapes the solstice-noon shadow (docs/review/SITING.md).
 */
const SUN_KINDS = new Set(['solar_array', 'garage_solar', 'lodge_solar']);

/**
 * A pad that is graded flat with no retaining wall (the rise around it stays under the wall threshold at the sides' middles) can still leave a corner
 * with ground over the floor: a wall buried more than 3 ft (the terrain-sense gate's `EDGE_BURY`). Refused here so the piece moves to gentler ground.
 */
function buriedPad(q: SiteQuery, fp: Rect): boolean {
  // (cheap first: the ground around the footprint against its mean level; the pad plan, a costly sample, only when something rises)
  let sum = 0, n = 0;
  for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) { sum += q.height(fp.x0 + (fp.x1 - fp.x0) * a / 2, fp.z0 + (fp.z1 - fp.z0) * b / 2); n++; }
  const y = sum / n, m = 0.06, k = 6, lim = 0.1;   // (a little under the gate's 0.15: the search keeps clear of the margin)
  let rises = false;
  for (let i = 0; i <= k && !rises; i++) {
    const t = i / k, ax = fp.x0 - m + (fp.x1 - fp.x0 + 2 * m) * t, az = fp.z0 - m + (fp.z1 - fp.z0 + 2 * m) * t;
    for (const [px, pz] of [[ax, fp.z0 - m], [ax, fp.z1 + m], [fp.x0 - m, az], [fp.x1 + m, az]]) if (q.height(px, pz) - y > lim) { rises = true; break; }
  }
  if (!rises) return false;
  const plan = planPad(fp, q.height);
  if (plan.runs.length) return false;   // (a retaining wall stands there)
  for (let i = 0; i <= k; i++) {
    const t = i / k, ax = fp.x0 - m + (fp.x1 - fp.x0 + 2 * m) * t, az = fp.z0 - m + (fp.z1 - fp.z0 + 2 * m) * t;
    for (const [px, pz] of [[ax, fp.z0 - m], [ax, fp.z1 + m], [fp.x0 - m, az], [fp.x1 + m, az]]) if (q.height(px, pz) - plan.y > lim) return true;
  }
  return false;
}

/** A well, a septic field and a privy: a flood must not reach them (it fouls the water). They may sit low and near water, above the flood line. */
const WELLISH = /^(well_hand|well_drilled|septic|outhouse)$/;
/** Pieces that stand in or on the water's reach, are towers or are not a standing building of their own: no flood-plain or lip rule. */
const WATER_OR_TOWER = /^(watchtower_|tower_pod|rise_lookout|water_tower|wind_turbine|micro_hydro|pond|reservoir|aquaponics|fire_pit|play_area|porch|helipad|gate_garage)/;
/** Animal pens: a yard of animals does not stand on a flood plain or a lip either (the barnyard is open ground, so it is named). */
const PENS = /^(barnyard|chicken_coop|sheep_barn|barn)$/;

/** (Only water within 5 u counts, so the scan stops at 4 u: the same answer as the whole readout, without its rays, flat-ground and cliff scans.) */
const floodedAt = (G: Ground, x: number, z: number): boolean => {
  // (the planner asks about the same snapped centers for every kit piece and both search passes: one answer per exact point)
  let row = G.fm.get(x); if (!row) { row = new Map(); G.fm.set(x, row); }
  let v = row.get(z);
  if (v === undefined) { const r = nearWater(G, x, z, G.h(x, z), 4); v = r.waterU < 5 && r.aboveWaterU < FLOOD_RISE; row.set(z, v); }
  return v;
};
/** The lip of a drop within `reach` u (20 ft each) of the point: a dwelling keeps 60 ft back, a shed or a pen 40 ft. */
const lipAt = (G: Ground, x: number, z: number, reach = 3): boolean => { for (const [ca, sa] of rays) for (let d = 1; d <= reach; d++) if (G.h(x, z) - G.h(x + ca * d, z + sa * d) > 1.5 && G.slope(x + ca * d, z + sa * d) > CLIFF) return true; return false; };

/**
 * The physical rules, as the kit asks them of a hand placement (`placementProblem`), by kind of piece:
 *  - a dwelling: not on a flood plain, under a cliff, in the rock-fall zone or on the lip of a drop;
 *  - any other standing building (barn, shed, garage, workshop, pen, greenhouse, ...): not under a cliff, on a flood plain or on a lip;
 *  - a well, septic field or privy: above the flood line (low ground near water is fine, a flood zone that would foul it is not);
 *  - solar and a garden: not in a hill's winter shadow; a garden not on a north-facing slope.
 * Open ground (fields, orchards, yards, the barnyard's own cliff rule, cellars, bunkers) may lie where it likes. Cheap: the ground is remembered per
 * query. The drive's spur is not asked here (a hand placement has no yard to measure from); the starter proposal asks it.
 */
export function physicalProblem(def: KitPieceDef, x: number, z: number, q: SiteQuery, rot = 0, fpFront?: Rect): SitingProblem | null {
  if (WELLISH.test(def.id)) {
    if (floodedAt(groundOf(q), x, z)) return 'flood_foul';
    // (a privy is a small building, not open ground: it keeps the cliff rule the terrain-sense gate asks of it; wells and septic fields lie where they like)
    return def.id === 'outhouse' && underCliff(def, x, z, rot, q) ? 'rockfall_zone' : null;
  }
  if (def.level === 'underground' || def.level === 'cover' || def.level === 'both' || def.waterside) return null;
  // nothing stands under a cliff (the terrain-sense gate's rule, src/game/audit/terrainSense.ts): ground that climbs more than 30 ft within 60 ft of the
  // footprint at over 80 percent. Open ground (a garden, a field, a yard) is not a building and may lie at a cliff's foot.
  if (!OPEN_GROUND.test(def.id) && underCliff(def, x, z, rot, q)) return 'rockfall_zone';
  const dwelling = (def.sleeps ?? 0) > 0, sun = SUN_KINDS.has(def.id) || def.id === 'garden';
  // (a solar array stands on posts and is cheap: it keeps only the shade rule and the cliff rule, not the flood-plain and lip rules)
  const building = dwelling || (!OPEN_GROUND.test(def.id) && !WATER_OR_TOWER.test(def.id) && !SUN_KINDS.has(def.id)) || PENS.test(def.id);
  if (!building && !sun) return null;
  const G = groundOf(q);
  if (building) {
    if (floodedAt(G, x, z)) return 'flood_plain';
    if (dwelling) {
      const r = readout(G, { x0: -1e9, z0: -1e9, x1: 1e9, z1: 1e9 }, x, z);
      if (r.footU < Infinity && r.footU < Math.max(ROCKFALL_MIN, r.faceU * ROCKFALL_PER_U)) return 'rockfall_zone';
    }
    if (lipAt(G, x, z, dwelling ? 3 : 2)) return 'drop_edge';
    if (fpFront && buriedPad(q, fpFront)) return 'buried_pad';
  }
  if (sun) {
    const p = sunProblem(G, q.lat ?? 40, x, z);
    if (p === 'hill_shade' || (p === 'north_facing' && def.id === 'garden')) return p;
    // an array is long: a hill that shades the far end of it by more than a twentieth of the winter noon light spoils it (the gate reads the whole rectangle)
    if (def.id !== 'garden') {
      const odd = Math.abs(Math.round(rot)) % 2 === 1, hx = (odd ? def.cellsZ : def.cellsX) * CELL_U / 2, hz = (odd ? def.cellsX : def.cellsZ) * CELL_U / 2;
      const sc = { ground: q.height, boxes: [], elevation: winterNoonElevation(q.lat ?? 40), south: q.south };
      let sum = 0, n = 0;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { sum += shadeAt(sc, x - hx + 2 * hx * (a + 0.5) / 3, z - hz + 2 * hz * (b + 0.5) / 3); n++; }
      if (sum / n > 0.05) return 'hill_shade';
    }
  }
  return null;
}

/** A straight run of wall or fence: the deepest the ground dips under the line between its ends (u; 0.6 u is 12 ft). Over this the posts hang. */
export function runDip(h: (x: number, z: number) => number, a: readonly [number, number], b: readonly [number, number]): number {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / 0.5)), ha = h(a[0], a[1]), hb = h(b[0], b[1]);
  let d = 0;
  for (let i = 1; i < k; i++) { const t = i / k; d = Math.max(d, ha + (hb - ha) * t - h(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); }
  return d;
}
export const GULLY_DIP = 0.6;
/** The note a hand-laid wall or fence line shows when a straight segment spans a gully deeper than 12 ft (null: it follows the ground). */
export function gullyNote(h: (x: number, z: number) => number, pts: ReadonlyArray<readonly [number, number]>): string | null {
  let worst = 0;
  for (let i = 0; i + 1 < pts.length; i++) worst = Math.max(worst, runDip(h, pts[i], pts[i + 1]));
  return worst > GULLY_DIP ? `Note: the line spans a gully ${Math.round(worst * 20)} ft deep. The posts would hang over it: put a corner on each side, or follow the ground` : null;
}

export type GroundNote = { kind: 'good' | 'exposed' | 'shaded'; text: string };
/** The short readout shown while placing, beside the refusal text (only when nothing refuses it): good ground, exposed (on a rise, open to the wind) or shaded in winter. */
export function groundNote(x: number, z: number, q: SiteQuery): GroundNote {
  const G = groundOf(q);
  const sh = shadeAt({ ground: (a, b) => G.h(a, b), boxes: [], elevation: winterNoonElevation(q.lat ?? 40), south: q.south }, x, z);
  const gz = southRise(G, x, z, 2);
  if (sh > HILL_SHADE_MAX * 0.5 || gz > 0.06) return { kind: 'shaded', text: 'Shaded: a hill or a north-facing slope keeps the winter sun off it' };
  const r = readout(G, { x0: -1e9, z0: -1e9, x1: 1e9, z1: 1e9 }, x, z);
  if (r.stand > 1.2 || r.basin >= 0.6) return { kind: 'exposed', text: r.stand > 1.2 ? 'Exposed: on a rise, open to the wind' : 'Exposed: in a hollow where water and cold air pool' };
  return { kind: 'good', text: 'Good ground' };
}
