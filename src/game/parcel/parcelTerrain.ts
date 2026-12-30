/**
 * parcelTerrain — the seeded Mountain West homestead parcel (40 acres,
 * docs/DECISIONS.md) set into UE's regional landscape.
 *
 * The parcel follows UE's 'benches' relief (old Lake Bonneville shorelines):
 * flat benches stepping up westward toward the range, joined by short steep
 * risers. A creek leaves the range and crosses the parcel west → east in a
 * small incised channel with a floodplain; timber (ponderosa / Douglas fir)
 * holds the upper bench, cottonwoods line the creek.
 *
 * Outside the parcel the regional field (RegionalField 'mountain') takes
 * over: the irrigated plain, the reservoir and the Front Range ~2 km west.
 * The creek runs on through it so the channel never ends at the fence.
 *
 * Other regions (game/region/regionWorld.ts) lie differently: an
 * Appalachian hollow (a hay bottom along the creek, wooded sides rising
 * 40–60 m), a desert bajada with a dry wash, North Woods swells with a bog,
 * flat Plains with the creek in a draw, Northwest foothills, Upper Midwest
 * moraine hummocks, a New England drumlin flank, an Ozark ridgetop falling
 * into its hollow, Hill Country limestone stair-steps, a Rust Belt ravine;
 * each set into its own regional field.
 *
 * Pure (no three.js): one height/cover function the renderer, the camera
 * floor, placement and (later) water flow all share. 1 unit ≈ 6 m.
 */
import { CREEK_FAR_Y, creekDist, creekOff, creekY, creekYNear, creekU, creekXZ, frameAt, type CreekFrame } from '../../sim/creekLine';
import { createNoise2D } from 'simplex-noise';
import { RegionalField, TOWN_Y } from '../../engine/world/terrain/regionalLandscape';
import { regionWorld, type Relief, type RegionWorld } from '../region/regionWorld';
import { REGIONS, type RegionId } from '../../sim/regions';
import { lotField, treeLineM, type LotField, type LotSpec } from '../../sim/lots';
import type { RoadBed } from '../../sim/roadBed';
import type { CreekLay, SiteLayout } from '../../sim/layout';
import { MOAT, closestOnPolyline, moatHeight, type MoatChannel } from '../perimeter/moatChannel';

/** Rise over run from which lot ground is a rock face (the same figure as game/terrain/cliffFaces). */
export const CLIFF_CUT_SLOPE = 1.1;

/** Parcel side in world units (40 acres ≈ 402 m). */
export const PARCEL_SIZE = 67;

export interface ParcelSample {
  /** Ground height (world y). */
  h: number;
  /** Forest density 0..1. */
  forest: number;
  /** Farmland 0..1. */
  field: number;
}

export interface CreekLine {
  /** Creek center z at world x. */
  zAt(x: number): number;
  /** Water surface y at world x (falls gently eastward). */
  waterY(x: number): number;
  /** Channel half-width at the water line (world units). */
  halfWidth: number;
  /** The course lies turned (sim/creekLine.ts): then `zAt` and `waterY` read stream coordinates. Absent: x runs downstream. */
  frame?: CreekFrame | null;
}

/** How far (u) past the creek's half width a pad's skirt is held to the bank line (see `sample`). */
const PAD_CREEK_REACH = 1.0, PAD_BANK_KEEP = 0.15, PAD_BANK_EASE = 0.4;   // (together less than the 0.6 u dry bank a building keeps, so the fade never reaches a pad's own footprint)

/** A graded building pad: flat at `y` inside the rect, easing to natural ground over `skirt`. */
/**
 * A berm (bank of earth, height > 0) or ditch (trench, height < 0) along a
 * polyline, `k` built (0–1 scales the height), with gaps for gates.
 * Profiles: berm ≈ 4 m base, 1 m crest; ditch ≈ 3 m top, 1 m bottom.
 */
export interface Earthwork {
  pts: Array<[number, number]>;
  height: number;
  k: number;
  gates: Array<{ at: number; w: number }>;
  bbox?: [number, number, number, number];
  /** Widens a ditch's profile (a moat is about twice a ditch across). */
  wide?: number;
  /** A moat: no cut where the creek is (the creek is the moat there). */
  creekSkip?: boolean;
  /** A moat: the graded channel (perimeter/moatChannel), banks on both sides; replaces the fixed-depth profile. */
  channel?: MoatChannel;
}

/**
 * An open excavation (a bunker room being dug): the ground inside the rect
 * comes down to `floor`, battered back 1 : 1 outside it; `k` (0–1) is how
 * far the dig has gone (and goes back to 0 as it is backfilled). Trees stay
 * off the site once it has been dug (`k` 0 after backfill still clears).
 */
export interface Pit { x0: number; z0: number; x1: number; z1: number; floor: number; k: number }
/** Horizontal reach of a pit's batter beyond its rect for a dig `depth` deep. */
export const pitReach = (depth: number) => depth * 1.0 + 0.05;

const BERM_HALF_BASE = 0.34, BERM_HALF_TOP = 0.08, DITCH_HALF_TOP = 0.26, DITCH_HALF_BOT = 0.08;
/** A moat's cut stops this far (world units) outside the creek's water line: the bank. */
export const CREEK_MOAT_MARGIN = 2.5;
export const earthworkReach = (w: Earthwork) => w.channel ? MOAT.reach + 0.02 : (w.height > 0 ? BERM_HALF_BASE : DITCH_HALF_TOP * (w.wide ?? 1)) + 0.02;

function polyBox(pts: ReadonlyArray<[number, number]>, pad: number): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
}

/** Distance to a polyline and the distance along it of the closest point. */
export const closestOnLine: (pts: ReadonlyArray<[number, number]>, x: number, z: number) => { d: number; s: number } = closestOnPolyline;

/** Height change an earthwork makes at (x, z). */
export function earthworkOffset(w: Earthwork, x: number, z: number): number {
  const { d, s } = closestOnLine(w.pts, x, z);
  for (const g of w.gates) if (Math.abs(s - g.at) < g.w / 2) return 0;
  const [top, base] = w.height > 0 ? [BERM_HALF_TOP, BERM_HALF_BASE] : [DITCH_HALF_BOT * (w.wide ?? 1), DITCH_HALF_TOP * (w.wide ?? 1)];
  if (d >= base) return 0;
  const f = d <= top ? 1 : 1 - sstep(top, base, d);
  return w.height * w.k * f;
}

/**
 * A portal cutting (game/terrain/portalCuts.ts): where a rock tunnel's mouth has to be opened in a hillside it meets at an angle, the hill is cut back along the
 * bore's axis to a level road bench `half` each side of it (floor `y0` at the start, `y1` at the end, `len` along), with battered sides that widen with the cut
 * and ease out into the natural ground; the headwall stands across the end of it, square to the axis. Past the end the cut fades over `RAMP` (buried in the headwall block).
 */
export interface Cutting { x: number; z: number; dx: number; dz: number; len: number; y0: number; y1: number; half: number; bbox?: [number, number, number, number] }
export const CUT_RAMP = 0.25, CUT_HOLD = 0.5, CUT_MOUTH = 1.2, CUT_SKIRT_MAX = 2.4;

