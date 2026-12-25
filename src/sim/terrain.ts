/**
 * Terrain analysis (docs/DECISIONS.md, "Terrain has mechanics"): the lot's
 * relief read as numbers the sim can use, not just a picture. One pure pass
 * over a height grid gives, per cell (1 cell = 1 world unit ≈ 6 m):
 *
 *  - slope, and which way it faces (sun, wind);
 *  - high ground: how far the cell stands above the land around it, and how
 *    far a watcher on it can see;
 *  - approach cost: what it costs a crew on foot to cross it (steep ground,
 *    cliffs that need ladders, the creek that must be forded) and from that
 *    the lanes a crew would come by and the chokes along them;
 *  - water: where it runs (flow accumulation), the floodplain, mud flats,
 *    frost pockets where cold air pools, and the head a reservoir would have.
 *
 * `siteCandidates` turns those into suggestions with a score and a plain-
 * language reason (a ridge that suits a terraced keep, a gorge that is a
 * natural choke for a tunnel-bridge, a bench for a gravity-fed reservoir, a
 * drop in the creek for micro-hydro). Nothing here is saved state: the grid
 * is rebuilt from the world's ground function (`GroundSource`). Pure (tested).
 */
import { creekDist, creekY, creekAt, creekSide, type CreekFrame } from './creekLine';
import type { Pt } from './perimeter';
import type { Rect } from './land';
import { lengthText } from './units';

/** What the analysis reads of the world: ground height, and the creek if there is one. */
export interface GroundSource {
  h: (x: number, z: number) => number;
  creek?: { zAt: (x: number) => number; waterY: (x: number) => number; halfWidth: number; frame?: CreekFrame | null } | null;
  /** Unit vector toward the south (the noon sun) when the place does not front its road on the east; absent: +z (sim/compass.ts). */
  south?: readonly [number, number];
}

export interface TerrainGrid { x0: number; z0: number; nx: number; nz: number; step: number }

/** Cost and threshold constants (all in world units; 1 unit ≈ 6 m). */
export const T = {
  /** Slope (rise over run) a person climbs without trouble, a hard scramble, and a cliff that needs a ladder or rope. */
  EASY: 0.22, HARD: 0.45, CLIFF: 0.85,
  /** Cost of crossing one cell: level ground 1, scrambling up to 8, a cliff 30 (ladders), the creek 7 (a ford: slow, loud, and wet). */
  COST_HARD: 8, COST_CLIFF: 30, COST_WATER: 7,
  /** Radius (cells) of the ring the high-ground test averages, and the rise (units) that counts as a full advantage (≈ 4 m). */
  RING: 4, HIGH_FULL: 0.7,
  /** Longest sight line the visibility pass marches (cells). */
  SIGHT: 16,
  /** A cell is on a floodplain when it stands less than this above the creek's water line (≈ 3 m). */
  FLOOD_RISE: 0.5,
  /** Cells upstream that make a draw (a channel that runs in heavy rain). */
  DRAW: 70,
  /** A cold-air pocket: this far below the ground around it (≈ 1.8 m) on near-level ground. */
  FROST_DROP: 0.3,
  /** A lane is choked where the cheap going across it is this many units wide or less (48 m: a crew cannot spread; the coarse lane grid resolves features of about 4 units and up). */
  CHOKE: 8,
} as const;

