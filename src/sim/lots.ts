/**
 * Lot archetypes (docs/DECISIONS.md, "Varied lots and elevations"): the shape
 * of the ground a listing sits on. A mountain or hill listing is one of eight
 * kinds, each a pure, seeded height function over the home rect:
 *
 *  - ridge     a ridge-top knoll: a rounded crest with a small flat top and rock outcrops;
 *  - hillside  a slope climbing away from the road, in benches and shallow gullies, a creek down the fall line sometimes;
 *  - bench     benchland above a river: the cut bank, one broad flat bench, then the hill behind;
 *  - gorge     a creek in a canyon, rims on both sides (typical 30-80 m deep; the outliers 150-300 m);
 *  - mesa      a flat-topped tongue with cliffs on three sides that slopes down to the road (a butte, with a switchback
 *              road, in the outlier);
 *  - saddle    a pass between two peaks, with a spring;
 *  - bluff     a flat upland ending in a steep bluff over a lake;
 *  - island    an island (or peninsula) in a lake, reached by a causeway from the road side.
 *
 * Heights are world units (1 u ≈ 6 m) of relief above the regional datum
 * (TOWN_Y); the lake level is -0.3. `lotField` also gives the creek (its bed
 * never rises downstream, so water always runs downhill), the lake and the
 * causeway. `lotStats` reads slope, pads (flat enough to build on), the access
 * grade from the road, the cliffs and the aspect, for the listing card and the
 * slope-driven costs. Pure; no three.js.
 */
import { creekDist, creekU, creekV, creekXZ, frameAt, type CreekFrame } from './creekLine';
import { createNoise2D } from 'simplex-noise';
import { mulberry32 } from './rng';
import type { Rect } from './land';

export type LotKind = 'ridge' | 'hillside' | 'bench' | 'gorge' | 'mesa' | 'saddle' | 'bluff' | 'island' | 'plateau' | 'canyon_mouth' | 'alpine_bowl' | 'river_bend' | 'lake_cove' | 'forest_clearing';
export const LOT_KINDS: readonly LotKind[] = ['ridge', 'hillside', 'bench', 'gorge', 'mesa', 'saddle', 'bluff', 'island', 'plateau', 'canyon_mouth', 'alpine_bowl', 'river_bend', 'lake_cove', 'forest_clearing'];

export const LOT_NAME: Record<LotKind, string> = {
  ridge: 'Ridge-top knoll', hillside: 'Hillside', bench: 'Valley bench', gorge: 'Gorge & creek bed',
  mesa: 'Mesa', saddle: 'Saddle & pass', bluff: 'Lakeshore bluff', island: 'Island',
  plateau: 'Plateau & valley', canyon_mouth: 'Canyon mouth', alpine_bowl: 'Alpine bowl', river_bend: 'River bend meadow', lake_cove: 'Lake cove', forest_clearing: 'Forest clearing',
};

/** One line for the listing card and the Field Guide: what the ground is like and where a compound goes on it. */
export const LOT_BLURB: Record<LotKind, string> = {
  ridge: 'A rounded crest with a small flat top and rock outcrops: windy and far-seeing, with the water far below.',
  hillside: 'A slope that climbs away from the road in benches and shallow gullies; some have a creek down the fall line, and one in eight a rock face over a level shelf.',
  bench: 'Benchland above a river: the cut bank, one broad flat bench, then the hill behind. The creek is close and floods its floor.',
  gorge: 'A creek in a canyon with rims on both sides: little flat ground, steep walls, and water that never fails.',
  mesa: 'A flat-topped tongue with cliffs on three sides that slopes down to the road; the extreme ones are a butte with no ramp.',
  saddle: 'A pass between two peaks with a spring: a natural choke, and a wind that never stops.',
  bluff: 'A flat upland ending in a steep bluff over a lake: water and a view, and a drop to keep children from.',
  island: 'An island or peninsula in a lake, reached by a causeway: one way on, one way out.',
  canyon_mouth: 'Where a creek leaves its canyon: rock walls on three sides, a flat bench above the creek at the mouth, and open land running out to the road.',
  alpine_bowl: 'A high horseshoe bowl under a rock headwall with a small tarn on its floor, open on the road side: cold, snowy, sheltered from the north and west.',
  river_bend: 'A broad meadow on a terrace inside a bend of a river, a steep bluff behind it on the north and the flood plain below: rich bottom land, and the water close.',
  lake_cove: 'A sheltered cove of a lake: a gently shelving beach and meadow between two rocky headlands, the water to the west and the road to the east.',
  forest_clearing: 'An open glade ringed by dense forest, a small creek crossing it: sheltered from the wind, short sightlines, strong lumber, and little ground for a field.',
  plateau: 'A sheer plateau wall to the north and a flat, open valley floor in front of it: the sheltered place to build, backed by rock and out of the north wind.',
};

/** What is saved with a listing: enough to rebuild the same ground. */
export interface LotSpec {
  kind: LotKind;
  seed: number;
  /** Drop across the parcel, world units (5-13 typical; 25-50 for the outliers). */
  relief: number;
  /** One of the special listings (cliffs, gorges): 150-300 m of relief. */
  outlier: boolean;
  /** Altitude of the camp-level ground above sea level, m. */
  elevM: number;
  /** Mirrors the layout (the high side north or south, the bench on the other bank); a hillside with flip -1 falls away from the road. */
  flip: 1 | -1;
  /** A creek runs down the hillside (the bench and the gorge always have one; the rest never). */
  creek?: boolean;
  /** A hillside, ridge or bench with a cutbank: a rock face notched across the slope above a level shelf (the camp bench cut into the mountain; on a ridge or bench the face stands to the north). Absent = no face, as before. */
  cutbank?: boolean;
  /** The whole shape turned a quarter about the middle of the lot, so what stood on the north side stands at the back and the road is reached across it (square lots; sim/layout.ts). */
  turn?: boolean;
  /** The shape mirrored north to south (the wall on the other side). */
  mirror?: boolean;
}

/** What makes two lots the same ground: every cache of a lot's field or of what is read from it keys on this (never on a hand-picked list of fields: `turn` and `mirror` were missed that way). */
export const lotKey = (spec: LotSpec, h: Rect): string => `${JSON.stringify([spec.kind, spec.seed, spec.relief, spec.flip, !!spec.creek, !!spec.cutbank, !!spec.outlier, !!spec.turn, !!spec.mirror])}:${h.x0},${h.z0},${h.x1},${h.z1}`;

export interface LotField {
  spec: LotSpec;
  rect: Rect;
  /** Relief above the datum at (x, z), units. */
  h(x: number, z: number): number;
  /** Creek centerline z at x, and its bed level (non-increasing eastward). Null: no running water on the place. */
  creek: { zAt(x: number): number; bedY(x: number): number; halfWidth: number; frame?: CreekFrame | null } | null;
  /** Still water: the plane's level in the same frame (the lake, for the bluff and the island). */
  lake: { y: number } | null;
  /** A raised strip across the water to the island: its center line and half width. */
  causeway: { pts: Array<[number, number]>; halfW: number; top: number } | null;
  /** Where the camp likes to be when it is not the biggest flat (the island, the knoll's crown): null = the biggest pad. */
  homeSpot: [number, number] | null;
  /** Where the camp likes to be when the biggest flat is not the place (the plateau's valley floor at the foot of its wall: the flat is 25 u wide, the shelter is at the wall). Null: the biggest pad. */
  campAt: [number, number] | null;
  /** A spring on the ground (the saddle). */
  spring: [number, number] | null;
  /** 0-1: how open the ground is where the forest ring stops (the forest clearing: 1 in the glade, 0 under the trees); null: the region's own cover. */
  open: ((x: number, z: number) => number) | null;
  /** 0-1: how much of this ground is bare rock (cliffs, outcrops, scree) before slope is considered. */
  rock(x: number, z: number): number;
  /** Which way the main fall faces, radians (0 = east, π/2 = south). */
  fall: number;
}