/** The ground (x, z) takes in a cutting, and how far the cutting holds it (0 to 1). */
export function cuttingApply(c: Cutting, x: number, z: number, h: number): { h: number; k: number } {
  const px = x - c.x, pz = z - c.z, s = px * c.dx + pz * c.dz;
  if (s < -CUT_MOUTH || s > c.len + CUT_HOLD + CUT_RAMP) return { h, k: 0 };
  const lat = Math.abs(px * c.dz - pz * c.dx), floor = c.y0 + (c.y1 - c.y0) * Math.min(1, Math.max(0, s / c.len)) - 0.01;
  const skirt = Math.min(CUT_SKIRT_MAX, 0.12 + 0.28 * Math.abs(h - floor));
  let k = 1 - sstep(0, skirt, Math.max(0, lat - c.half));
  if (s < 0) k *= 1 - sstep(0, CUT_MOUTH, -s);
  else if (s > c.len + CUT_HOLD) k *= 1 - sstep(0, CUT_RAMP, s - c.len - CUT_HOLD);   // (the bench runs on under the headwall block, which is deeper than the hold: a mesh cell cannot make a vertical step, so the ramp up to the hill must lie inside the block, not across the arch)
  return { h: h + (floor - h) * k, k };
}
/** How far a cutting's bench and batter reach from its axis (a plan box over it, units). */
export const cuttingBox = (c: Cutting): [number, number, number, number] => {
  const r = c.half + CUT_SKIRT_MAX + 0.1, xs = [c.x - c.dx * CUT_MOUTH, c.x + c.dx * (c.len + CUT_HOLD + CUT_RAMP)], zs = [c.z - c.dz * CUT_MOUTH, c.z + c.dz * (c.len + CUT_HOLD + CUT_RAMP)];
  return [Math.min(...xs) - r, Math.min(...zs) - r, Math.max(...xs) + r, Math.max(...zs) + r];
};

export interface Pad {
  x0: number; z0: number; x1: number; z1: number;
  y: number;
  skirt: number;
  /** Optional embankment grade (rise over run): the natural ground is held inside a cone of this grade around the pad's level, so the bank is never steeper than it (the smoothstep blend's steepest part is 1.5 times its mean). */
  slope?: number;
  /**
   * Earth banked against a fill wall (a walled dome pad): just past the wall the ground stands `drop` under the pad at the lowest and falls away at `slope` until it meets
   * the hill, at most `reach` from the pad's edge. The mesh (0.35 to 0.8 u a cell) cannot draw a tall wall's foot: it smeared the drop into a ragged ramp that buried the wall
   * between its corners and left each corner standing as a point of stone (dome159). `reach` is read round the pad's edge (`edgeAt`): `n` steps a side, from the (x0, z0) corner
   * along z0, x1, z1 and x0, so the bank stops short of a road or a building on one side and runs out on the others.
   */
  bank?: { drop: number; slope: number; n: number; reach: readonly number[] };
  /** A pad on the drive (the gate garage, the motor court): it is graded after the road's bench, so the lane under it is the pad's level and the bench eases into it over the skirt. */
  lane?: boolean;
}

/** A soft max of a and b (k is the width of the join). */
export const softMax = (a: number, b: number, k: number): number => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));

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

const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Terraced staircase: flats with short risers (riser share `r` of each step). */
function terrace(u: number, r: number): number {
  const k = Math.floor(u);
  return k + sstep(1 - r, 1, u - k);
}

/** Channel depth below the floodplain and the bank profile (world units). */
const CREEK_DEPTH = 0.42;
const CREEK_HALF = 0.7;
const FLOODPLAIN_HALF = 4.5;
/** How much farther upstream a turned creek runs before its channel fades out (units). */
export const CREEK_HEAD = 55;
/** A farm pond (docs/layout/variety.md): a dug basin with its own water level, so the rest of the map's low ground stays dry. */
export interface FarmPond { x: number; z: number; r: number; y: number; p1: number; p2: number }
/** How deep a farm pond is in the middle (units; 0.55 is 11 ft), how far out it gets there, and the rise of the bank round it. */
const POND_DEPTH = 0.55, POND_SHELF = 2.2, POND_BANK = 0.3;
/** Distance outside a pond's shore line (negative: in the water). */
export const pondOffset = (p: FarmPond, x: number, z: number): number => { const dx = x - p.x, dz = z - p.z, a = Math.atan2(dz, dx); return Math.hypot(dx, dz) - p.r * (1 + 0.13 * Math.sin(2 * a + p.p1) + 0.07 * Math.sin(3 * a + p.p2)); };

/** The creek valley-floor table (non-bench reliefs): x from FP_X0, one entry a unit. */
const FP_X0 = -70, FP_N = 210;

/** The forest share of the ground under an orchard. */
const ORCHARD_COVER = 0.28;
/** Peak timber cover of a lot archetype by region (0-1): dense woods in the green regions, sparse conifer in the mountain west (the default). */
const LOT_WOODS: Partial<Record<RegionId, number>> = { appalachia: 0.95, pnw: 0.97, north_woods: 0.95 };

/** Mean height of `h` over a rect (25 points): the level a pad is graded to. */
export function padMean(h: (x: number, z: number) => number, x0: number, z0: number, x1: number, z1: number): number {
  let s = 0;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) s += h(x0 + (x1 - x0) * i / 4, z0 + (z1 - z0) * j / 4);
  return s / 25;
}

/** Where the point nearest (x, z) lies on a rect's edge, in sides from the (x0, z0) corner: 0 to 1 along z0, 1 to 2 along x1, 2 to 3 along z1, 3 to 4 along x0. A point off a corner reads that corner. */
export function edgeAt(r: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number): number {
  const u = Math.min(1, Math.max(0, (x - r.x0) / (r.x1 - r.x0))), v = Math.min(1, Math.max(0, (z - r.z0) / (r.z1 - r.z0)));
  if (z <= r.z0) return u;
  if (z >= r.z1) return 3 - u;
  return x >= r.x1 ? 1 + v : (4 - v) % 4;
}

/** The ground at (x, z) with a pad's earth bank against its fill walls (`Pad.bank`): `h` is the ground without it; ground higher than the bank keeps its own height. Pure. */
export function bankedGround(p: Pad, x: number, z: number, h: number): number {
  const b = p.bank;
  if (!b) return h;
  const dx = Math.max(p.x0 - x, x - p.x1, 0), dz = Math.max(p.z0 - z, z - p.z1, 0), m = Math.max(dx, dz);
  if (m <= 0) return h;
  const e = edgeAt(p, x, z) * b.n, i = Math.floor(e), N = b.reach.length, reach = b.reach[i % N] + (b.reach[(i + 1) % N] - b.reach[i % N]) * (e - i);
  // square beside the wall, so the bank keeps its height round the wall's corner; round farther out
  const d = m + (Math.hypot(dx, dz) - m) * sstep(0.35, 1.6, m);
  if (d >= reach) return h;
  const top = p.y - b.drop - b.slope * Math.max(0, d - p.skirt), up = softMax(h, top, 0.1) - h;
  return h + up * (1 - sstep(reach * 0.5, reach, d));
}

export class ParcelTerrain {
  readonly seed: number;
  readonly size = PARCEL_SIZE;
  readonly region: RegionalField;
  readonly creek: CreekLine;
  private readonly _noise: (x: number, y: number) => number;
  private readonly _benchAmp: number;
  private readonly _benchSteps: number;
  private readonly _benchPhase: number;
  private readonly _timberSide: number;
  private _pads: Pad[] = [];

  /** The creek runs through the home forty, or on a neighbor's land (about a quarter mile off). */
  readonly creekHome: boolean;
  private readonly _timber: number;