export interface Terrain {
  grid: TerrainGrid;
  h: Float32Array;
  slope: Float32Array;
  /** Unit vector pointing downhill (x, z) per cell. */
  fall: Float32Array;
  /** Rise above the mean of a ring of ground around it, units (≥ 0). */
  high: Float32Array;
  /** How far a watcher standing here sees, 0–1 of `T.SIGHT` (average over 16 directions, eye 1.8 m above ground). */
  sight: Float32Array;
  /** Cost to cross a cell on foot. */
  cost: Float32Array;
  /** Cells that drain through this one. */
  flow: Float32Array;
  /** 0 none, 1 draw / wet flat (mud), 2 floodplain. */
  wet: Uint8Array;
  /** Cold-air pocket: 0 / 1. */
  frost: Uint8Array;
  /** Wind exposure 0–1 (ridges high, hollows low). */
  wind: Float32Array;
  /** Sun on the ground relative to level, ~0.75 (north face) … 1.25 (south face). */
  sun: Float32Array;
  /** The creek, if any (copied from the source). */
  creek: GroundSource['creek'];
  /** Cell lookup (nearest), clamped to the grid. */
  idx: (x: number, z: number) => number;
  /** Interpolated height. */
  hAt: (x: number, z: number) => number;
  /** Is the point in the creek channel? */
  inCreek: (x: number, z: number) => boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * `lite`: only what the raid lanes read (heights, slope, foot-approach cost, the creek): no sight, high ground, water, frost, wind or sun.
 * About a quarter of the work at step 2; the full pass is for the overlay and the siting cards.
 */
export function analyzeTerrain(src: GroundSource, rect: Rect, opts: { step?: number; pad?: number; lite?: boolean } = {}): Terrain {
  const step = opts.step ?? 1, pad = opts.pad ?? 10, lite = !!opts.lite;
  const x0 = rect.x0 - pad, z0 = rect.z0 - pad;
  const nx = Math.ceil((rect.x1 - rect.x0 + 2 * pad) / step) + 1, nz = Math.ceil((rect.z1 - rect.z0 + 2 * pad) / step) + 1;
  const grid: TerrainGrid = { x0, z0, nx, nz, step };
  const N = nx * nz, h = new Float32Array(N);
  const idx = (x: number, z: number) => clamp(Math.round((z - z0) / step), 0, nz - 1) * nx + clamp(Math.round((x - x0) / step), 0, nx - 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = src.h(x0 + i * step, z0 + j * step);
  const H = (i: number, j: number) => h[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  const hAt = (x: number, z: number) => {
    const fx = clamp((x - x0) / step, 0, nx - 1.001), fz = clamp((z - z0) / step, 0, nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k = j * nx + i;   // (never past the last cell but one: the clamps above)
    return h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + nx] * (1 - u) * v + h[k + nx + 1] * u * v;
  };
  const creek = src.creek ?? null;
  const inCreek = (x: number, z: number) => !!creek && creekDist(creek, x, z) < creek.halfWidth && hAt(x, z) < creekY(creek, x, z) + 0.05;

  const slope = new Float32Array(N), fall = new Float32Array(N * 2), high = new Float32Array(N), sight = new Float32Array(N), cost = new Float32Array(N);
  const wind = new Float32Array(N), sun = new Float32Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    const gx = (H(i + 1, j) - H(i - 1, j)) / (2 * step), gz = (H(i, j + 1) - H(i, j - 1)) / (2 * step), m = Math.hypot(gx, gz);
    slope[k] = m;
    if (m > 1e-6) { fall[k * 2] = -gx / m; fall[k * 2 + 1] = -gz / m; }
    if (lite) continue;
    // high ground: this cell against the mean of an 8-point ring (the same test the towers use, sim/towers.highGroundAt)
    let ring = 0;
    for (let q = 0; q < 8; q++) ring += hAt(x0 + i * step + Math.cos(q * Math.PI / 4) * T.RING * step, z0 + j * step + Math.sin(q * Math.PI / 4) * T.RING * step);
    high[k] = Math.max(0, h[k] - ring / 8);
    wind[k] = clamp(0.5 + (h[k] - ring / 8) / (2 * T.HIGH_FULL * 2), 0, 1);
    // sun: the world is x east, z south; a slope facing south (downhill toward +z) catches the winter sun (northern hemisphere)
    sun[k] = clamp(1 + 0.8 * Math.min(0.4, m) * (src.south ? fall[k * 2] * src.south[0] + fall[k * 2 + 1] * src.south[1] : fall[k * 2 + 1]) * 1.0, 0.75, 1.25);
  }
  // visibility: march 16 rays out; a ray ends where the ground rises above the line from the eye (1.8 m = 0.3 u above the cell)
  const RAYS = 16, rayC = Array.from({ length: RAYS }, (_, q) => Math.cos(q * 2 * Math.PI / RAYS)), rayS = Array.from({ length: RAYS }, (_, q) => Math.sin(q * 2 * Math.PI / RAYS));
  if (!lite) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, eye = h[k] + 0.3;
    let total = 0;
    for (let q = 0; q < RAYS; q++) {
      const c = rayC[q], s = rayS[q];
      let seen: number = T.SIGHT, maxTan = -Infinity, dPeak = 1;
      for (let d = 1; d <= T.SIGHT; d++) {
        const x = x0 + i * step + c * d * step, z = z0 + j * step + s * d * step;
        if (x < x0 || z < z0 || x > x0 + (nx - 1) * step || z > z0 + (nz - 1) * step) { seen = d; break; }
        const tan = (hAt(x, z) - eye) / (d * step);
        if (tan > maxTan) { maxTan = tan; dPeak = d; }
        // a crest hides what is behind it: once the ground drops clearly below the line over the highest point so far, the view ends at that crest
        if (maxTan > 0.02 && tan < maxTan - 0.04) { seen = dPeak; break; }
      }
      total += seen;
    }
    sight[k] = total / (RAYS * T.SIGHT);
  }
  // approach cost on foot
  for (let k = 0; k < N; k++) {
    const m = slope[k];
    const c = m <= T.EASY ? 1 + 2 * m : m <= T.HARD ? 1.4 + (m - T.EASY) / (T.HARD - T.EASY) * (T.COST_HARD - 1.4) : m <= T.CLIFF ? T.COST_HARD + (m - T.HARD) / (T.CLIFF - T.HARD) * (T.COST_CLIFF - T.COST_HARD) : T.COST_CLIFF;
    cost[k] = c;
  }
  if (creek) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (inCreek(x0 + i * step, z0 + j * step)) cost[j * nx + i] = Math.max(cost[j * nx + i], T.COST_WATER);

  // flow accumulation (D8, from the highest cell down)
  const flow = new Float32Array(N).fill(1);
  if (lite) return { grid, h, slope, fall, high, sight, cost, flow, wet: new Uint8Array(N), frost: new Uint8Array(N), wind, sun, creek, idx, hAt, inCreek };
  const order = Array.from({ length: N }, (_, k) => k).sort((a, b) => h[b] - h[a]);
  for (const k of order) {
    const i = k % nx, j = (k - i) / nx;
    let best = -1, bd = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const drop = (h[k] - h[jj * nx + ii]) / Math.hypot(di, dj);
      if (drop > bd) { bd = drop; best = jj * nx + ii; }
    }
    if (best >= 0) flow[best] += flow[k];
  }
  const wet = new Uint8Array(N), frost = new Uint8Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step;
    if (creek && creekDist(creek, x, z) < 14 && h[k] < creekY(creek, x, z) + T.FLOOD_RISE) wet[k] = 2;
    else if ((flow[k] >= T.DRAW && slope[k] < 0.25) || (flow[k] >= 18 && slope[k] < 0.06)) wet[k] = 1;
    // a cold-air pocket: below the ground around it on near-level ground (cold air drains downhill and pools)
    if (slope[k] < 0.12 && high[k] === 0) {
      let ring = 0;
      for (let q = 0; q < 8; q++) ring += hAt(x + Math.cos(q * Math.PI / 4) * 8 * step, z + Math.sin(q * Math.PI / 4) * 8 * step);
      if (ring / 8 - h[k] >= T.FROST_DROP && wet[k] === 0) frost[k] = 1;
    }
  }
  return { grid, h, slope, fall, high, sight, cost, flow, wet, frost, wind, sun, creek, idx, hAt, inCreek };
}