export const LAKE_Y = -0.3;

/** Where the trees stop, by region (m above sea level; 9999: the region's hills never reach it). */
export function treeLineM(region: string): number {
  return region === 'mountain_west' ? 3050 : region === 'pnw' ? 1750 : region === 'appalachia' ? 1950 : 9999;
}

/** Altitude of the camp-level ground on the region's hill lots, m above sea level [min, max]. */
export const ALT_RANGE: Record<string, [number, number]> = {
  mountain_west: [1350, 2700], appalachia: [250, 1100], pnw: [80, 1500],
};
const ROAD_Y = 0.3;
const PARCEL = 67;

const sst = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Terraced staircase: flats with short risers (riser share `r` of each step). */
const terrace = (u: number, r: number): number => { const k = Math.floor(u); return k + sst(1 - r, 1, u - k); };
/** Polynomial smooth minimum (blend width k). */
const smin = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** Linear in the range, saturating softly outside it. */
const soft = (T: number, lo: number, hi: number): number => T > hi ? hi + 0.3 * Math.tanh((T - hi) / 0.3) : T < lo ? lo + 0.3 * Math.tanh((T - lo) / 0.3) : T;

/** Make a non-increasing (eastward) bed table of a raw bed function, 1 u apart. */
function monotoneBed(raw: (x: number) => number): (x: number) => number {
  const X0 = -80, N = 240, tab: number[] = [];
  let lo = Infinity;
  for (let i = 0; i <= N; i++) { lo = Math.min(lo, raw(X0 + i)); tab.push(lo); }
  return (x: number) => { const u = clamp(x - X0, 0, N - 1e-6), i = Math.floor(u), f = u - i; return tab[i] * (1 - f) + tab[i + 1] * f; };
}