  /** The region's world (relief, trees, rocks, road and fences). */
  readonly world: RegionWorld;
  readonly relief: Relief;
  readonly regionId: RegionId;
  /** Per-parcel shape of the non-bench reliefs (amplitude, bottom width, phase). */
  private _relA = 0;
  private _relB = 0;
  private _relP = 0;
  /** A dry wash across the desert place (center z at x), or null. */
  readonly wash: ((x: number) => number) | null = null;
  /** The listing's lot archetype (sim/lots.ts): ridge, bench, gorge, mesa ... null on the classic ground. */
  readonly lot: LotField | null = null;
  /** Running water on the place is drawn (false for a lot with no creek: its stream is not on the map). */
  readonly hasStream: boolean = true;
  /** How the place is laid out (sim/layout.ts): the creek's lie, the woods, the house, the roads; null: the old map. */
  readonly layout: SiteLayout | null;
  /** The farm pond of a layout, or null (also when the ground is too steep to hold one). */
  readonly pond: FarmPond | null = null;
  /** An old orchard's block, or null: `planParcelTrees` sets its trees out in rows. */
  readonly orchard: { x0: number; z0: number; x1: number; z1: number } | null = null;
  private readonly _home: { x0: number; z0: number; x1: number; z1: number };

  /** The stretch of the county road the family's own front line runs along (z). */
  get frontage(): [number, number] { return [this._home.z0, this._home.z1]; }

  /** `creek`: through the place (default) or off it; `timber`: how much timber against the usual (1); `region`: whose land. */
  constructor(seed: number, opts: { creek?: boolean; timber?: number; region?: RegionId; lot?: LotSpec | null; home?: { x0: number; z0: number; x1: number; z1: number }; layout?: SiteLayout | null } = {}) {
    this.layout = opts.layout ?? null;
    this.seed = seed;
    this._home = opts.home ?? { x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE };
    this.creekHome = opts.creek ?? true;
    this._timber = opts.timber ?? 1;
    this.regionId = opts.region ?? 'mountain_west';
    this.world = regionWorld(this.regionId);
    this.relief = this.world.relief;
    const rnd = mulberry32(seed ^ 0x9e3779b9);
    this._noise = createNoise2D(rnd);
    this.region = new RegionalField({ kind: this.world.kind, cW: PARCEL_SIZE, cH: PARCEL_SIZE, townExt: 14 });
    this._benchAmp = 3.2 + 1.6 * rnd();          // 19–29 m of relief across the parcel
    this._benchSteps = rnd() < 0.5 ? 2 : 3;
    this._benchPhase = rnd() * 0.6;
    this._timberSide = rnd() < 0.5 ? -1 : 1;      // timber north (−z) or south (+z) of the creek
    const zIn = PARCEL_SIZE * (0.35 + 0.3 * rnd());
    // off the place: through the north or the south forty
    const z0 = this.creekHome ? zIn : rnd() < 0.5 ? PARCEL_SIZE * (1.45 + 0.15 * rnd()) : -PARCEL_SIZE * (0.45 + 0.15 * rnd());
    const a1 = 3 + 4 * rnd(), a2 = 1 + 2 * rnd(), p1 = rnd() * 6.28, p2 = rnd() * 6.28;
    const n = this._noise;
    this.creek = {
      zAt: (x: number) => z0 + a1 * Math.sin(x / 19 + p1) + a2 * Math.sin(x / 7.3 + p2) + 1.2 * n(x * 0.03, 9.1),
      waterY: (x: number) => this._floodplainY(x) - CREEK_DEPTH + 0.12,
      halfWidth: CREEK_HALF,
    };
    const lay = opts.lot || !this.creekHome ? null : this._layCreek(this.layout?.creek ?? null, { a1, a2, p1, p2 });
    if (opts.lot) {
      // a lot archetype owns the ground: its relief, its creek (if any) and its lake
      const home = opts.home ?? { x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE };
      const lf = lotField(opts.lot, home);
      this.lot = lf;
      this.creekHome = !!lf.creek;
      this.hasStream = !!lf.creek;
      if (lf.creek) {
        const lc = lf.creek;
        this.creek = { zAt: lc.zAt, waterY: (x: number) => TOWN_Y + lc.bedY(x) + 0.3 - CREEK_DEPTH + 0.12, halfWidth: lc.halfWidth, frame: lc.frame };
      } else {
        // no stream on the place: the channel sits far off the map
        this.creek = { zAt: () => PARCEL_SIZE * 6, waterY: () => CREEK_FAR_Y, halfWidth: CREEK_HALF };
      }
      return;
    }
    // the other reliefs draw their own shape after the bench rolls (Mountain West parcels stay as they were)
    if (lay) this.creek = lay;
    if (this.relief !== 'benches' || lay) {
      const r2 = mulberry32(seed * 6151 + 29);
      this._relA = r2(); this._relB = r2(); this._relP = r2() * 6.28;
      if (this.relief === 'bajada' && !this.creekHome) {
        const wz = PARCEL_SIZE * (0.3 + 0.4 * r2()), wa = 3 + 4 * r2(), wp = r2() * 6.28;
        this.wash = (x: number) => wz + wa * Math.sin(x / 15 + wp) + 1.5 * Math.sin(x / 5.1 + 2 * wp);
      }
      // the creek's valley floor follows the land down: the lowest ground across its line, never rising downstream (east)
      const fp: number[] = [];
      let lo = Infinity;
      for (let i = 0; i <= FP_N; i++) {
        const x = FP_X0 + i, zc = this.creek.zAt(x), along = (dz: number): number => { const [wx, wz] = creekXZ(this.creek, x, zc + dz); return this._open(wx, wz); };
        let m = Infinity;
        for (const dz of [-7, -3.5, 0, 3.5, 7]) m = Math.min(m, along(dz));
        lo = Math.min(lo, m - 0.05);
        fp.push(lo);
      }
      // a little smoothing (still never above the ground it was taken from)
      this._fp = fp.map((v, i) => Math.min(v, (fp[Math.max(0, i - 2)] + fp[Math.max(0, i - 1)] + v + fp[Math.min(FP_N, i + 1)] + fp[Math.min(FP_N, i + 2)]) / 5));
    }
    this.orchard = this._layOrchard();
    this.pond = this._digPond();
  }

  private _fp: number[] | null = null;

  /** The block of an old orchard: along one side of the place, off the line and off the middle, where the house goes. */
  private _layOrchard(): { x0: number; z0: number; x1: number; z1: number } | null {
    if (this.layout?.woods !== 'orchard' || this.lot) return null;
    const h = this._home, x0 = Math.max(h.x0, 0), w = h.x1 - x0, d = h.z1 - h.z0, camp = this.layout.camp, near = camp === 'left' ? 1 : camp === 'right' ? -1 : this._timberSide;
    const deep = 0.3 * d, z0 = near > 0 ? h.z1 - 2.5 - deep : h.z0 + 2.5;
    return { x0: h.x1 - 5 - 0.58 * w, x1: h.x1 - 5, z0, z1: z0 + deep };
  }