// ── readouts ──

export const slopeAt = (t: Terrain, x: number, z: number): number => t.slope[t.idx(x, z)];
export const highAt = (t: Terrain, x: number, z: number): number => t.high[t.idx(x, z)];
export const sightAt = (t: Terrain, x: number, z: number): number => t.sight[t.idx(x, z)];
export const sunAt = (t: Terrain, x: number, z: number): number => t.sun[t.idx(x, z)];
export const wetAt = (t: Terrain, x: number, z: number): 0 | 1 | 2 => t.wet[t.idx(x, z)] as 0 | 1 | 2;
export const frostAt = (t: Terrain, x: number, z: number): boolean => t.frost[t.idx(x, z)] === 1;
export const windAt = (t: Terrain, x: number, z: number): number => t.wind[t.idx(x, z)];

/** Elevation advantage of a watcher at A over a point B (units; positive = A looks down on B). */
export const advantage = (t: Terrain, a: Pt, b: Pt): number => t.hAt(a[0], a[1]) - t.hAt(b[0], b[1]);

// ── approach lanes ──

export interface Lane {
  /** Compass direction the crew comes FROM, radians (0 = east, π/2 = south (+z), as the world's angle). */
  ang: number;
  /** Total approach cost to the target (a level, open walk of the same length costs ≈ its length). */
  cost: number;
  /** Straight-line distance to the target, units. */
  dist: number;
  /** Cost per unit of distance: 1 = easy, higher = harder going. */
  hardness: number;
  /** The path, outside in, ending at the target. */
  path: Pt[];
  /** Where on the path it is narrow and hard to bypass (the choke), if anywhere. */
  choke: Choke | null;
  /** Does it have to cross the creek? */
  fords: boolean;
  /** Does it have to go up a cliff (a stretch at cliff slope)? */
  cliff: boolean;
  /** It goes over a tunnel-bridge or slope tunnel (the corridor's id): the crew comes to its outer door. */
  via?: string;
}

export interface Choke { at: Pt; /** Width of cheap going across the lane there, units. */ width: number; /** Cost per unit along the path there. */ hardness: number }

/** A way across hard ground that a crew can use as easy going: a finished tunnel-bridge or slope tunnel (`outer` is the end away from the camp). */
export interface Corridor { id: string; pts: Pt[]; outer: Pt }

/** The cost array with each corridor made easy (cost 1 within one cell of its line). */
function withCorridors(t: Terrain, corridors: readonly Corridor[]): Float32Array {
  if (!corridors.length) return t.cost;
  const cost = Float32Array.from(t.cost);
  for (const c of corridors) for (let i = 1; i < c.pts.length; i++) {
    const [ax, az] = c.pts[i - 1], [bx, bz] = c.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    for (let k = 0; k <= n; k++) for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = t.idx(ax + (bx - ax) * k / n + ox, az + (bz - az) * k / n + oz);
      cost[q] = Math.min(cost[q], 1);
    }
  }
  return cost;
}

/** Cost-to-target for every cell (Dijkstra from `target`, 8-connected). `corridors`: ways a crew can use as easy going over hard ground. */
export function costToTarget(t: Terrain, target: Pt, corridors: readonly Corridor[] = []): Float64Array {
  const cost = withCorridors(t, corridors);
  const { nx, nz } = t.grid, N = nx * nz, dist = new Float64Array(N).fill(Infinity);
  const start = t.idx(target[0], target[1]);
  dist[start] = 0;
  // a binary heap of [dist, cell]
  const heap: Array<[number, number]> = [[0, start]];
  const push = (e: [number, number]) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, k] = pop();
    if (d > dist[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const q = jj * nx + ii, nd = d + (cost[k] + cost[q]) / 2 * Math.hypot(di, dj) * t.grid.step;
      if (nd < dist[q]) { dist[q] = nd; push([nd, q]); }
    }
  }
  return dist;
}

/**
 * The lanes a crew could come by: for each of 8 compass directions, the
 * cheapest walk from the edge of the analysed area to `target`, with how hard
 * it is and where it narrows. `edgeR`: how far out (units) from the target
 * the crew starts (default: the grid edge).
 */
export function approachLanes(t: Terrain, target: Pt, edgeR?: number, corridors: readonly Corridor[] = []): Lane[] {
  const { nx, nz, x0, z0, step } = t.grid;
  const dist = costToTarget(t, target, corridors);
  const R = edgeR ?? Math.min(nx, nz) * step / 2 - 2;
  const out: Lane[] = [];
  for (let s = 0; s < 8; s++) {
    // the best start cell in a 45° sector at distance ~R
    const lo = (s - 0.5) * Math.PI / 4, hi = (s + 0.5) * Math.PI / 4;
    let best = -1, bd = Infinity;
    for (let a = lo; a <= hi + 1e-6; a += Math.PI / 32) {
      const x = target[0] + Math.cos(a) * R, z = target[1] + Math.sin(a) * R;
      if (x < x0 || z < z0 || x > x0 + (nx - 1) * step || z > z0 + (nz - 1) * step) continue;
      const k = t.idx(x, z);
      if (dist[k] < bd) { bd = dist[k]; best = k; }
    }
    if (best < 0 || !isFinite(bd)) continue;
    // follow the cheapest descent to the target
    const path: Pt[] = [];
    let k = best, guard = 0, fords = false, cliff = false;
    while (guard++ < nx * nz) {
      const i = k % nx, j = (k - i) / nx;
      const x = x0 + i * step, z = z0 + j * step;
      path.push([x, z]);
      if (t.inCreek(x, z)) fords = true;
      if (t.slope[k] > T.CLIFF) cliff = true;
      if (dist[k] === 0) break;
      let nk = -1, nd = dist[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const q = jj * nx + ii;
        if (dist[q] < nd) { nd = dist[q]; nk = q; }
      }
      if (nk < 0) break;
      k = nk;
    }
    const a0 = path[0], d = Math.hypot(a0[0] - target[0], a0[1] - target[1]) || 1;
    // a lane that runs over a corridor comes to its outer door: that is the choke (one door wide)
    const via = corridors.find(c => path.some(p => c.pts.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.2)));
    out.push({ ang: Math.atan2(a0[1] - target[1], a0[0] - target[0]), cost: bd, dist: d, hardness: bd / d, path, choke: via ? { at: via.outer, width: 1, hardness: 1 } : chokeOf(t, path), fords: via ? false : fords, cliff: via ? false : cliff, ...(via ? { via: via.id } : {}) });
  }
  return out;
}