export function lotField(spec: LotSpec, rect: Rect): LotField {
  const rnd = mulberry32(spec.seed * 2654435761 + 17);
  const noise = createNoise2D(mulberry32(spec.seed * 40503 + 5));
  const n = (x: number, z: number, s: number, o = 0) => noise(x * s + o, z * s - o);
  const w = rect.x1 - rect.x0, hz = rect.z1 - rect.z0, cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const L = Math.min(w, hz), R = spec.relief, flip = spec.flip;
  const out: LotField = { spec, rect, h: () => 0, creek: null, lake: null, causeway: null, homeSpot: null, campAt: null, spring: null, open: null, rock: () => 0, fall: 0 };
  let raw: (x: number, z: number) => number = () => 0;
  let rock: (x: number, z: number) => number = () => 0;
  /** A north scarp on a ridge or a bench: `aOf` runs along the face, `pOf` across it (growing to the south, downhill), `pt` is the inverse, `pc` the face line. */
  let scarp: { aOf: (x: number, z: number) => number; pOf: (x: number, z: number) => number; pt: (a: number, p: number) => [number, number]; pc: number; Hc: number } | null = null;
  const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();

  switch (spec.kind) {
    case 'ridge': {
      // (a ridge with a north scarp always runs east-west, so its south flank has a shelf to cut and the face stands to the north)
      const al = (r1 - 0.5) * 1.1 + (r2 < 0.5 && !spec.cutbank ? Math.PI / 2 : 0), ca = Math.cos(al), sa = Math.sin(al);
      const La = L * (0.95 + 0.3 * r3), Lb = L * (0.36 + 0.08 * r4), Hc = R / 0.8, ph = r2 * 6.28;
      out.fall = Math.atan2(sa, ca) + Math.PI / 2;
      raw = (x, z) => {
        const a = (x - cx) * ca + (z - cz) * sa, b = -(x - cx) * sa + (z - cz) * ca;
        const crest = Math.exp(-((b / Lb) ** 2)) * (0.8 + 0.2 * Math.cos(a / (0.33 * L) + ph)) * Math.exp(-((a / La) ** 4));
        // a small flat top: the crest is clipped and the rest of it eased
        const top = 0.86, g = crest < top ? crest : top + (crest - top) * 0.2;
        const outcrop = crest > 0.7 ? 0.1 * R * (0.5 + 0.5 * n(x, z, 0.35, 3)) * sst(0.7, 0.9, crest) : 0;
        return 0.45 + Hc * g + outcrop + 0.05 * R * n(x, z, 0.09, 1) + 0.18 * R * clamp((PARCEL - x) / PARCEL, 0, 1.4);
      };
      rock = (x, z) => { const a = (x - cx) * ca + (z - cz) * sa, b = -(x - cx) * sa + (z - cz) * ca; const crest = Math.exp(-((b / Lb) ** 2)) * Math.exp(-((a / La) ** 4)); return sst(0.8, 0.95, crest) * (0.6 + 0.4 * n(x, z, 0.25, 9)); };
      if (spec.cutbank) scarp = {
        aOf: (x, z) => (x - cx) * ca + (z - cz) * sa, pOf: (x, z) => -(x - cx) * sa + (z - cz) * ca,
        pt: (a, p) => [cx + a * ca - p * sa, cz + a * sa + p * ca], pc: 0.1 * L, Hc: 1.3 + 0.7 * r4 + 0.03 * R,
      };
      break;
    }
    case 'hillside': {
      // falls toward the road (east) within ±40°, or (flip) away from it
      const phi = (r1 - 0.5) * 1.4 + (flip < 0 ? Math.PI : 0), cf = Math.cos(phi), sf = Math.sin(phi);
      const steps = 2 + Math.floor(r2 * 1.99), riser = 0.45 + 0.15 * r3, tb = 0.45 + 0.3 * r4;
      out.fall = phi;
      const base = (x: number, z: number) => {
        const p = (x - cx) * cf + (z - cz) * sf, b = -(x - cx) * sf + (z - cz) * cf;
        const T = 0.5 - p / L;
        const Tt = soft(T, -0.7, 1.7), Tb = lerp(Tt, terrace((Tt + 0.7) * steps, riser) / steps - 0.7, tb);
        const gully = 0.07 * R * (1 - Math.abs(n(b, p, 0.09, 4))) ** 3;
        return R * (Tb + 1.0) - gully + 0.05 * R * n(x, z, 0.1, 2) + 0.02 * R * n(x, z, 0.4, 8);
      };
      raw = base;
      if (spec.creek && flip > 0 && Math.cos(phi) > 0.6) {
        // a creek down the fall line: its bed is the ground along the line less half a unit, never rising downstream
        const tn = Math.tan(phi), z0c = cz + (r2 - 0.5) * 0.3 * L, pc = r3 * 6.28;
        const zc = (x: number) => z0c + (x - cx) * tn + 2.2 * Math.sin(x / 17 + pc);
        const bed = monotoneBed(x => base(x, zc(x)) - 0.55);
        out.creek = { zAt: zc, bedY: bed, halfWidth: 0.6 };
        raw = (x, z) => {
          const d = Math.abs(z - zc(x)) * Math.cos(phi), valley = bed(x) + 0.3 + 0.3 * d ** 1.15;
          return smin(base(x, z), valley, 0.7);
        };
      }
      rock = (x, z) => sst(0.6, 0.9, Math.abs(n(x, z, 0.12, 5))) * 0.5;
      if (spec.cutbank && !spec.creek) {
        // a cutbank: a rock face across the slope with a level shelf at its foot (the bench a compound is notched into).
        // q = distance downhill of the face line (units): the ground uphill of it is lifted by Hc over FW (the face, ragged at its
        // crest), and the shelf, SW wide, is cut level at the slope's own height at its middle.
        const FW = 0.45, SW = 0.16 * L + 2, Hc = 1.5 + 0.8 * r4 + 0.04 * R, pc = (-0.1 + 0.08 * (r3 - 0.5)) * L;
        const pOf = (x: number, z: number) => (x - cx) * cf + (z - cz) * sf, bOf = (x: number, z: number) => -(x - cx) * sf + (z - cz) * cf;
        const prior = raw;
        const shelfY = (b: number) => prior(cx + (pc + SW * 0.5) * cf - b * sf, cz + (pc + SW * 0.5) * sf + b * cf);
        const shelfW = (q: number) => sst(-0.3, 0.1, q) * (1 - sst(SW, SW + 1.8, q));
        raw = (x, z) => {
          const p = pOf(x, z), b = bOf(x, z), q = p - pc, rag = 0.12 * n(b, 7, 0.4, 11);
          const h = prior(x, z) + Hc * (1 - sst(-FW + rag, rag, q));
          return lerp(h, shelfY(b), shelfW(q));
        };
        const prevRock = rock;
        rock = (x, z) => { const q = pOf(x, z) - pc; return Math.max(prevRock(x, z), q < 0.1 && q > -3.2 ? 0.95 : 0); };
      }
      break;
    }
    case 'bench': {
      // a valley running east-west with the river on one side of the lot; the bench above it
      // (a bench with a north scarp has its river to the south and the hill, and the face, behind it to the north)
      const sg = spec.cutbank ? -1 : flip, B = R * 0.65, fp = 1.6 + r1, rw = B / 0.55, bw = 0.45 * L, dr = fp + rw + bw / 2;
      const zr = cz - sg * dr, A1 = 2 + 2 * r2, p1 = r3 * 6.28, g = 0.016 + 0.01 * r4;
      const zc = (x: number) => zr + A1 * Math.sin(x / 21 + p1) + 0.8 * n(x, 0, 0.05, 6);
      const bed = monotoneBed(x => Math.max(0.2, 1.6 - g * (x - 75)));
      out.creek = { zAt: zc, bedY: bed, halfWidth: 0.7 };
      out.fall = 0;
      raw = (x, z) => {
        const q = sg * (z - zc(x)), ground = bed(x) + 0.35;
        let y: number;
        if (q < 0) y = sst(0, 15, -q) * (B * 0.9) + 0.04 * (-q); // the far bank: up to the next hill
        else if (q < fp) y = 0;
        else if (q < fp + rw) y = B * sst(0, 1, (q - fp) / rw) * 0.85 + B * 0.15 * ((q - fp) / rw);
        else if (q < fp + rw + bw) y = B + 0.02 * (q - fp - rw) + 0.12 * R * 0.15 * n(x, z, 0.12, 2);
        else y = B + 0.02 * bw + 0.3 * (q - fp - rw - bw) * (1 - 0.35 * sst(10, 40, q - fp - rw - bw));
        return ground + y + 0.05 * R * n(x, z, 0.08, 3) * sst(fp, fp + 3, q);
      };
      rock = (x, z) => { const q = sg * (z - zc(x)); return q > fp && q < fp + rw ? 0.7 * (0.5 + 0.5 * n(x, z, 0.3, 1)) : q < 0 ? 0.3 : 0; };
      // the face stands across the broad bench, 0.72 of its width back from the river, with the rest of the bench as the shelf at its foot
      if (spec.cutbank) scarp = { aOf: x => x, pOf: (x, z) => z - zc(x), pt: (a, p) => [a, zc(a) + p], pc: -(fp + rw + 0.72 * bw), Hc: 2 + r4 + 0.04 * R };
      break;
    }
    case 'gorge': {
      const D = R, fw = D > 18 ? 0.9 : 1.2 + 1.2 * (1 - D / 18), wwL = D * (D > 18 ? 0.85 : 0.75), wwR = D * (D > 18 ? 1.3 : 1.7);
      const zr = cz + (r1 - 0.5) * 0.25 * L, A1 = (D > 18 ? 2 : 3) + 2 * r2, p1 = r3 * 6.28, g = (D > 18 ? 0.035 : 0.022) + 0.012 * r4;
      const zc = (x: number) => zr + A1 * Math.sin(x / 19 + p1) + 1.2 * n(x, 0, 0.05, 6);
      const bed = monotoneBed(x => Math.max(0.2, 0.7 - g * (x - 75)));
      out.creek = { zAt: zc, bedY: bed, halfWidth: Math.min(1.1, 0.5 + D * 0.02) };
      out.fall = 0;
      raw = (x, z) => {
        const dz = z - zc(x), side = dz * flip < 0 ? 0 : 1;
        const ww = side ? wwR : wwL;
        const js = Math.min(D, 14) / 6, jag = js * 0.9 * n(x, z, 0.075, 2) + 0.25 * js * n(x, z, 0.21, 7);
        const d = Math.max(0, Math.abs(dz) - fw + (side ? jag : 0.5 * jag));
        const t = clamp(d / ww, 0, 1);
        // a cliff in the middle of the wall with a talus apron at its foot, and a few ledges
        const prof = 0.12 * t + 0.88 * sst(0.1, 0.9, t), ledge = side ? 0.22 : 0.08;
        const wall = lerp(prof, terrace(t * 4, 0.5) / 4, ledge);
        const rim = D * (1 + 0.12 * n(x, 0, 0.04, 3)) + 0.05 * Math.max(0, d - ww) + 0.04 * Math.min(R, 10) * n(x, z, 0.1, 1);
        return bed(x) + 0.25 + wall * rim;
      };
      rock = (x, z) => { const d = Math.abs(z - zc(x)); const t = clamp((d - fw) / (flip * (z - zc(x)) < 0 ? wwL : wwR), 0, 1); return sst(0.08, 0.3, t) * (1 - sst(0.95, 1.05, t)) * (0.7 + 0.3 * n(x, z, 0.3, 8)); };
      break;
    }
    case 'mesa': {
      const butte = spec.outlier;
      // the tongue: from its west cliff (x = xw) east to the road, easing down; cliffs on the north and south sides
      const gr = 0.17, xw = rect.x0 + 0.1 * w * r2;
      // the cliff stands 65 % of the relief; on a small lot it is cut down to what leaves the top a flat stretch before the ramp to the road
      const T = butte ? R : Math.min(R * 0.65, gr * 0.55 * (PARCEL - xw - 3));
      const Tn = Math.min(T, 8);   // (the noise on the top stays the size of a hill, however high the cliff)
      const run = butte ? 20 : T / gr, xr0 = Math.max(xw + 3, PARCEL - run - 3);
      const half = (0.3 + 0.1 * r1) * hz, cw = T * 0.42 + 0.5, sw = T * 1.5 + 2;
      out.fall = 0;
      const topH = (x: number) => (x < xr0 ? T : T * (1 - (butte ? sst(xr0, PARCEL + 4, x) : (x - xr0) / (PARCEL - xr0 + 3))));
      raw = (x, z) => {
        const wob = 1.5 * n(x, z, 0.07, 3) + 0.6 * n(x, z, 0.22, 5);
        const dz = Math.abs(z - cz) - half + wob, dx = xw - x + wob;
        const sd = Math.max(dz, dx);   // > 0 outside the tongue
        const top = topH(Math.min(x, PARCEL + 3)) + 0.02 * Tn * n(x, z, 0.15, 2);
        if (sd <= 0) return 0.3 + Math.max(top, 0.1) + 0.04 * Tn * n(x, z, 0.3, 4);
        // cliff down to 45% then talus to the plain
        const cliffTo = 0.42, t1 = clamp(sd / cw, 0, 1), t2 = clamp((sd - cw) / sw, 0, 1);
        const f = sd < cw ? 1 - (1 - cliffTo) * sst(0, 1, t1) : cliffTo * (1 - sst(0, 1, t2) ** 0.8);
        return 0.3 + Math.max(top, 0.1) * f + 0.03 * Tn * n(x, z, 0.2, 6) * (1 - f);
      };
      rock = (x, z) => {
        const wob = 1.5 * n(x, z, 0.07, 3), dz = Math.abs(z - cz) - half + wob, dx = xw - x + wob, sd = Math.max(dz, dx);
        return sd > -0.5 && sd < cw + sw * 0.45 ? 0.85 : sd > -4 ? 0.2 : 0;
      };
      break;
    }
    case 'saddle': {
      const Hs = R / 0.485, ax = r1 < 0.5 ? 1 : -1;
      out.fall = 0;
      out.spring = [cx + 3 * ax, cz + 2 * (r2 - 0.5)];
      raw = (x, z) => {
        const rz = 0.35 + 0.65 * Math.min(1.3, (Math.abs(z - cz) / (0.6 * L)) ** 1.6);
        const fx = Math.exp(-(((x - cx) / (1.5 * L)) ** 2));
        return 0.4 + Hs * rz * fx * (0.97 + 0.06 * n(x, z, 0.06, 1)) + 0.04 * R * n(x, z, 0.12, 5) + 0.012 * (cx - x);
      };
      rock = (x, z) => { const rz = Math.abs(z - cz) / (0.6 * L); return sst(0.8, 1.1, rz) * 0.5 * (0.6 + 0.4 * n(x, z, 0.2, 6)); };
      break;
    }
    case 'bluff': {
      const Bh = R, xb0 = cx - (0.12 + 0.1 * r1) * w, wob = 4 + 3 * r2, ph = r3 * 6.28;
      out.fall = Math.PI;
      out.lake = { y: LAKE_Y };
      const xb = (z: number) => xb0 + wob * Math.sin(z / 14 + ph) + 2 * n(z, 0, 0.07, 4);
      const bf = Bh / 0.85;
      raw = (x, z) => {
        const e = xb(z) - x;                       // distance west of the bluff edge (>0 over the water side)
        const lakeM = 1 - sst(46, 72, Math.abs(z - cz));   // the lake closes at its north and south ends
        const up = LAKE_Y + Bh + 0.03 * (x - xb(z)) + 0.04 * Math.min(R, 10) * n(x, z, 0.1, 2) + 0.03 * Math.min(R, 10) * n(x, z, 0.3, 3);
        if (e <= 0) return up;
        // the face drops from the upland to the shelf, then the bed; the lake closes at its north and south ends (the face eases out)
        const face = LAKE_Y + 0.25 + (up - LAKE_Y - 0.25) * (1 - sst(0, bf, e)) * (1 + 0.2 * n(x, z, 0.18, 7) * sst(0, 3, e) * Math.min(1, 10 / Bh));
        const bed = LAKE_Y + 0.25 - 2.85 * sst(bf + 1, bf + 11, e) * (1 - sst(80, 96, e));
        const land = e < bf + 1 ? face : bed + 0.5 * sst(86, 100, e);
        return lerp(up, land, lakeM);
      };
      rock = (x, z) => { const e = xb(z) - x; return e > -1 && e < bf + 1 ? 0.55 * (0.5 + 0.5 * n(x, z, 0.25, 1)) : 0; };
      break;
    }
    case 'island': {
      const peninsula = rect.x1 - rect.x0 < 30;
      const ri = (peninsula ? 0.3 : 0.27) * L, gap = clamp(3.5 + 4 * r1, 3, 7);
      const icx = Math.min(cx - 0.08 * w, 64 - ri - gap), icz = cz + (r2 - 0.5) * 0.15 * hz, xm = Math.min(65.5, icx + ri + gap);
      const Hi = Math.min(R * 0.9, ri * 0.1), lcx = (icx - ri * 1.6 + xm) / 2, ax = (xm - (icx - ri * 1.6)) / 2, az = Math.max(ri * 2.2, 0.62 * hz);
      out.fall = 0;
      out.lake = { y: LAKE_Y };
      const zc = icz + 1.2 * Math.sin(r3 * 6.28);
      const top = LAKE_Y + 0.5;
      out.homeSpot = [icx, icz];
      out.causeway = { pts: [[icx + ri * 0.55, zc], [(icx + xm) / 2, zc + 0.8 * Math.sin(r4 * 6.28)], [xm + 2, zc]], halfW: peninsula ? 1.1 : 0.65, top };
      raw = (x, z) => {
        const e = Math.hypot((x - lcx) / ax, (z - icz) / az) + 0.04 * n(x, z, 0.08, 3);
        const bank = ROAD_Y + 0.12 * n(x, z, 0.12, 2);
        const inLake = 1 - sst(0.88, 1.0, e);
        const bed = LAKE_Y - 0.4 - 2.4 * sst(0.0, 0.5, 1 - e) - 0.2 * n(x, z, 0.15, 5);
        let y = lerp(bank, bed, inLake);
        // the island: a knoll with a small flat top and steep banks
        const d = Math.hypot(x - icx, (z - icz) * 0.85) + 1.2 * n(x, z, 0.09, 4), k = clamp(1 - d / ri, 0, 1);
        const island = Hi * sst(0, 0.8, k) * (0.9 + 0.1 * k) + 0.05 * R * n(x, z, 0.2, 6) * k;
        if (k > 0) y = Math.max(y, lerp(y, LAKE_Y + 0.2 + island, sst(0, 0.35, k)));
        // the causeway
        const pts = out.causeway!.pts;
        for (let i = 1; i < pts.length; i++) {
          const [ax2, az2] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax2, dz = bz - az2, l2 = dx * dx + dz * dz;
          const t = clamp(((x - ax2) * dx + (z - az2) * dz) / l2, 0, 1), dd = Math.hypot(x - (ax2 + dx * t), z - (az2 + dz * t));
          const hw = out.causeway!.halfW, add = (top - y) * (1 - sst(hw, hw + 1.3, dd));
          if (add > 0) y += add;
        }
        return y;
      };
      rock = (x, z) => { const d = Math.hypot(x - icx, (z - icz) * 0.85); return d < ri && d > ri * 0.45 ? 0.35 * (0.5 + 0.5 * n(x, z, 0.3, 2)) : 0; };
      break;
    }
    case 'plateau': {
      // a plateau wall across the north and a flat valley floor in front of it (the foot-of-the-cliff place): a sheer face, a short talus apron,
      // then the floor easing down to the road. A west wing turns the corner into a box valley on some listings. The wall is always to the
      // north (the face looks south: sun on the floor, the north wind turned away).
      const T = clamp(R * 0.72, 2.8, 7.5), zw0 = rect.z0 + (0.2 + 0.1 * r1) * hz, bayX = cx + (r2 - 0.5) * 0.5 * w, bayD = 1.5 + 2.5 * r3;
      const wing = r4 < 0.5 && w >= 40, xw0 = rect.x0 + (0.1 + 0.08 * r3) * w;
      const cw = 0.25 * T + 0.6, sw = 0.8 * T + 2, cliffTo = 0.3;   // (a sheer face, then the scree apron at its foot)
      out.fall = 0;
      const wallAt = (x: number, z: number) => zw0 - bayD * Math.exp(-(((x - bayX) / 6) ** 2)) + 1.8 * n(x, 0, 0.05, 3) + 0.7 * n(x, z, 0.2, 5);
      // the camp stands just past the foot of the talus, east of the lot's middle (nearer the road)
      const campX = wing ? Math.max(cx + 0.1 * w, xw0 + 14) : cx + 0.1 * w;
      out.campAt = [campX, wallAt(campX, zw0) + cw + sw + 3];
      const floor = (x: number, z: number) => 0.3 + 0.012 * (PARCEL - x) + 0.02 * R * n(x, z, 0.08, 3);
      raw = (x, z) => {
        const wall = wallAt(x, z);
        let sd = z - wall;   // > 0 on the valley side
        if (wing) sd = Math.min(sd, x - (xw0 + 1.6 * n(z, 0, 0.06, 4) + 0.6 * n(x, z, 0.2, 6)));
        // (the wall eases down toward the county road, so the road does not run through the cliff)
        const top = T * (1 - 0.8 * sst(PARCEL - 16, PARCEL + 2, spec.turn ? cx + (z - cz) : x)) + 0.03 * T * n(x, z, 0.12, 2) + 0.002 * Math.max(0, -sd);
        if (sd <= 0) return floor(x, z) + top;
        const t1 = clamp(sd / cw, 0, 1), t2 = clamp((sd - cw) / sw, 0, 1);
        const f = sd < cw ? 1 - (1 - cliffTo) * sst(0, 1, t1) : cliffTo * (1 - sst(0, 1, t2) ** 0.8);
        return floor(x, z) + top * f;
      };
      rock = (x, z) => {
        let sd = z - wallAt(x, z);
        if (wing) sd = Math.min(sd, x - (xw0 + 1.6 * n(z, 0, 0.06, 4) + 0.6 * n(x, z, 0.2, 6)));
        return sd > -0.5 && sd < cw + 0.2 ? 0.95 : sd >= cw + 0.2 && sd < cw + sw * 0.7 ? 0.8 : sd > -4 ? 0.2 : 0;
      };
      break;
    }
    case 'canyon_mouth': {
      // a creek leaves its canyon: sheer rock walls rise westward on the north and (lower, so the floor keeps its winter sun) the south, the floor between them
      // narrows up the canyon, and at the mouth it opens onto a flat apron that runs out to the road. The creek is cut into the floor; the bench above it is flood-free.
      // The creek is wide enough that the drive crosses it on a bridge or a ford, never a buried culvert.
      const Hc = clamp(R * 1.5, 6, 13), xm = cx + 4 + 6 * r2, zax = cz + (r1 - 0.5) * 0.2 * hz, A1 = 1.2 + 1.2 * r3, p1 = r4 * 6.28, g = 0.02 + 0.01 * r3;
      const zc = (x: number) => zax + A1 * Math.sin(x / 19 + p1) + 0.8 * n(x, 0, 0.05, 6);
      const bed = monotoneBed(x => Math.max(0.2, 0.7 - g * (x - 75)));
      out.creek = { zAt: zc, bedY: bed, halfWidth: 1.1 };
      out.fall = 0;
      const fwAt = (x: number) => 4.5 + 4 * sst(xm - 26, xm + 6, x), wallH = (x: number) => Hc * sst(xm + 4, xm - 8, x);
      out.campAt = [xm + 3, zc(xm + 3) - 0.62 * fwAt(xm + 3)];
      raw = (x, z) => {
        const dz = z - zc(x), ad = Math.abs(dz), Hs = (dz > 0 ? 0.5 : 1) * wallH(x), fw = fwAt(x), ww = 3 + 0.3 * Hs;
        const adj = ad + 0.8 * n(x, z, 0.12, 2) * sst(0, 3, Hs);
        const bench = bed(x) + 0.35 + 0.6 * sst(1.2, 4.5, ad);
        const top = 0.03 * Math.min(20, Math.max(0, adj - fw - ww)) * sst(xm + 8, xm - 6, x);
        return bench + Hs * sst(fw, fw + ww, adj) + top + 0.03 * R * n(x, z, 0.1, 5) * sst(fw, fw + 4, ad);
      };
      rock = (x, z) => {
        const dz = z - zc(x), ad = Math.abs(dz), Hs = (dz > 0 ? 0.5 : 1) * wallH(x), fw = fwAt(x), ww = 3 + 0.3 * Hs;
        return Hs > 1 && ad > fw - 0.5 && ad < fw + ww * 1.6 ? 0.85 : ad < fw ? 0 : 0.1;
      };
      break;
    }
    case 'alpine_bowl': {
      // a cirque: a flat bowl floor with a small tarn, a horseshoe of rock headwall to the north, west and south, and the east (the road side) open
      const bcx = cx - 6 + 4 * r1, bcz = cz + (r2 - 0.5) * 0.2 * hz, Rf = 15 + 4 * r3, Hw = clamp(R * 1.2, 4, 10), ww = 4 + 0.35 * Hw;
      const tx = bcx - 2, tz = bcz + 3, tr = 6 + 2 * r4;
      out.fall = 0;
      out.lake = { y: LAKE_Y };
      const rOf = (x: number, z: number) => Math.hypot(x - bcx, (z - bcz) * 0.85) + 1.2 * n(x, z, 0.1, 2);
      const openOf = (x: number, z: number) => sst(0.45, 0.85, (x - bcx) / Math.max(1, Math.hypot(x - bcx, z - bcz)));
      const rr = Rf - 6.5;
      out.campAt = [bcx - 0.589 * rr, bcz - 0.808 * rr / 0.85];
      raw = (x, z) => {
        const r = rOf(x, z), op = openOf(x, z), d = Math.hypot(x - tx, z - tz);
        const floor = 0.45 + 0.01 * (PARCEL - x) + 0.03 * R * n(x, z, 0.1, 3) - 2.6 * (1 - sst(0, tr, d));
        return floor + Hw * (1 - op) * sst(Rf, Rf + ww, r) + 0.14 * Math.max(0, r - Rf - ww) * (1 - op);
      };
      rock = (x, z) => { const r = rOf(x, z), op = openOf(x, z); return op < 0.6 && r > Rf - 0.5 && r < Rf + ww * 1.3 ? 0.85 : r > Rf ? 0.25 : 0; };
      break;
    }
    case 'river_bend': {
      // a river that meanders across a broad valley: a flood plain by the water, a flood-free terrace meadow above it, a steep bluff on the north and a gentle slope on the south
      const A = 7 + 3 * r1, lam = 34 + 10 * r2, p1 = r3 * 6.28, g = 0.016 + 0.01 * r4, zax = cz + 2;
      const zc = (x: number) => zax + A * Math.sin(x * 6.283 / lam + p1) + 0.8 * n(x, 0, 0.05, 6);
      const bed = monotoneBed(x => Math.max(0.2, 1.6 - g * (x - 75)));
      out.creek = { zAt: zc, bedY: bed, halfWidth: 0.9 };
      out.fall = 0;
      const vN = 22, vS = 26, HN = clamp(R * 1.0 + 1, 3.5, 9), HS = 0.35 * R, wwN = 2.6 + 0.25 * HN, wwS = 16;
      const campX = cx + 8;
      out.campAt = [campX, zax - vN + 8.5];
      raw = (x, z) => {
        const rd = Math.abs(z - zc(x)), dn = zax - z, ds = z - zax, jag = 1.0 * n(x, z, 0.1, 2);
        const bench = bed(x) + 0.35 + 0.6 * sst(1.5, 4.5, rd);
        return bench + HN * sst(vN, vN + wwN, dn + jag) + HS * sst(vS, vS + wwS, ds) + 0.05 * Math.min(20, Math.max(0, dn - vN - wwN)) + 0.05 * Math.min(20, Math.max(0, ds - vS - wwS)) + 0.03 * R * n(x, z, 0.1, 5) * sst(1.5, 5, rd);
      };
      rock = (_x, z) => { const dn = zax - z; return dn > vN - 0.5 && dn < vN + wwN * 1.3 ? 0.8 : 0.1; };
      break;
    }
    case 'lake_cove': {
      // a sheltered cove: the shore bends east into a bay, a shelving beach and a meadow behind it, a rocky headland to the north and south, the lake to the west
      const Hh = clamp(R * 0.8, 3, 7), xs0 = cx - 12 + 4 * r1, bay = 12 + 4 * r2, bw = 11 + 3 * r3;
      out.fall = Math.PI;
      out.lake = { y: LAKE_Y };
      const xs = (z: number) => xs0 + bay * Math.exp(-(((z - cz) / bw) ** 2)) + 1.5 * n(z, 0, 0.08, 4);
      const m = (x: number) => 0.3 + 0.012 * (PARCEL - x);
      const cy = cz - 12;
      out.campAt = [xs(cy) + 9, cy];
      raw = (x, z) => {
        const e = xs(z) - x, dzc = Math.abs(z - cz), hillK = sst(18, 23, dzc) * (1 - sst(38, 62, x)), sh = LAKE_Y + 0.15;
        const land = lerp(sh, m(x), sst(0, 6, -e)) + Hh * hillK + 0.03 * R * n(x, z, 0.1, 2) * sst(2, 8, -e);
        const lakeSide = sh - 2.6 * sst(0, 14, e) + Hh * hillK * (1 - sst(0, 4, e));
        return lerp(land, lakeSide, sst(-1, 2, e) * (1 - sst(30, 38, dzc)));
      };
      rock = (x, z) => { const e = xs(z) - x, dzc = Math.abs(z - cz); return dzc > 17 && e > -10 ? 0.7 : e > -1 && e < 5 ? 0.15 : 0; };
      break;
    }
    case 'forest_clearing': {
      // an open glade in dense forest: a flat meadow floor, a small creek across its south side, and a rim of forested hills all round it (lower toward the road, so
      // the drive does not climb a hill). The rim shelters the floor from the wind and shortens every sightline; the glade is the only open ground there is.
      const gcx = cx + 2 + 3 * r1, gcz = cz + (r2 - 0.5) * 0.12 * hz, Rx = 16 + 4 * r3, Rz = Rx * 0.85, Hr = clamp(R * 0.55, 2.4, 4);
      const A1 = 0.8 + 0.8 * r4, p1 = r1 * 6.28, g = 0.02 + 0.008 * r3;
      const zc = (x: number) => gcz + 0.42 * Rz + A1 * Math.sin(x / 15 + p1) + 0.5 * n(x, 0, 0.05, 6);
      const bed = monotoneBed(x => Math.max(0.2, 0.7 - g * (x - 75)));
      out.creek = { zAt: zc, bedY: bed, halfWidth: 0.4 };
      out.fall = 0;
      const dOf = (x: number, z: number) => Math.hypot((x - gcx) / Rx, (z - gcz) / Rz) + 0.07 * n(x, z, 0.09, 2);
      out.open = (x, z) => 1 - sst(0.88, 1.12, dOf(x, z));
      out.campAt = [gcx + 3, gcz - 0.55 * Rz];
      raw = (x, z) => {
        const ad = Math.abs(z - zc(x)), d = dOf(x, z), east = 1 - 0.8 * sst(48, 64, spec.turn ? cx + (z - cz) : x);
        const floor = bed(x) + 0.35 + 0.5 * sst(0.6, 2.6, ad) + 0.02 * R * n(x, z, 0.1, 3) * sst(0.5, 1, d);
        // (the creek keeps its own valley through the forested rim: the generic channel cut under it would otherwise stand a Hr-deep, vertical-walled slot in the hills where the creek leaves the lot)
        const cv = sst(0.4, 9, ad);
        const rim = (Hr * sst(0.9, 1.3, d) * east + 0.045 * Math.min(14, Math.max(0, (d - 1.7) * Rx)) * east + 0.06 * R * n(x, z, 0.08, 5) * sst(1, 2, d) * east) * cv;
        return floor + rim;
      };
      rock = (x, z) => 0.12 * sst(1.1, 1.8, dOf(x, z)) * (0.5 + 0.5 * n(x, z, 0.3, 1));
      break;
    }
  }

  // the north scarp of a ridge or a bench: the ground north of the face line is lifted into a rock face, and the ground below it is cut to a level shelf
  if (scarp) {
    const sc = scarp, FW = 1.4 + 0.1 * R, SW = 0.16 * L + 2, A0 = -130, NA = 300;
    const prior = raw, priorRock = rock;
    // the shelf's level along the face: the ground at the shelf's middle, smoothed and never changing faster than 4 percent, so it reads as flat
    const tab: number[] = [];
    for (let i = 0; i <= NA; i++) { const [px, pz] = sc.pt(A0 + i, sc.pc + SW * 0.5); tab.push(prior(px, pz)); }
    const mid = Math.round(-A0);
    const sm = tab.map((_, i) => { let a = 0, c = 0; for (let k = -6; k <= 6; k++) { const j = i + k; if (j >= 0 && j <= NA) { a += tab[j]; c++; } } return a / c; });
    for (let i = mid + 1; i <= NA; i++) sm[i] = clamp(sm[i], sm[i - 1] - 0.04, sm[i - 1] + 0.04);
    for (let i = mid - 1; i >= 0; i--) sm[i] = clamp(sm[i], sm[i + 1] - 0.04, sm[i + 1] + 0.04);
    const shelfY = (a: number) => { const u = clamp(a - A0, 0, NA - 1e-6), i = Math.floor(u), f = u - i; return sm[i] * (1 - f) + sm[i + 1] * f; };
    raw = (x, z) => {
      const a = sc.aOf(x, z), q = sc.pOf(x, z) - sc.pc, rag = 0.15 * n(a, 7, 0.4, 11);
      const h = prior(x, z) + sc.Hc * (1 - sst(-FW + rag, rag, q));
      const lw = sst(-FW * 0.55, 0.1, q) * (1 - sst(SW, SW + 6, q)) * (1 - sst(38, 52, Math.abs(a)));
      return lw > 0 ? lerp(h, shelfY(a), lw) : h;
    };
    rock = (x, z) => { const q = sc.pOf(x, z) - sc.pc; return Math.max(priorRock(x, z), q < 0.1 && q > -3.2 ? 0.95 : 0); };
  }

  out.h = raw;
  if (spec.kind === 'canyon_mouth' || spec.kind === 'alpine_bowl' || spec.kind === 'river_bend' || spec.kind === 'lake_cove') {
    // bare rock only where the ground is steep: a pale patch on a gentle grass slope reads as a blob
    const r0 = rock;
    rock = (x, z) => {
      const r = r0(x, z);
      if (r <= 0.05) return r;
      const gx = (raw(x + 1, z) - raw(x - 1, z)) / 2, gz = (raw(x, z + 1) - raw(x, z - 1)) / 2;
      return r * sst(0.25, 0.7, Math.hypot(gx, gz));
    };
  }
  out.rock = rock;
  if (spec.mirror) {
    const flipZ = (x: number, z: number): [number, number] => [x, 2 * cz - z];
    layOver(out, flipZ, flipZ, a => -a);
    if (out.creek) { const zAt0 = out.creek.zAt; out.creek = { ...out.creek, zAt: x => 2 * cz - zAt0(x) }; }
  }
  // (a quarter turn: the shape's north side goes to the back, its road side to the left, its south side to the road)
  if (spec.turn) {
    const fr = { frame: frameAt(cx, cz, -Math.PI / 2) };
    layOver(out, (x, z) => [creekU(fr, x, z), creekV(fr, x, z)], (u, v) => creekXZ(fr, u, v), a => a - Math.PI / 2);
    if (out.creek) out.creek = { ...out.creek, frame: fr.frame };
  }
  return out;
}