  /** Where the pond is dug: the levelest low ground on the place that is clear of the house site, the creek, the wash, the orchard and the line. Null when nothing is level enough. */
  private _digPond(): FarmPond | null {
    if (this.layout?.pond !== 'yes' || this.lot) return null;
    const h = this._home, x0 = Math.max(h.x0, 0), w = h.x1 - x0, camp = this.layout.camp, r = mulberry32(this.seed * 53987 + 83);
    const size = Math.min(1, w / 60) * (3.6 + 1.3 * r()), p1 = r() * 6.28, p2 = r() * 6.28;
    const cx = camp === 'front' ? h.x1 - 13 : camp === 'back' ? x0 + 14 : (x0 + h.x1) / 2, cz = camp === 'left' ? h.z0 + 13 : camp === 'right' ? h.z1 - 13 : (h.z0 + h.z1) / 2;
    let best: FarmPond | null = null, score = Infinity;
    const o = this.orchard, m = size + 4;
    for (let x = x0 + m; x <= h.x1 - m; x += 2) for (let z = h.z0 + m; z <= h.z1 - m; z += 2) {
      const roll = r(), dc = Math.hypot(x - cx, z - cz);
      if (dc < size + 12) continue;
      if (this.creekHome && this.hasStream && creekDist(this.creek, x, z) < size + 8) continue;
      if (this.wash && Math.abs(z - this.wash(x)) < size + 4) continue;
      if (o && x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m) continue;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 12; i++) for (const q of [0.9, 1.2, 1.5]) { const a = i / 12 * 2 * Math.PI, y = this.naturalH(x + Math.cos(a) * size * q, z + Math.sin(a) * size * q); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi - lo > 1.3) continue;
      const s = (hi - lo) * 4 + 0.05 * dc + 2.5 * roll;
      if (s < score) { score = s; best = { x, z, r: size, y: lo - 0.06, p1, p2 }; }
    }
    return best;
  }
  /** Distance outside the farm pond's shore (Infinity where there is no pond; negative in the water). */
  pondOff(x: number, z: number): number {
    const p = this.pond;
    return !p || Math.abs(x - p.x) > p.r + 14 || Math.abs(z - p.z) > p.r + 14 ? Infinity : pondOffset(p, x, z);
  }

  /** The creek of a layout: the same meanders read in a turned frame, slantwise, along the road in front of the house, or behind it. Null: the old course. */
  private _layCreek(lay: CreekLay | null, m: { a1: number; a2: number; p1: number; p2: number }): CreekLine | null {
    if (!lay) return null;
    const h = this._home, x0 = Math.max(h.x0, 0), cx = (x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, n = this._noise, r = mulberry32(this.seed * 92821 + 41);
    const u1 = r(), u2 = r(), u3 = r();
    const diag = lay === 'diagL' || lay === 'diagR';
    // (left = -z: a course to the left corner of the front runs at a negative angle)
    const ang = diag ? (lay === 'diagL' ? -1 : 1) * (0.5 + 0.28 * u1) : (u1 < 0.5 ? 1 : -1) * Math.PI / 2;
    const frame = frameAt(cx, cz, ang), k = diag ? 0.8 : 0.42, w = h.x1 - x0;
    // where the course's own zero line lies: through the middle, or parallel to the road at the front or the back
    const at = lay === 'front' ? h.x1 - 11.5 - 1.5 * u2 : x0 + Math.max(7, (0.17 + 0.07 * u2) * w);
    const v0 = diag ? cz + (u2 - 0.5) * 0.16 * (h.z1 - h.z0) : cz - (at - cx) * frame.s;
    const wind = diag ? 0 : 1.6 * Math.sin(u3 * 6.28);
    return {
      zAt: (u: number) => v0 + k * (m.a1 * Math.sin(u / 19 + m.p1) + m.a2 * Math.sin(u / 7.3 + m.p2) + 1.2 * n(u * 0.03, 9.1)) + wind * Math.sin(u / 31),
      waterY: (u: number) => this._floodplainY(u) - CREEK_DEPTH + 0.12,
      halfWidth: CREEK_HALF,
      frame,
    };
  }

  /** The woods of a layout: a stand along one side, open meadow, or a shelterbelt's rows, in place of the region's own pattern (the region still says what grows). `out`: how far off the parcel. */
  private _layWoods(x: number, z: number, timber: number, out: number): number {
    const lay = this.layout?.woods;
    if (!lay || this.lot) return timber;
    const h = this._home, x0 = Math.max(h.x0, 0), n = this._noise, w = h.x1 - x0, d = h.z1 - h.z0;
    // the stand's edge wanders (about 60 ft), and the pattern hands over to the region's woods beyond the line
    const warp = 3.2 * n(x * 0.06 + 21, z * 0.06 - 8) + 1.2 * n(x * 0.19, z * 0.19 + 4);
    const own = 1 - sstep(2, 26, out + 0.6 * warp);
    if (own <= 0) return timber;
    const full = 0.92 * Math.min(1, 0.55 + 0.45 * this._timber) * (0.82 + 0.18 * n(x * 0.21 + 3, z * 0.21));
    const depth = (dist: number, reach: number): number => 1 - sstep(reach - 2.2, reach + 2.2, dist + warp);
    let c = 0;
    switch (lay) {
      case 'front': c = full * depth(h.x1 - x, 0.2 * w + 3); break;
      case 'back': c = full * depth(x - x0, 0.3 * w + 2); break;
      case 'left': c = full * depth(z - h.z0, 0.27 * d + 2); break;
      case 'right': c = full * depth(h.z1 - z, 0.27 * d + 2); break;
      case 'belt': {
        // three rows of trees along the back and one side, planted straight (a shelterbelt is a line on the survey), broken by a gate gap
        const side = this._timberSide > 0 ? h.z1 - z : z - h.z0, back = x - x0;
        const row = (t: number) => sstep(1.6, 2.2, t) * (1 - sstep(4.6, 5.2, t));
        c = 0.95 * Math.max(row(side) * sstep(0.5, 1.5, back), row(back) * sstep(0.5, 1.5, side));
        // on the open plains the county planted the road too: a belt on its far side, in runs of a few hundred feet
        if (this.relief === 'flat' && x > h.x1) { const rx = x - PARCEL_SIZE - 3.4; return Math.max(timber, 0.95 * sstep(2.6, 3.1, rx) * (1 - sstep(6.4, 6.9, rx)) * sstep(-0.12, 0.02, n(z * 0.017 + 31, 7.7))); }
        break;
      }
      case 'orchard': {
        // the rows themselves are set out by planParcelTrees; here only the ground under them (thin enough that no brush or saplings come up between the rows)
        const o = this.orchard, e = o ? Math.max(o.x0 - x, x - o.x1, o.z0 - z, z - o.z1) : 1;
        if (e < 0) return ORCHARD_COVER;
        return e < 3.5 ? 0 : timber;
      }
      case 'meadow': c = timber * 0.12 + 0.6 * sstep(0.62, 0.72, n(x * 0.09 + 13, z * 0.09 - 7)); break;
    }
    return timber + (Math.min(1, c) - timber) * own;
  }
  /** The region's middle timber (the neighbors' woods). */
  private get _regionTimber(): number { const [a, b] = REGIONS[this.regionId].timber; return (a + b) / 2; }

  /** Natural ground before the creek and the wash are cut (the regional field plus the local relief). */
  private _open(x: number, z: number): number {
    return this.region.sample(x, z).h + this._local(x, z) * (1 - sstep(80, 300, this._outside(x, z)));
  }

  /**
   * Local relief above the regional ground, by region: the Mountain West
   * benches, or the hollow / bajada / swell / flat / foothill / moraine shapes.
   */
  private _local(x: number, z: number): number {
    if (this.lot) return this.lot.h(x, z);
    const S = PARCEL_SIZE, n = this._noise;
    switch (this.relief) {
      case 'benches': return this._bench(x, z);
      case 'hollow': {
        // the sides rise 40–60 m from a hay bottom 70–100 m wide; spurs and side hollows in the slopes
        const A = 7 + 3 * this._relA, B = 6 + 3 * this._relB;
        const dz = creekDist(this.creek, x, z);
        const up = sstep(B, B + 32, dz + 2.5 * n(x * 0.04, z * 0.04));
        return A * up + 1.2 * up * n(x * 0.04 + 3, z * 0.04 - 7) + 0.9 * (S - x) / S + 0.12 * n(x * 0.11, z * 0.11);
      }
      // a long alluvial slope off the mesa (≈ 2 %), low swells
      case 'bajada': return 1.6 * (S - x) / S + 0.45 * (0.5 + 0.5 * n(x * 0.03, z * 0.03)) + 0.12 * n(x * 0.12, z * 0.12);
      // low glacial swells; a bog in a hollow
      case 'swell': return 1.2 * (0.5 + 0.5 * n(x * 0.028 + this._relP, z * 0.028)) + 0.35 * n(x * 0.09, z * 0.09) - 0.6 * this._bog(x, z);
      case 'flat': return 0.5 * (0.5 + 0.5 * n(x * 0.018, z * 0.018)) + 0.25 * (S - x) / S;
      case 'foothill': {
        // rolling foothill benches, 20–35 m of relief, rising away from the road
        const A = 3.5 + 2 * this._relA;
        return A * (0.5 + 0.5 * (0.8 * n(x * 0.016 + this._relP, z * 0.016) + 0.2 * n(x * 0.05, z * 0.05))) + 2 * (S - x) / S;
      }
      case 'drumlin': {
        // the flank of a drumlin (NNW long axis) rising 20–35 m to the west, stony
        const A = 3.5 + 2.5 * this._relA, cz = S * (0.3 + 0.4 * this._relB);
        const u = (x + 12) * 0.92 + (z - cz) * 0.38, v = -(x + 12) * 0.38 + (z - cz) * 0.92;
        return A * Math.exp(-((u / 60) ** 2 + (v / 34) ** 2)) + 0.25 * n(x * 0.05, z * 0.05) + 0.1 * n(x * 0.16, z * 0.16);
      }
      case 'ridge': {
        // an Ozark ridgetop: the flat top in pasture, falling 25–35 m into the creek's hollow; a sinkhole
        const A = 4 + 2 * this._relA, B = 8 + 3 * this._relB;
        const dz = creekDist(this.creek, x, z);
        const up = sstep(B, B + 30, dz + 2.5 * n(x * 0.04, z * 0.04));
        const sx = S * (0.25 + 0.5 * this._relB), sz = this.creek.zAt(sx) + (this._relA < 0.5 ? -1 : 1) * (B + 22);
        const sink = 0.6 * (1 - sstep(1.5, 4, Math.hypot(x - sx, z - sz)));
        return A * up + 0.6 * up * n(x * 0.05 + 3, z * 0.05 - 7) + 0.5 * (S - x) / S - sink;
      }
      case 'stairstep': {
        // limestone benches with short steep risers, rising 20–30 m to the west
        const A = 3.2 + 1.8 * this._relA, steps = 3;
        const t = Math.max(0, Math.min(1.2, (S - x) / S + 0.1 * n(x * 0.03, z * 0.03) + 0.15 * this._relB));
        return A * terrace(t * steps, 0.25) / steps + 0.12 * n(x * 0.08, z * 0.08);
      }
      case 'ravine': {
        // gently rolling fields; the creek in a wooded ravine 10–18 m deep
        const A = 1.8 + 1.2 * this._relA, B = 2.2;
        const dz = creekDist(this.creek, x, z);
        return A * sstep(B, B + 13, dz + 1.5 * n(x * 0.05, z * 0.05)) + 0.6 * (0.5 + 0.5 * n(x * 0.025 + this._relP, z * 0.025)) + 0.3 * (S - x) / S;
      }
      case 'moraine': {
        // swells and kettle hollows of 10–15 m; slopes mostly 2–12 %
        const A = 1.6 + 0.9 * this._relA;
        return A * (0.5 + 0.5 * (0.75 * n(x * 0.024 + this._relP, z * 0.024) + 0.25 * n(x * 0.06 - 4, z * 0.06)));
      }
    }
  }


  /** Is (x, z) on a rock face of the lot (rise over run past CLIFF_CUT_SLOPE)? A moat is not dug there. */
  cliffAt(x: number, z: number): boolean { return !!this.lot && this.lotSlope(x, z) >= CLIFF_CUT_SLOPE; }

  /** Slope (rise over run) of the lot's relief at (x, z). */
  lotSlope(x: number, z: number): number {
    const f = this.lot;
    if (!f) return 0;
    return Math.hypot(f.h(x + 0.5, z) - f.h(x - 0.5, z), f.h(x, z + 0.5) - f.h(x, z - 0.5));
  }

  /**
   * Timber on a lot archetype: none on cliffs, scree and outcrops, thinning to
   * nothing at the region's tree line (by altitude), open meadow on level
   * benches, denser on the north-facing and sheltered ground.
   */
  /** Where the camp is (set by `pickCamp`): the dense woods of a green-region lot leave a clearing around it. */
  campClear: [number, number] | null = null;
  /** While true the lot's cover ignores the dense woods (pickCamp chooses the camp on the same open ground it always did, then the woods are cleared around it). */
  sparseCover = false;
  private _lotCover(x: number, z: number): number {
    const f = this.lot!, n = this._noise;
    // the stand's edge is warped by about 70 m of noise (a contour or a clearing line is never a ruler line), then dithered by a finer one so
    // the last trees straggle out into the field and saplings (planUnderstory) fill the fringe
    const wx = x + 11 * n(x * 0.045 + 9, z * 0.045), wz = z + 11 * n(x * 0.045 - 4, z * 0.045 + 13);
    const elev = f.spec.elevM + f.h(wx, wz) * 6, line = treeLineM(this.regionId);
    if (!f.open && elev >= line) return 0;   // (above the tree line nothing grows, whatever the slope and the rock: the reads below are skipped)
    const g = this.lotSlope(x, z), rock = f.rock(x, z);   // (cliffs and ledges stay exact: only the tree line wanders)
    // the lot's own cover: sparse conifer in the mountain west, the region's dense woods elsewhere (the hollows, the cedar and fir, the spruce and birch)
    const dense = this.sparseCover ? 0.42 : LOT_WOODS[this.regionId] ?? 0.42;
    let c = dense * (1 - sstep(line - 250, line, elev)) * (1 - 0.9 * sstep(0.3, 0.7, rock)) * (1 - sstep(0.55, 0.95, g));
    // a clearing around the camp's pad (about 150 m across, softly edged) so the camp always has open ground in dense woods
    if (dense > 0.6 && this.campClear) c *= sstep(12, 22, Math.hypot(x - this.campClear[0], z - this.campClear[1]));
    // a forest clearing: the glade is open, the ring around it is the densest woods there are
    if (f.open) {
      c = Math.max(c, 0.9 * (1 - 0.9 * sstep(0.3, 0.7, rock)) * (1 - sstep(0.55, 0.95, g))) * (1 - sstep(0.12, 0.8, f.open(x, z)));
      return c * (0.85 + 0.3 * sstep(-0.5, 0.5, n(x * 0.22 + 3, z * 0.22 - 8)));
    }
    // meadow: level ground is more often open, and a few glades everywhere
    const glade = sstep(0.15, 0.55, n(x * 0.035 + 2, z * 0.035 - 6));
    c *= 1 - glade * (dense > 0.6 ? (g < 0.1 ? 0.75 : 0.3) : (g < 0.1 ? 0.8 : 0.45));
    // a south-facing slope is drier and more open
    const fall = f.fall, south = Math.sin(fall) * Math.min(1, g * 4);
    c *= 1 - 0.18 * Math.max(0, -south);
    return c * (0.8 + 0.4 * sstep(-0.5, 0.5, n(x * 0.22 + 3, z * 0.22 - 8)));
  }

  /** North Woods: an open sphagnum bog in a low spot (0–1). */
  private _bog(x: number, z: number): number {
    if (this.relief !== 'swell') return 0;
    const bx = PARCEL_SIZE * (0.2 + 0.3 * this._relB), bz = PARCEL_SIZE * (0.15 + 0.7 * this._relA);
    return 1 - sstep(6, 13, Math.hypot(x - bx, (z - bz) * 0.8) + 3 * this._noise(x * 0.06, z * 0.06));
  }

  /** Timber cover the region's land carries at (x, z), before the listing's timber (0–1). */
  private _cover(x: number, z: number): number {
    if (this.lot) return this._lotCover(x, z);
    const n = this._noise, S = PARCEL_SIZE;
    switch (this.relief) {
      case 'benches': case 'flat': return 0;
      case 'hollow': {
        // woods everywhere off the bottom; the bottom in hay
        // (an old hayfield cleared on the road side of a ridge-top place)
        const off = sstep(0.8, 2.4, this._local(x, z) - 0.9 * (S - x) / S);
        const field = this.creekHome ? 0 : 0.9 * sstep(S * 0.58, S * 0.72, x + 4 * n(x * 0.05, z * 0.05 - 4));
        return 0.95 * off * (0.8 + 0.2 * n(x * 0.03 + 5, z * 0.03 - 2)) * (1 - field);
      }
      // pinyon–juniper in open stands
      case 'bajada': return 0.62 * sstep(-0.25, 0.45, n(x * 0.05 + 2, z * 0.05 - 9) + 0.4 * n(x * 0.15, z * 0.15));
      case 'swell': {
        // an old clearing on the road side; spruce and birch to its edge; the bog open
        const clear = sstep(S * 0.55, S * 0.7, x + 5 * n(x * 0.05, z * 0.05 + 3));
        return 0.97 * (1 - clear) * (1 - this._bog(x, z));
      }
      case 'foothill': {
        // a pasture cleared on the lower, road side
        const clear = sstep(S * 0.5, S * 0.68, x + 6 * n(x * 0.04, z * 0.04 + 1));
        return 0.97 * (1 - clear * (0.85 + 0.15 * n(x * 0.2, z * 0.2)));
      }
      case 'drumlin': {
        // the upper (west) part gone back to sugarbush and pine behind a stone wall; hay below
        const wall = S * (0.45 + 0.1 * this._relB);
        return 0.95 * (1 - sstep(wall - 3, wall + 1, x + 3 * n(x * 0.03, z * 0.03 + 4)));
      }
      case 'ridge': {
        // woods down the hollow sides; the ridgetop in fescue with a few oaks left for shade
        const B = 8 + 3 * this._relB;
        const dz = creekDist(this.creek, x, z);
        const side = sstep(B - 2, B + 4, dz) * (1 - sstep(B + 22, B + 32, dz));
        return Math.max(0.95 * side, 0.55 * sstep(0.35, 0.6, n(x * 0.05 + 5, z * 0.05 - 2)));
      }
      case 'stairstep': {
        // live oak motts and cedar brakes on the grass, thicker on the risers
        return 0.7 * sstep(-0.15, 0.45, n(x * 0.045 + 5, z * 0.045 - 2) + 0.35 * n(x * 0.12 - 3, z * 0.12 + 8));
      }
      case 'ravine': {
        // the ravine sides wooded; a second-growth woodlot at the back of the place
        const dz = creekDist(this.creek, x, z);
        const rav = this.creekHome ? (1 - sstep(10, 15, dz)) * sstep(1.5, 2.5, dz) : 0;
        return Math.max(0.92 * rav, 0.9 * (1 - sstep(S * 0.26, S * 0.32, x + 2.5 * n(x * 0.04, z * 0.04))));
      }
      case 'moraine': {
        // the woodlot on the back (west) of the forty, a fence-line edge; fields in front
        return 0.92 * (1 - sstep(S * 0.3, S * 0.36, x + 2.5 * n(x * 0.04, z * 0.04)));
      }
    }
  }

  /** Bench relief above the town datum before the creek (≥ 0, rising west). */
  private _bench(x: number, z: number): number {
    const S = PARCEL_SIZE;
    const n = this._noise;
    const t = Math.max(0, Math.min(1.25, (S - x) / (S * 0.9) + this._benchPhase / this._benchSteps + 0.05 * n(x * 0.03, z * 0.04)));
    let h = this._benchAmp * terrace(t * this._benchSteps, 0.3) / this._benchSteps;
    h += this._benchAmp * 0.08 * (0.5 + 0.5 * (n(x * 0.05, z * 0.05) * 0.65 + n(x * 0.11 + 31, z * 0.11 - 17) * 0.35));
    return h;
  }

  /** Distance outside the parcel (Chebyshev, 0 on it). */
  private _outside(x: number, z: number): number {
    return Math.max(-x, x - PARCEL_SIZE, -z, z - PARCEL_SIZE, 0);
  }

  /** Floodplain level at x: the creek valley floor falls eastward with the benches. */
  private _floodplainY(x: number): number {
    if (this.lot?.creek) return TOWN_Y + this.lot.creek.bedY(x) + 0.3;
    if (this._fp) {
      const u = Math.max(0, Math.min(FP_N - 1e-6, x - FP_X0)), i = Math.floor(u), f = u - i;
      return this._fp[i] * (1 - f) + this._fp[i + 1] * f;
    }
    const S = PARCEL_SIZE;
    const t = Math.max(0, Math.min(1, (S - x) / S));
    return TOWN_Y + this._benchAmp * 0.18 * t + 0.6 * Math.max(0, -x) / 60;
  }

  /** Where the last `_lie` point stands: distance outside the parcel, the benches' hold, distance from the creek and place along it, how much of its valley is cut here (read by `natural` right after). */
  private _at = { out: 0, w: 0, dz: 0, cu: 0, along: 0 };
  /** The natural ground's height at (x, z) over the regional ground `rh`, before the farm pond: the relief, the wash, the creek's valley and channel. */
  private _lie(x: number, z: number, rh: number): number {
    // the benches run on along the range front; the regional field takes over far out
    const out = this._outside(x, z);
    const w = 1 - sstep(4, 34, out);
    let h = rh + this._local(x, z) * (1 - sstep(80, 300, out));
    // the desert's dry wash: a flat sandy bed a couple of meters down, cut banks
    if (this.wash) h -= 0.32 * (1 - sstep(1.2, 2.4, Math.abs(z - this.wash(x))));
    // Creek valley: floodplain flat, incised channel. Runs on past the parcel.
    const dz = creekDist(this.creek, x, z);
    const cu = creekU(this.creek, x, z), fp = this._floodplainY(cu);
    const valley = fp + 0.25 * Math.max(0, dz - FLOODPLAIN_HALF) ** 1.2;
    // (a turned course does not leave the lot toward the hills, so its head is carried farther up country than the old one's, out of the picture)
    const far = this.creek.frame && !this.lot && cu < PARCEL_SIZE / 2 ? CREEK_HEAD : 0;
    const along = 1 - sstep(PARCEL_SIZE + 20 + far, PARCEL_SIZE + 65 + far, Math.abs(cu - PARCEL_SIZE / 2) + PARCEL_SIZE / 2);
    if (along > 0) {
      // (a lot archetype carves its own valley; only the channel is cut here)
      if (!this.lot) h = h + (Math.min(h, valley) - h) * along;
      if (dz < CREEK_HALF + 1.1 && (!this.lot || this.lot.creek)) {
        const bed = fp - CREEK_DEPTH + CREEK_DEPTH * sstep(CREEK_HALF * 0.25, CREEK_HALF + 1.1, dz);
        h = h + (Math.min(h, bed) - h) * along;
      }
    }
    const at = this._at; at.out = out; at.w = w; at.dz = dz; at.cu = cu; at.along = along;
    return h;
  }
  /** The farm pond: a basin at its own level, the bank graded back to the ground round it (`pd`: `pondOff`, under 14). */
  private _basin(h: number, pd: number): number { const y = this.pond!.y; return Math.min(h, pd < 0 ? y - POND_DEPTH * sstep(0, POND_SHELF, -pd) - 0.03 * Math.min(1, -pd * 4) : y + POND_BANK * pd); }
  /** Height of the natural ground alone: exactly `natural(x, z).h`, without working out what grows there (that is over half of the cost). */
  naturalH(x: number, z: number): number {
    const h = this._lie(x, z, this.region.height(x, z));
    if (!this.pond) return h;
    const pd = this.pondOff(x, z);
    return pd < 14 ? this._basin(h, pd) : h;
  }

  /** Natural ground (no pads). */
  natural(x: number, z: number): ParcelSample {
    const r = this.region.sample(x, z);
    let h = this._lie(x, z, r.h);
    const { out, w, dz, cu, along } = this._at;
    // Cover: timber on the upper bench on one side of the creek; cottonwoods on the banks
    // with the creek off the place, the timber runs in patches on the upper bench on either side
    let timber: number;
    if (this.relief === 'benches' && !this.lot) {
      const off = creekOff(this.creek, x, z), side = !this.creekHome && Math.abs(off) > 20 ? 1 : Math.sign(off) === this._timberSide ? 1 : 0;
      const upper = sstep(this._benchAmp * 0.35, this._benchAmp * 0.6, this._bench(x, z));
      const patch = sstep(-0.45, 0.4, this._noise(x * 0.04 + 5, z * 0.04 - 2) + 0.35 * this._noise(x * 0.13 - 3, z * 0.13 + 8));
      timber = this._layWoods(x, z, Math.min(1, side * upper * patch * w * this._timber), out);
    } else {
      // the region's cover, thinned or thickened by the listing's timber
      // the region's cover, thinned or thickened by the listing's timber; the land around the place
      // carries the same woods (at the region's usual timber), out to where the regional field takes over
      const near = 1 - sstep(60, 240, out);
      // where the listing's own timber hands over to the region's woods the line is ragged and wide, not the parcel's ruler edge:
      // the handover distance is warped by noise (growing with the distance out), and a finer noise leaves tongues and clearings
      const wt = 1 - sstep(4, 34, out + sstep(0, 12, out) * (13 * this._noise(x * 0.045 + 6, z * 0.045 - 3) + 6 * this._noise(x * 0.16 - 2, z * 0.16 + 5)));
      const k = wt * this._timber + (1 - wt) * near * this._regionTimber;
      timber = this._layWoods(x, z, Math.min(1, this._cover(x, z) * k * this.world.cover), out);
    }
    const riparian = (1 - sstep(1.5, 6 + 3 * this._noise(cu * 0.05, 3.3), dz)) * sstep(CREEK_HALF + 0.2, CREEK_HALF + 0.8, dz) * along
      * (0.55 + 0.45 * sstep(-0.3, 0.3, this._noise(x * 0.09 + 11, z * 0.09)));
    let forest = Math.max(r.forest * (this.relief === 'benches' && !this.lot ? 1 - w : sstep(60, 240, out)), 0.92 * timber, 0.75 * riparian);
    // desert washes: a few cottonwoods / desert willow on the banks, where the water sits after a storm
    if (this.wash) {
      const dw = Math.abs(z - this.wash(x));
      forest = Math.max(forest, 0.5 * (1 - sstep(2.4, 5, dw)) * sstep(1.6, 2.4, dw) * (0.5 + 0.5 * this._noise(x * 0.1 + 7, 1.3)) * w);
    }
    // under the lake nothing grows, and the shore is bare for a step
    if (this.lot?.lake && h < TOWN_Y + this.lot.lake.y + 0.12) forest = 0;
    if (this.pond) {
      const pd = this.pondOff(x, z);
      if (pd < 14) { h = this._basin(h, pd); if (pd < 0.9) forest = 0; }
    }
    return { h, forest, field: r.field * (1 - w) };
  }

  /** Graded pads (buildings): replaces the natural ground under them. */
  setPads(pads: readonly Pad[]): void { this._pads = pads.slice(); }

  private _works: Earthwork[] = [];
  /** Berms (raised banks) and ditches (cut trenches) along polylines. */
  setEarthworks(works: readonly Earthwork[]): void { this._works = works.map(w => ({ ...w, bbox: polyBox(w.pts, earthworkReach(w)) })); }
  get earthworks(): readonly Earthwork[] { return this._works; }
  private _cuts: Cutting[] = [];
  /** Portal cuttings (a rock tunnel's mouths opened in an oblique hillside). */
  setCuttings(cuts: readonly Cutting[]): void { this._cuts = cuts.map(c => ({ ...c, bbox: cuttingBox(c) })); }
  get cuttings(): readonly Cutting[] { return this._cuts; }
  private _pits: Pit[] = [];
  /** Open excavations (bunker digs). */
  setPits(pits: readonly Pit[]): void { this._pits = pits.slice(); }
  get pits(): readonly Pit[] { return this._pits; }
  get pads(): readonly Pad[] { return this._pads; }

  private _bed: RoadBed | null = null;
  /** The road's bench, cut banks and fill slopes (sim/roadBed.ts); null: no road built yet. */
  setRoadBed(bed: RoadBed | null): void { this._bed = bed && !bed.empty ? bed : null; }
  get roadBed(): RoadBed | null { return this._bed; }
  private _county: RoadBed | null = null;
  private _countyY: ((z: number) => number | null) | null = null;
  /** The county road's own bench (sim/countyBed.ts), cut into the ground before the pads and the drive's bed; `profile` gives its height along z. */
  setCountyBed(bed: RoadBed | null, profile?: { z0: number; step: number; y: Float64Array }): void {
    this._county = bed && !bed.empty ? bed : null;
    this._countyY = profile ? (z: number) => { const f = (z - profile.z0) / profile.step; if (f < 0 || f > profile.y.length - 1) return null; const i = Math.min(profile.y.length - 2, Math.floor(f)); return profile.y[i] + (profile.y[i + 1] - profile.y[i]) * (f - i); } : null;
  }
  get county(): RoadBed | null { return this._county; }
  private _side: RoadBed | null = null;
  /** The bench of a corner lot's second road. */
  setSideBed(bed: RoadBed | null): void { this._side = bed && !bed.empty ? bed : null; }
  /** The natural ground with the county's own roads graded into it: what the drive, the pads and the player's walls meet. */
  countyGround(x: number, z: number, h: number): { h: number; cleared: boolean } {
    let y = h, cleared = false;
    for (const bed of [this._county, this._side]) {
      if (!bed) continue;
      const b = bed.bbox;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const r = bed.apply(x, z, y);
      y = r.h; cleared ||= r.cleared;
    }
    return { h: y, cleared };
  }
  /** The county road's designed surface height at z (null beyond the graded stretch). */
  countyProfileY(z: number): number | null { return this._countyY ? this._countyY(z) : null; }

  /** Can anything graded (a pad's skirt, a road's banks, a berm or ditch, a cutting, a pit) reach (x, z), where the natural ground stands at `h`? False promises `sample` is `natural` there; true may be a near miss. */
  regraded(x: number, z: number, h: number): boolean {
    const inBox = (b: readonly [number, number, number, number]): boolean => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
    for (const bed of [this._county, this._side, this._bed]) if (bed && inBox(bed.bbox)) return true;
    // (a skirt's wobble widens it by up to 28 percent)
    for (const p of this._pads) { const r = Math.max(p.skirt * 1.3, p.bank ? Math.max(...p.bank.reach) : 0); if (x > p.x0 - r && x < p.x1 + r && z > p.z0 - r && z < p.z1 + r) return true; }
    for (const w of this._works) if (inBox(w.bbox!)) return true;
    for (const c of this._cuts) if (inBox(c.bbox!)) return true;
    for (const p of this._pits) if (Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1, 0) <= pitReach(Math.max(0, h - p.floor))) return true;
    return false;
  }

  sample(x: number, z: number): ParcelSample {
    const s = this.natural(x, z);
    if (this._county || this._side) { const r = this.countyGround(x, z, s.h); s.h = r.h; if (r.cleared) s.forest = 0; }
    const hBeforePads = s.h;
    // a gentle pad's skirt never changes what is water and what is bank, and never stands up as a wall over the water (Overlap 102: a root cellar's earth skirt 2 u from the creek raised the
    // bank edge and left a sharp V in the waterline): its effect fades out over the bank, nothing within PAD_BANK_KEEP of the channel edge is graded, and channel ground below the water
    // level is never raised above it nor bank ground cut below it. (A dome's embankment keeps its own cone; domes stay 2.5 u off the water.)
    let cf = 1, wy = -50, gentle = false;
    if (this._pads.length) {
      const c = this.creek, dz = creekDist(c, x, z);
      wy = creekY(c, x, z);
      if (wy > -40 && dz < c.halfWidth + PAD_CREEK_REACH) cf = sstep(c.halfWidth + PAD_BANK_KEEP, c.halfWidth + PAD_BANK_KEEP + PAD_BANK_EASE, dz);
    }
    for (const p of this._pads) {
      if (p.bank && cf > 0) s.h += (bankedGround(p, x, z, s.h) - s.h) * cf;
      let d = Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0));   // (the distance to the rect: round corners, not a square-cornered ramp)
      if (d > 0 && !p.slope) d /= 1 + 0.14 * (1 + Math.sin(x * 5.3 + z * 3.1) * Math.sin(z * 4.7 - x * 2.3));   // (a slow wobble in the foot line, so the skirt is not a ruled rectangle: it only ever widens, up to 28 percent, so no bank gets steeper; an embankment keeps its cone)
      if (d >= p.skirt) continue;
      let k: number;
      if (p.slope) {
        // an embankment: the natural ground held inside a cone around the pad's level that opens at this grade from its edge (so the bank is never steeper than `slope`, and ground already gentler keeps its own shape), faded out over the last fifth of the skirt
        const lim = p.slope * d, soft = 0.12, h0 = s.h;
        const eased = -softMax(-softMax(h0, p.y - lim, soft), -(p.y + lim), soft);
        const fade = 1 - sstep(p.skirt * 0.8, p.skirt, d);
        s.h = h0 + (eased - h0) * fade;
        k = Math.min(1, Math.abs(s.h - h0) / (Math.abs(p.y - h0) + 0.05));
      } else {
        k = (1 - sstep(0, p.skirt, d)) * cf;
        s.h += (p.y - s.h) * k;
        gentle = true;
      }
      s.forest *= 1 - k;
    }
    if (gentle && cf < 1 && s.h !== hBeforePads) {
      if (hBeforePads < wy) { if (s.h > hBeforePads) s.h = hBeforePads; }
      else if (s.h < wy + 0.004) s.h = wy + 0.004;
    }
    // (the road's bench and banks come after the pads: a pad's skirt that reaches the road eases into the road's banks, and never re-grades the road itself, which kept its own level)
    const bed = this._bed;
    if (bed) {
      const b = bed.bbox;
      if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) {
        const r = bed.apply(x, z, s.h);
        s.h = r.h;
        if (r.cleared) s.forest = 0;
      }
    }
    // (the gate garage and the motor court stand on the lane itself: the bench is levelled under them and eases back into the road over their skirt)
    for (const p of this._pads) {
      if (!p.lane) continue;
      const d = Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0));
      if (d >= p.skirt) continue;
      s.h += (p.y - s.h) * (1 - sstep(0, p.skirt, d));
    }
    for (const w of this._works) {
      const b = w.bbox!;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (w.creekSkip && creekDist(this.creek, x, z) < this.creek.halfWidth + CREEK_MOAT_MARGIN) continue;
      if (w.channel) {
        const h1 = moatHeight(w.channel, x, z, s.h, w.k, w.gates);
        if (h1 !== s.h) { s.h = h1; s.forest = 0; }
        continue;
      }
      const dy = earthworkOffset(w, x, z);
      if (dy !== 0) { s.h += dy; s.forest = 0; }
    }
    for (const c of this._cuts) {
      const b = c.bbox!;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const r = cuttingApply(c, x, z, s.h);
      if (r.k > 0) { s.h = r.h; s.forest *= 1 - Math.min(1, r.k * 1.5); }
    }
    for (const p of this._pits) {
      const d = Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1, 0);
      const reach = pitReach(Math.max(0, s.h - p.floor));
      if (d > reach) continue;
      s.forest = 0;
      if (p.k <= 0) continue;
      // the cut: floor inside, a 1 : 1 batter up to the ground outside
      const cut = Math.min(s.h, p.floor + d);
      s.h += (cut - s.h) * p.k;
    }
    return s;
  }

  height = (x: number, z: number): number => this.sample(x, z).h;

  /** Mean natural height over a rect (pad level for a new building). */
  padHeight(x0: number, z0: number, x1: number, z1: number): number {
    return padMean((x, z) => this.naturalH(x, z), x0, z0, x1, z1);
  }

  /** Is (x, z) in the creek channel (below its water line)? */
  isCreek(x: number, z: number): boolean {
    if (this.pond && this.pondOff(x, z) < 0) return true;
    // (the height is most of the cost, and away from a creek there is nothing to hold it against: `creekYNear` gives CREEK_FAR_Y, under any ground)
    const cy = creekYNear(this.creek, x, z), lake = this.lot?.lake;
    if (!lake && cy <= CREEK_FAR_Y) return false;
    const h = this.naturalH(x, z);
    return (!!lake && h < TOWN_Y + lake.y + 0.02) || h < cy - 0.01;
  }

  /** Water with a drawn surface: the lake, the pond, or the creek's own channel within `pad` of its edge (a low pocket below the creek's level somewhere else is a dip, not water). */
  openWater(x: number, z: number, pad = 0.6): boolean {
    return this.isCreek(x, z) && (this.lakeY !== null || this.pondOff(x, z) < 0 || (creekY(this.creek, x, z) > -40 && creekDist(this.creek, x, z) < this.creek.halfWidth + pad));
  }
  /** The water level that belongs to (x, z): the lake's, the pond's in and beside it, else the creek's. */
  waterLevel(x: number, z: number): number { return this.lakeY ?? (this.pond && this.pondOff(x, z) < 1.5 ? this.pond.y : creekY(this.creek, x, z)); }

  /** The lake's water plane (world y), or null. */
  get lakeY(): number | null { return this.lot?.lake ? TOWN_Y + this.lot.lake.y : null; }
}