/** Where a lane is narrow: across the path, how many cells within 2× the path's own cost are open; fewest wins (≤ 3 cells ≈ 18 m is a choke). */
export function chokeOf(t: Terrain, path: readonly Pt[]): Choke | null {
  let best: Choke | null = null;
  for (let n = 2; n < path.length - 2; n++) {
    const a = path[n - 1], b = path[n + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l;
    const here = t.cost[t.idx(path[n][0], path[n][1])];
    // the walk across the path both ways until the going turns bad (> 2× the path's cell cost, or a cliff / the creek)
    let w = 1;
    for (const sg of [1, -1]) for (let d = 1; d <= 8; d++) {
      const k = t.idx(path[n][0] + px * d * sg, path[n][1] + pz * d * sg);
      if (t.cost[k] > Math.max(3, 2 * here)) break;
      w++;
    }
    if (w <= T.CHOKE && (!best || w < best.width)) best = { at: [path[n][0], path[n][1]], width: w, hardness: here };
  }
  return best;
}

/** The lane crews will favor: the cheapest per unit of distance, with the road (if known) made easier. */
export function bestLane(lanes: readonly Lane[], road?: { ang: number; bonus: number }): Lane | null {
  let best: Lane | null = null, bs = Infinity;
  for (const l of lanes) {
    let score = l.cost;
    if (road) { const da = Math.abs(((l.ang - road.ang + Math.PI * 3) % (2 * Math.PI)) - Math.PI); if (da < Math.PI / 4 + 0.01) score *= road.bonus; }
    if (score < bs) { bs = score; best = l; }
  }
  return best;
}

// ── water ──

/** Metres of head (fall) a point has over another: 1 unit = 6 m. */
export const headM = (t: Terrain, from: Pt, to: Pt): number => (t.hAt(from[0], from[1]) - t.hAt(to[0], to[1])) * 6;

/** A gravity feed needs about 7 m (0.7 bar) of head over the taps; every metre above that is more pressure. */
export const GRAVITY_MIN_HEAD_M = 7;

/** Fall of the creek over a reach (metres), for a micro-hydro intake: `len` units upstream of `x` (stream coordinate). */
export function creekDropM(t: Terrain, x: number, len = 10): number {
  if (!t.creek) return 0;
  return Math.max(0, (t.creek.waterY(x - len) - t.creek.waterY(x))) * 6;
}

// ── siting ──

export type SiteKind = 'keep_ridge' | 'gorge' | 'choke' | 'reservoir' | 'hydro' | 'tower_hill' | 'frost_pocket' | 'flood_zone';

export interface SiteCandidate {
  kind: SiteKind;
  x: number; z: number;
  /** 0–1: how well the ground suits it. */
  score: number;
  /** Plain-language reason, for the card. */
  reason: string;
  /** For a gorge: the two rims a span would join, and the drop. */
  span?: { a: Pt; b: Pt; lengthM: number; depthM: number };
  /** For a reservoir: the head over the camp (m). */
  headM?: number;
  /** For micro-hydro: the fall (m) over the reach. */
  dropM?: number;
}

export interface SiteContext {
  /** The lot (the area candidates must lie in). */
  lot: Rect;
  /** The family's camp: heads and lanes are measured against it. */
  camp: Pt;
}

const inLot = (lot: Rect, x: number, z: number) => x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1;

/** A gorge across the creek: the narrowest cross section along its reach where both rims stand `minDepth` above the bed; flat lots have none. */
export function findGorge(t: Terrain, lot: Rect, minDepthM = 6, maxSpanM = 200): SiteCandidate | null {
  const c = t.creek;
  if (!c) return null;
  let best: SiteCandidate | null = null;
  for (let x = lot.x0 + 2; x <= lot.x1 - 2; x += 1) {
    // (`x` is the stream coordinate: the cross section is square across the course whichever way it lies)
    const [mx, mz] = creekAt(c, x), [ax, az] = creekSide(c, 1), across = (d: number): number => t.hAt(mx + ax * d, mz + az * d), bed = across(0);
    if (c.frame && !inLot(lot, mx, mz)) continue;
    // the cross section runs straight across the creek (z): find where each side climbs to a rim (the slope eases off after a bank)
    const rim = (sg: number): { d: number; h: number } | null => {
      let climbed = false, steepest = 0, prev = bed;
      for (let d = 1; d <= 22; d++) {
        const hh = across(sg * d), up = hh - bed;
        steepest = Math.max(steepest, hh - prev);
        prev = hh;
        if (up >= minDepthM / 6) climbed = true;
        // the rim: it has climbed the minimum and the bank has eased off to well under its steepest pitch
        if (climbed) { const ahead = (across(sg * (d + 4)) - hh) / 4; if (ahead < Math.max(0.06, 0.3 * steepest)) return { d, h: hh }; }
      }
      return null;
    };
    const a = rim(-1), b = rim(1);
    if (!a || !b) continue;
    const span = (a.d + b.d) * 6, depth = (Math.min(a.h, b.h) - bed) * 6;
    if (span > maxSpanM || depth < minDepthM) continue;
    const pa: Pt = [mx - ax * a.d, mz - az * a.d], pb: Pt = [mx + ax * b.d, mz + az * b.d];
    if (!inLot(lot, pa[0], pa[1]) && !inLot(lot, pb[0], pb[1])) continue;
    // a narrower, deeper cut is a better choke; both rims should be level enough to land a portal on
    const score = clamp(0.35 + 0.35 * clamp((depth - minDepthM) / 14, 0, 1) + 0.3 * clamp(1 - (span - 24) / (maxSpanM - 24), 0, 1), 0, 1);
    if (!best || score > best.score) best = { kind: 'gorge', x: mx, z: mz, score, reason: `The creek runs in a gorge ${lengthText(depth)} deep and ${lengthText(span)} across at the rims: a natural choke point, and a place a tunnel-bridge could span.`, span: { a: pa, b: pb, lengthM: Math.round(span), depthM: Math.round(depth) } };
  }
  return best;
}

/**
 * Candidate sites on this ground with a score and a reason, best first.
 * Flat ground yields few or none: the Build menu and the Next-step cards
 * only offer what the land suits.
 */
export function siteCandidates(t: Terrain, ctx: SiteContext, lanes?: readonly Lane[]): SiteCandidate[] {
  const out: SiteCandidate[] = [];
  const { lot, camp } = ctx;
  const { nx, nz, x0, z0, step } = t.grid;
  // a flat-topped rise: the highest cell with a level patch and a clear advantage over the land around it
  let keep: SiteCandidate | null = null, tower: SiteCandidate | null = null, frost: SiteCandidate | null = null;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step;
    if (!inLot(lot, x, z)) continue;
    if (t.high[k] >= 0.5 && t.slope[k] < 0.15 && t.wet[k] === 0) {
      const sc = clamp(t.high[k] / 1.5, 0, 1) * 0.6 + t.sight[k] * 0.4 - 0.1 * Math.min(1, Math.hypot(x - camp[0], z - camp[1]) / 40);
      if (!keep || sc > keep.score) keep = { kind: 'keep_ridge', x, z, score: clamp(sc, 0, 1), reason: `This rise stands ${lengthText(t.high[k] * 6)} above the land around it and sees ${lengthText(t.sight[k] * T.SIGHT * 6)} on average: it suits a terraced keep.` };
    }
    if (t.high[k] >= 0.35) {
      const sc = clamp(t.high[k] / 1.2, 0, 1) * 0.5 + t.sight[k] * 0.5;
      if (!tower || sc > tower.score) tower = { kind: 'tower_hill', x, z, score: clamp(sc, 0, 1), reason: `High ground, ${lengthText(t.high[k] * 6)} above its surroundings: a tower here sees and shoots farther.` };
    }
    if (t.frost[k] && Math.hypot(x - camp[0], z - camp[1]) < 25) {
      if (!frost) frost = { kind: 'frost_pocket', x, z, score: 0.5, reason: 'Cold air pools in this hollow: late frosts hit gardens and orchards planted here.' };
    }
  }
  if (keep) out.push(keep);
  if (tower) out.push(tower);
  if (frost) out.push(frost);
  const g = findGorge(t, lot);
  if (g) out.push(g);
  // a reservoir: the best level bench well above the camp (gravity feed with no pump), not too far
  let res: SiteCandidate | null = null;
  const campH = t.hAt(camp[0], camp[1]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step;
    if (!inLot(lot, x, z) || t.slope[k] > 0.12 || t.wet[k] === 2) continue;
    const head = (t.h[k] - campH) * 6, d = Math.hypot(x - camp[0], z - camp[1]);
    if (head < GRAVITY_MIN_HEAD_M || d > 35) continue;
    const sc = clamp(0.4 + 0.4 * clamp((head - GRAVITY_MIN_HEAD_M) / 12, 0, 1) + 0.2 * (1 - d / 35), 0, 1);
    if (!res || sc > res.score) res = { kind: 'reservoir', x, z, score: sc, headM: Math.round(head), reason: `A level bench ${lengthText(head)} above the camp: a reservoir here feeds the houses by gravity, no pump or power.` };
  }
  if (res) out.push(res);
  if (t.creek) {
    let hy: SiteCandidate | null = null;
    for (let x = lot.x0 + 12; x <= lot.x1; x += 2) {
      const [cx, cz] = creekAt(t.creek, x), drop = t.creek.frame && !inLot(lot, cx, cz) ? 0 : creekDropM(t, x, 10);
      if (drop >= 1.2 && (!hy || drop > (hy.dropM ?? 0))) hy = { kind: 'hydro', x: cx, z: cz, score: clamp(drop / 4, 0.3, 1), dropM: Math.round(drop * 10) / 10, reason: `The creek falls ${lengthText((Math.round(drop * 10) / 10))} over 200 ft here: enough for a small micro-hydro intake.` };
    }
    if (hy) out.push(hy);
  }
  if (lanes) {
    const lane = bestLane(lanes);
    if (lane?.choke && lane.choke.width <= T.CHOKE && inLot(lot, lane.choke.at[0], lane.choke.at[1])) out.push({ kind: 'choke', x: lane.choke.at[0], z: lane.choke.at[1], score: clamp(0.5 + (T.CHOKE - lane.choke.width) * 0.08, 0, 1), reason: `The easiest way in narrows to ${lengthText(lane.choke.width * 6)} here: wall and watch this and a crew has little room to spread.` });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Does the lot have a gorge (a note for the listing text)? */
export const hasGorge = (t: Terrain, lot: Rect): boolean => findGorge(t, lot) !== null;

// ── local readouts (no grid: cheap enough to call every day for one structure) ──

/** Sun on the ground at a point relative to level (0.75 north face … 1.25 south face), from the slope over ±1 unit. */
export function localSun(src: GroundSource, x: number, z: number): number {
  const gx = (src.h(x + 1, z) - src.h(x - 1, z)) / 2, gz = (src.h(x, z + 1) - src.h(x, z - 1)) / 2, m = Math.hypot(gx, gz);
  if (m < 1e-6) return 1;
  return clamp(1 + 0.8 * Math.min(0.4, m) * -(src.south ? gx * src.south[0] + gz * src.south[1] : gz) / m, 0.75, 1.25);
}

/** How high a point stands above the creek's water line (units), or null when there is no creek or it is far off. */
export function riseAboveCreek(src: GroundSource, x: number, z: number): number | null {
  const c = src.creek;
  if (!c || creekDist(c, x, z) >= 14) return null;
  return src.h(x, z) - creekY(c, x, z);
}

/** 2 floodplain, 0 not. (The grid's draws and wet flats are `wetAt`; this is the creek's floodplain only.) */
export const floodplainAt = (src: GroundSource, x: number, z: number): boolean => { const r = riseAboveCreek(src, x, z); return r !== null && r < T.FLOOD_RISE; };

// ── spans and slope tunnels: where the ground allows them ──

export const SPAN = {
  /** Shortest and longest tunnel-bridge (units): 18 m to 204 m. */
  MIN_LEN: 3, MAX_LEN: 34,
  /** The ground must fall this far below the deck somewhere under it (units = 3 m). */
  MIN_SAG: 0.5,
  /** A slope tunnel needs a hillside at least this steep on average. */
  MIN_SLOPE: 0.2,
} as const;

/** Why a tunnel-bridge can't be laid from `a` to `b` on this ground (null = it can): a real dip under it, and a length a span can bear. */
export function spanProblem(src: GroundSource, a: Pt, b: Pt): string | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < SPAN.MIN_LEN) return 'too short: a tunnel-bridge spans a gap of at least 60 ft (use a covered walkway between yards)';
  if (len > SPAN.MAX_LEN) return `too long: ${lengthText(len * 6)} is more than a span can bear (660 ft at the most)`;
  const ha = src.h(a[0], a[1]), hb = src.h(b[0], b[1]);
  let sag = 0;
  for (let i = 1; i < 24; i++) { const f = i / 24; sag = Math.max(sag, (ha + (hb - ha) * f) - src.h(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)); }
  if (sag < SPAN.MIN_SAG) return `nothing to span: the ground between is only ${lengthText(sag * 6)} below the deck. A tunnel-bridge crosses a gorge, ravine or creek bed at least 10 ft deep; on a hillside lay a slope tunnel`;
  return null;
}