/** Lay a finished field over the ground another way: `inv` takes a point of the ground to the shape's own frame, `fwd` the other way, `ang` turns a direction. */
function layOver(f: LotField, inv: (x: number, z: number) => [number, number], fwd: (x: number, z: number) => [number, number], ang: (a: number) => number): void {
  const h = f.h, rock = f.rock, open = f.open;
  f.h = (x, z) => { const [a, b] = inv(x, z); return h(a, b); };
  f.rock = (x, z) => { const [a, b] = inv(x, z); return rock(a, b); };
  if (open) f.open = (x, z) => { const [a, b] = inv(x, z); return open(a, b); };
  if (f.homeSpot) f.homeSpot = fwd(...f.homeSpot);
  if (f.campAt) f.campAt = fwd(...f.campAt);
  if (f.spring) f.spring = fwd(...f.spring);
  if (f.causeway) f.causeway = { ...f.causeway, pts: f.causeway.pts.map(p => fwd(p[0], p[1])) };
  f.fall = ang(f.fall);
}

// ── stats ──

export interface LotStats {
  /** Highest and lowest ground in the rect (relief units), and the drop (m). */
  maxM: number; minM: number; dropM: number;
  /** Mean and 90th-percentile slope (%), and the steepest 3-cell slope (%). */
  meanSlopePct: number; p90SlopePct: number; maxSlopePct: number;
  /** Share of the rect (dry land, not water) flat enough to build on (slope at most 12 %), and the largest connected flat pad (m²). */
  padFrac: number; padM2: number; padCount: number;
  /** Share of the rect on cliff-steep ground (slope over 70 %). */
  cliffFrac: number;
  /** Share of the rect under water. */
  waterFrac: number;
  /** Aspect of the land around the largest pad: which way it faces (radians, 0 east, π/2 south) and the sun it gets (0.75 north-facing .. 1.25 south-facing). */
  aspect: number; sun: number;
  /** The road to the biggest pad: length (m), the steepest 60 m stretch (%), the average (%), and the climb (m). */
  accessM: number; accessMaxPct: number; accessAvgPct: number; accessRiseM: number;
  /** Where the best pad is (x, z). */
  pad: [number, number];
  /** The creek's fall through the rect (m), 0 if none; the head a spring or reservoir at the highest pad over the lowest water (m). */
  creekDropM: number; headM: number;
  /** The creek's flood-prone floor within the rect (share of the rect below the creek bed + 1.5 m). */
  floodFrac: number;
  /** How far the pad stands above (+) or below (-) the land 100 m around it, m: high ground, or a bowl. */
  standM: number;
  /** Of 8 compass approaches on foot from 130 m out, how many are open (no cliff, no water, nothing steeper than 50 %), and the compass index (0 = E, 2 = S, 4 = W, 6 = N) of the easiest. */
  lanesOpen: number; easiestLane: number;
  /** The highest flat dry ground within 180 m of the pad above it, m: a reservoir there feeds the house by gravity (7 m is enough). */
  reservoirM: number;
}