/** Why a slope tunnel can't follow this line (null = it can): it needs a hillside. */
export function slopeTunnelProblem(src: GroundSource, pts: readonly Pt[]): string | null {
  let len = 0, rise = 0;
  for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); rise += Math.abs(src.h(pts[i][0], pts[i][1]) - src.h(pts[i - 1][0], pts[i - 1][1])); }
  if (len < SPAN.MIN_LEN) return 'too short for a tunnel';
  if (rise / len < SPAN.MIN_SLOPE) return `no hillside here: the ground falls only ${Math.round(rise / len * 100)}% along this line (a slope tunnel needs 20% or more)`;
  return null;
}

/** Does the lot have a rock face or cliff band (a stretch of ground at the cliff slope or more, at least a dozen cells of it)? */
export function hasRockFace(t: Terrain, lot: Rect): boolean {
  let n = 0;
  const { nx, nz, x0, z0, step } = t.grid;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    if (x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1 && t.slope[j * nx + i] >= T.CLIFF) n++;
  }
  return n >= 12;
}

/** Does the lot have a hillside steep enough for a slope tunnel (a stretch of ground at 25 % or more)? */
export function hasHillside(t: Terrain, lot: Rect): boolean {
  let n = 0;
  const { nx, nz, x0, z0, step } = t.grid;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    if (x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1 && t.slope[j * nx + i] >= 0.25) n++;
  }
  return n >= 25;
}

// ── rock bores (vehicle tunnels through a rock face or hillside) ──

/**
 * A bored vehicle tunnel between two portals, straight in plan and at one even grade (the deck runs from the ground at one end to the ground at the
 * other). It is a tunnel only where there is hill over it: the hill's height over the crown must stay at `MIN_COVER` all the way along, bar the
 * ends, which may lie in an earth-sheltered cutting `MAX_OPEN` long (the tube is there, with earth banked over it, until the hill takes over), and
 * somewhere it must be `MIN_PEAK` deep, or it is a trench, not a bore. Numbers: 15 % is the hill regions' road limit (sim/roadStyle.ts), a crown of
 * 4.8 m clears a truck with its roof rack, 2 m of rock over a lined arch is the least a mine engineer leaves, 6 m somewhere makes it a bore.
 */
export const BORE = {
  /** Shortest and longest bore (units): 36 m to 240 m. */
  MIN_LEN: 6, MAX_LEN: 40,
  /** The steepest deck (rise over run). */
  MAX_GRADE: 0.15,
  /** The crown stands this far over the deck (units, 4.8 m). */
  CROWN: 0.8,
  /** The least ground over the crown along the covered stretch, and the most it must reach somewhere (units). */
  MIN_COVER: 0.35, MIN_PEAK: 1.0,
  /** The longest earth-sheltered cutting at an end (units, 24 m). */
  MAX_OPEN: 4,
  /** Rock a unit of bore removes (m³: a lined arch about 17 m² over 6 m). */
  M3: 100,
} as const;