/** Slope threshold of a pad a house can sit on, and of cliff ground (rise over run). */
export const PAD_SLOPE = 0.12;
export const CLIFF_SLOPE = 0.7;

/** The road meets the lot at its east edge: the drive starts at (x = 67, the pad's z). */
export function lotStats(f: LotField, step = 2, south: readonly [number, number] = [0, 1]): LotStats {
  const { rect } = f;
  const nx = Math.max(2, Math.round((rect.x1 - rect.x0) / step) + 1), nz = Math.max(2, Math.round((rect.z1 - rect.z0) / step) + 1);
  const dx = (rect.x1 - rect.x0) / (nx - 1), dz = (rect.z1 - rect.z0) / (nz - 1);
  const H = new Float32Array(nx * nz), wet = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const h = f.h(rect.x0 + i * dx, rect.z0 + j * dz); H[j * nx + i] = h;
    if (f.lake && h < f.lake.y + 0.02) wet[j * nx + i] = 1;
    if (f.creek) { const x = rect.x0 + i * dx, z = rect.z0 + j * dz; if (creekDist(f.creek, x, z) < f.creek.halfWidth && h < f.creek.bedY(creekU(f.creek, x, z)) + 0.55) wet[j * nx + i] = 1; }
  }
  const at = (i: number, j: number) => H[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  const slope = new Float32Array(nx * nz);
  const slopes: number[] = [];
  let hi = -Infinity, lo = Infinity, water = 0, cliff = 0, land = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, gx = (at(i + 1, j) - at(i - 1, j)) / (2 * dx), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * dz), m = Math.hypot(gx, gz);
    slope[k] = m; hi = Math.max(hi, H[k]); lo = Math.min(lo, H[k]);
    if (wet[k]) { water++; continue; }
    land++; slopes.push(m);
    if (m > CLIFF_SLOPE) cliff++;
  }
  slopes.sort((a, b) => a - b);
  const q = (p: number) => (slopes.length ? slopes[Math.min(slopes.length - 1, Math.floor(p * slopes.length))] : 0);
  // pads: connected flat cells (4-neighbour), at least 12 cells (≈ 0.4 acre at 1 u cells: 36 m² each ≈ 430 m²)
  const lab = new Int32Array(nx * nz).fill(-1), pads: Array<{ n: number; sx: number; sz: number; cx: number; cz: number }> = [];
  for (let s = 0; s < nx * nz; s++) {
    if (lab[s] >= 0 || wet[s] || slope[s] > PAD_SLOPE) continue;
    const id = pads.length, stack = [s], p = { n: 0, sx: 0, sz: 0, cx: 0, cz: 0 };
    lab[s] = id;
    while (stack.length) {
      const k = stack.pop()!, i = k % nx, j = (k - i) / nx;
      p.n++; p.sx += i; p.sz += j;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const kk = jj * nx + ii;
        if (lab[kk] >= 0 || wet[kk] || slope[kk] > PAD_SLOPE) continue;
        lab[kk] = id; stack.push(kk);
      }
    }
    pads.push(p);
  }
  const cellM2 = dx * dz * 36;
  const big = pads.filter(p => p.n * cellM2 >= 450).sort((a, b) => b.n - a.n);
  let best = big[0] ?? pads.sort((a, b) => b.n - a.n)[0] ?? { n: 0, sx: (nx - 1) / 2, sz: (nz - 1) / 2 };
  if (f.homeSpot || f.campAt) {
    // the camp goes where the lot says (the island; a canyon's bench by the mouth, so the road comes in on its side of the creek), on the nearest pad of any size
    const [hx, hz] = (f.homeSpot ?? f.campAt)!;
    let nd = Infinity;
    for (const p of pads) {
      const d = Math.hypot(rect.x0 + (p.sx / p.n) * dx - hx, rect.z0 + (p.sz / p.n) * dz - hz);
      if (p.n >= 6 && d < nd) { nd = d; best = p; }
    }
  }
  const px = rect.x0 + (best.sx / Math.max(1, best.n)) * dx, pz = rect.z0 + (best.sz / Math.max(1, best.n)) * dz;
  let padCells = 0;
  for (const p of big) padCells += p.n;
  // aspect around the pad: the downhill direction of the land within 8 u
  let gxs = 0, gzs = 0;
  for (let a = 0; a < 16; a++) {
    const ang = a * Math.PI / 8, y = f.h(px + Math.cos(ang) * 8, pz + Math.sin(ang) * 8);
    gxs += Math.cos(ang) * y; gzs += Math.sin(ang) * y;
  }
  const uphill = Math.atan2(gzs, gxs), aspect = Math.hypot(gxs, gzs) < 0.5 ? f.fall : uphill + Math.PI;
  const tilt = Math.min(0.4, Math.hypot(gxs, gzs) / 16 / 4);
  const sun = clamp(1 + 0.8 * tilt * (Math.cos(aspect) * south[0] + Math.sin(aspect) * south[1]), 0.75, 1.25);
  // the road: from (67, pad z) straight to the pad
  const acc = accessProfile(f, px, pz);
  const crk = f.creek;
  const creekDropM = crk ? Math.max(0, (crk.bedY(rect.x0) - crk.bedY(rect.x1)) * 6) : 0;
  let lowWater = Infinity;
  if (crk) lowWater = crk.bedY(rect.x1); else if (f.lake) lowWater = f.lake.y;
  let flood = 0;
  if (crk) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = rect.x0 + i * dx, z = rect.z0 + j * dz; if (H[j * nx + i] < crk.bedY(creekU(crk, x, z)) + 0.25) flood++; }
  // standing over the land around it
  // (the water round an island counts as the lake's surface, not the bed under it)
  let ring = 0;
  const dry = (x: number, z: number) => Math.max(f.h(x, z), f.lake ? f.lake.y : -Infinity);
  for (let a = 0; a < 16; a++) ring += dry(px + Math.cos(a * Math.PI / 8) * 16, pz + Math.sin(a * Math.PI / 8) * 16);
  const padY = f.h(px, pz), standM = (padY - ring / 16) * 6;
  // approaches on foot
  let lanesOpen = 0, easiestLane = 0, easiestCost = Infinity;
  for (let d = 0; d < 8; d++) {
    const ang = d * Math.PI / 4, ca = Math.cos(ang), sa = Math.sin(ang);
    let open = true, cost = 0, prev = f.h(px + ca * 22, pz + sa * 22);
    for (let r = 21; r >= 0; r--) {
      const x = px + ca * r, z = pz + sa * r, h = f.h(x, z), m = Math.abs(h - prev);
      if (m > 0.5 || (f.lake && h < f.lake.y + 0.02) || (f.creek && creekDist(f.creek, x, z) < f.creek.halfWidth && h < f.creek.bedY(creekU(f.creek, x, z)) + 0.55)) open = false;
      cost += 1 + 4 * m; prev = h;
    }
    if (open) lanesOpen++;
    if (cost < easiestCost) { easiestCost = cost; easiestLane = d; }
  }
  // the best reservoir bench above the pad
  let reservoirM = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (wet[k] || slope[k] > PAD_SLOPE) continue;
    const x = rect.x0 + i * dx, z = rect.z0 + j * dz;
    if (Math.hypot(x - px, z - pz) > 30) continue;
    reservoirM = Math.max(reservoirM, (H[k] - padY) * 6);
  }
  return {
    standM, lanesOpen, easiestLane, reservoirM,
    maxM: hi * 6, minM: lo * 6, dropM: (hi - lo) * 6,
    meanSlopePct: 100 * (slopes.length ? slopes.reduce((a, b) => a + b, 0) / slopes.length : 0), p90SlopePct: 100 * q(0.9), maxSlopePct: 100 * (slopes[slopes.length - 1] ?? 0),
    padFrac: land ? padCells / land : 0, padM2: big.length ? big[0].n * cellM2 : 0, padCount: big.length,
    cliffFrac: land ? cliff / (nx * nz) : 0, waterFrac: water / (nx * nz),
    aspect, sun, accessM: acc.lenM, accessMaxPct: acc.maxPct, accessAvgPct: acc.avgPct, accessRiseM: acc.riseM,
    pad: [px, pz], creekDropM, headM: Number.isFinite(lowWater) ? Math.max(0, (hi - lowWater) * 6) : 0,
    floodFrac: flood / (nx * nz),
  };
}