export interface BoreStats {
  lenU: number;
  /** Deck grade, rise over run (0 to 1). */
  grade: number;
  /** Ground over the crown: the least along the covered stretch and the most anywhere (units). */
  minCover: number; peakCover: number;
  /** The earth-sheltered cutting at each end: how far (units) from that end the ground is not yet over the crown. */
  openA: number; openB: number;
  /** The deck's height at each end (the ground there). */
  ya: number; yb: number;
}

/** Sample a straight bore at 0.5-unit spacing against `h` (the ground): the cover over its crown, the open cuttings, the grade. */
export function boreStats(h: (x: number, z: number) => number, a: Pt, b: Pt): BoreStats {
  const lenU = Math.hypot(b[0] - a[0], b[1] - a[1]), ya = h(a[0], a[1]), yb = h(b[0], b[1]);
  const n = Math.max(2, Math.ceil(lenU / 0.5));
  const cover: number[] = [];
  for (let i = 0; i <= n; i++) { const f = i / n; cover.push(h(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) - (ya + (yb - ya) * f + BORE.CROWN)); }
  const open = (from: 'a' | 'b'): number => {
    let k = 0;
    while (k <= n && (from === 'a' ? cover[k] : cover[n - k]) < 0.1) k++;
    return Math.min(lenU, k * lenU / n);
  };
  const openA = open('a'), openB = open('b');
  let minCover = Infinity, peakCover = -Infinity;
  for (let i = 0; i <= n; i++) {
    const s = i * lenU / n;
    peakCover = Math.max(peakCover, cover[i]);
    if (s > openA + 1e-9 && lenU - s > openB + 1e-9) minCover = Math.min(minCover, cover[i]);
  }
  return { lenU, grade: lenU > 0 ? Math.abs(yb - ya) / lenU : 0, minCover: Number.isFinite(minCover) ? minCover : 0, peakCover, openA, openB, ya, yb };
}

/** Can a bore with these numbers be driven? The same limits as `boreProblemOf`, without the words. */
const drivable = (s: BoreStats): boolean => s.lenU >= BORE.MIN_LEN && s.lenU <= BORE.MAX_LEN && s.grade <= BORE.MAX_GRADE && s.peakCover >= BORE.MIN_PEAK && s.openA <= BORE.MAX_OPEN && s.openB <= BORE.MAX_OPEN && s.minCover >= BORE.MIN_COVER;

/**
 * Does the ground close over a bore soon enough at both ends (`BoreStats.openA`, `openB` within the limit)? Reads the same samples as `boreStats` but only from the ends in, so
 * a line over open country, nearly every line there is, is turned down after a few heights.
 */
function closesOver(h: (x: number, z: number) => number, a: Pt, b: Pt, lenU: number, ya: number, yb: number): boolean {
  const n = Math.max(2, Math.ceil(lenU / 0.5));
  const under = (i: number): boolean => { const f = i / n; return h(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) - (ya + (yb - ya) * f + BORE.CROWN) < 0.1; };
  for (const from of [0, 1]) for (let k = 0; under(from ? n - k : k); k++) if (Math.min(lenU, (k + 1) * lenU / n) > BORE.MAX_OPEN) return false;
  return true;
}

/** Why a bore with these numbers can't be driven (null = it can). */
export function boreProblemOf(s: BoreStats): string | null {
  const len = s.lenU;
  if (len < BORE.MIN_LEN) return `too short for a bore: ${lengthText(len * 6)} (a rock tunnel is at least ${lengthText(BORE.MIN_LEN * 6)}: use a covered walkway or a gate)`;
  if (len > BORE.MAX_LEN) return `too long: ${lengthText(len * 6)} is more than a bore can be driven (${lengthText(BORE.MAX_LEN * 6)} at the most)`;
  if (s.grade > BORE.MAX_GRADE) return `too steep: the deck would climb ${Math.round(s.grade * 100)}% (a truck can take ${Math.round(BORE.MAX_GRADE * 100)}%). Run the bore along the hill so it gains height gently, or make it longer`;
  if (s.peakCover < BORE.MIN_PEAK) return `no rock over it: at its deepest the ground is only ${lengthText(Math.max(0, Math.round(s.peakCover * 6)))} over the crown. A bore goes through a rock face or a spur at least ${lengthText(BORE.MIN_PEAK * 6)} deep; on a gentle slope use a slope tunnel`;
  if (s.openA > BORE.MAX_OPEN || s.openB > BORE.MAX_OPEN) return `the ground does not close over it soon enough: the cutting at one end would be ${lengthText(Math.max(s.openA, s.openB) * 6)} long (${lengthText(BORE.MAX_OPEN * 6)} at the most)`;
  if (s.minCover < BORE.MIN_COVER) return `daylight in the middle: the ground over the crown falls to ${lengthText(Math.max(0, Math.round(s.minCover * 6)))} somewhere along it (it needs ${lengthText(BORE.MIN_COVER * 6)} everywhere between the cuttings)`;
  return null;
}

/** Why a bore can't be driven from `a` to `b` on this ground (null = it can). */
export function boreProblem(src: GroundSource, a: Pt, b: Pt): string | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < BORE.MIN_LEN || len > BORE.MAX_LEN) return boreProblemOf({ lenU: len, grade: 0, minCover: 0, peakCover: 0, openA: 0, openB: 0, ya: 0, yb: 0 });
  return boreProblemOf(boreStats(src.h, a, b));
}