/** A straight road from the county road (x = 67) to a point: length, steepest 60 m stretch, average grade, climb (m). */
export function accessProfile(f: LotField, px: number, pz: number): { lenM: number; maxPct: number; avgPct: number; riseM: number } {
  const x0 = PARCEL + 1, steps = Math.max(2, Math.ceil(Math.hypot(x0 - px, 0)));
  // the road runs level in z along the valley when it can: it bends to the pad's z only on the last stretch
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = lerp(x0, px, t), z = lerp(pz, pz, t);
    // over the water the road is the causeway, a little above the lake
    const hh = f.h(x, z);
    pts.push([x, z, f.lake && hh < f.lake.y + 0.5 ? f.lake.y + 0.5 : hh]);
  }
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    len += d;
  }
  // steepest 10-unit (60 m) stretch
  let maxPct = 0;
  for (let i = 0; i + 10 <= pts.length - 1; i++) maxPct = Math.max(maxPct, Math.abs(pts[i + 10][2] - pts[i][2]) / Math.hypot(pts[i + 10][0] - pts[i][0], pts[i + 10][1] - pts[i][1]));
  if (!maxPct && pts.length > 1) maxPct = Math.abs(pts[pts.length - 1][2] - pts[0][2]) / Math.max(1e-6, len);
  const net = Math.abs(pts[pts.length - 1][2] - pts[0][2]);
  return { lenM: Math.round(len * 6), maxPct: Math.round(maxPct * 1000) / 10, avgPct: Math.round(100 * 1000 * net / Math.max(1e-6, len)) / 1000, riseM: Math.round(net * 6) };
}

/** Cross-section along a line (for the listing's profile chart): `n` samples of ground height (m above the lowest) and water. */
export function profileLine(f: LotField, a: [number, number], b: [number, number], n = 48): Array<{ d: number; yM: number; wet: boolean }> {
  const out: Array<{ d: number; yM: number; wet: boolean }> = [];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t), h = f.h(x, z);
    const wet = (!!f.lake && h < f.lake.y + 0.02) || (!!f.creek && creekDist(f.creek, x, z) < f.creek.halfWidth && h < f.creek.bedY(creekU(f.creek, x, z)) + 0.55);
    out.push({ d: t * len * 6, yM: h * 6, wet });
  }
  return out;
}