/** Least cosine between a bore's axis and the normal of the face it enters when a square-enough bore exists (about 60 degrees off square). */
export const PORTAL_MIN_COS = 0.5;
/**
 * How square a bore enters the ground at (x, z): the cosine of the angle between its axis `(dx, dz)` (pointing into the hill) and the direction the ground climbs
 * (the face's normal), or 1 where the ground is not a face (a slope under 0.6, where there is no face to be square to). A real portal is driven into the face, not along it.
 */
export function portalSquareness(h: (x: number, z: number) => number, x: number, z: number, dx: number, dz: number): number {
  const l = Math.hypot(dx, dz);
  if (l < 1e-9) return 1;
  const ux = dx / l, uz = dz / l, e = 0.6;
  let best = 0, cos = 1;
  // (the face starts a little into the hill: read the steepest ground over the first 1.4 u)
  for (const d of [0, 0.7, 1.4]) {
    const px = x + ux * d, pz = z + uz * d, gx = (h(px + e, pz) - h(px - e, pz)) / (2 * e), gz = (h(px, pz + e) - h(px, pz - e)) / (2 * e), m = Math.hypot(gx, gz);
    if (m > best) { best = m; cos = m < 1e-9 ? 1 : Math.max(0, (gx * ux + gz * uz) / m); }
  }
  return best < 0.6 ? 1 : cos;
}

interface BoreFound { a: Pt; b: Pt; stats: BoreStats }
type Scored = BoreFound & { score: number };
/** The best bore that enters its faces within `minCos` of square, and the best of the rest, each `accept`ed; the second is only looked for when there is no first. */
function findBoreSquare(h: (x: number, z: number) => number, rect: Rect, near: Pt, reach: number, accept: ((a: Pt, b: Pt) => boolean) | undefined, ends: readonly Pt[] | undefined, minCos: number): BoreFound | null {
  let best: Scored | null = null;
  const MAX2 = BORE.MAX_LEN ** 2 * 1.0001, MIN2 = BORE.MIN_LEN ** 2 * 0.9999, GRADE2 = BORE.MAX_GRADE ** 2 * 1.0001;
  const oblique: Scored[] = [];   // (in the order they were met: they wait for the case that nothing square exists)
  const step = 2;
  const bs: Array<readonly [number, number, number]> = [];
  if (ends) for (const e of ends) bs.push([e[0], e[1], h(e[0], e[1])]);
  else for (let bx = rect.x0 + 2; bx <= rect.x1 - 2; bx += step) for (let bz = rect.z0 + 2; bz <= rect.z1 - 2; bz += step) bs.push([bx, bz, h(bx, bz)]);
  for (let ax = Math.max(rect.x0 + 2, near[0] - reach); ax <= Math.min(rect.x1 - 2, near[0] + reach); ax += step) for (let az = Math.max(rect.z0 + 2, near[1] - reach); az <= Math.min(rect.z1 - 2, near[1] + reach); az += step) {
    const ha = h(ax, az), away = Math.hypot(ax - near[0], az - near[1]) * 0.03;
    for (const [bx, bz, hb] of bs) {
      // (the length and grade limits, a hair loose and without a root: most pairs end here)
      const d2 = (bx - ax) * (bx - ax) + (bz - az) * (bz - az), dh = hb - ha;
      if (d2 > MAX2 || d2 < MIN2 || dh * dh > GRADE2 * d2) continue;
      const L = Math.hypot(bx - ax, bz - az);
      if (L < BORE.MIN_LEN || L > BORE.MAX_LEN) continue;
      if (Math.abs(dh) / L > BORE.MAX_GRADE) continue;
      // (the most this line could score, all rock and no cutting: it cannot win)
      if (best && 2.4 - L * 0.12 - away + 1e-9 <= best.score) continue;
      const a: Pt = [ax, az], b: Pt = [bx, bz];
      if (!closesOver(h, a, b, L, ha, hb)) continue;
      const stats = boreStats(h, a, b);
      if (!drivable(stats)) continue;
      // a portal is driven into its face, not along it: a bore that meets a face at both ends within minCos of square, and the nearer to square the better
      const ang = Math.min(portalSquareness(h, ax, az, bx - ax, bz - az), portalSquareness(h, bx, bz, ax - bx, az - bz));
      // deep rock is good; short is good; a short cutting is good; stay near the camp
      const score = Math.min(stats.peakCover, 2) * 1.2 - stats.lenU * 0.12 - (stats.openA + stats.openB) * 0.25 - away + (ang - 1) * 2;
      if (ang < minCos) { if (!best) oblique.push({ a, b, stats, score }); continue; }
      // (the coarse grid's hill is a little off the real ground: `accept` re-checks the candidate that would win, on the real thing)
      if ((!best || score > best.score) && (!accept || accept(a, b))) best = { a, b, stats, score };
    }
  }
  if (!best) for (const o of oblique) if ((!best || o.score > best.score) && (!accept || accept(o.a, o.b))) best = o;
  return best ? { a: best.a, b: best.b, stats: best.stats } : null;
}

/**
 * The best bore the land offers near `near` (the camp): a straight run with one end within `reach` of it and the other anywhere in `rect`, scored
 * by how much rock lies over it and how short it and its cuttings are. Coarse (two-unit grid) and pure: `h` is a cheap lookup (the analysed grid), `accept`
 * re-checks a would-be winner against the real ground, and `ends` names the only places the far end may be (the ring wall, say).
 */
export function findBore(h: (x: number, z: number) => number, rect: Rect, near: Pt, reach = 22, accept?: (a: Pt, b: Pt) => boolean, ends?: readonly Pt[]): { a: Pt; b: Pt; stats: BoreStats } | null {
  // a bore that enters its faces reasonably square is chosen when the land allows one; failing that, the best oblique line (the stone portal is drawn to suit it)
  return findBoreSquare(h, rect, near, reach, accept, ends, PORTAL_MIN_COS);
}
