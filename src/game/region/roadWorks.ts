/**
 * The way in, drawn (docs/DECISIONS.md, "Roads follow the land"): from the
 * plan (sim/roadPlan.ts) a curved gravel ribbon on the benched ground, banked
 * on the curves, with what the land asks of it: stone-faced banks where the
 * cut or fill is tall, a guardrail on the drop side and around the hairpins, a
 * culvert with pipe ends and headwalls, a ford or a low-water slab with vent
 * pipes and depth posts, a one-lane plank-and-steel bridge on stone abutments,
 * a rough stone portal at each end of a rock bore, a cattle guard at the gate,
 * a cairn on the pass, a curve-warning sign before each hairpin, a dry-stack
 * wall along a New England lane. Real scale (1 u = 6 m): the drive is 0.55
 * wide, a pickup 0.31 × 0.75, a person 0.28.
 *
 * Draw calls: one ribbon per run of surface plus one merged mesh per material
 * (about 8 in all), however long the road. Procedural only.
 */
import { boreParts } from '../perimeter/boreGeometry';
import { worldUV } from '../buildkit/shell';
import * as THREE from 'three';
import { drapeLine } from '../paths/pathGeometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildRibbon, buildTurnaround } from '../../engine/world/roads/RoadRibbon';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { BED } from '../../sim/roadBed';
import { NO_BED, spanIndices, type RoadPlan } from '../../sim/roadPlan';
import { ROAD_STYLE } from '../../sim/roadStyle';
import { deerCrossings } from '../../sim/roadWildlife';

type Ground = (x: number, z: number) => number;
type V3 = [number, number, number];

/** Merged geometry per material: boxes, beams and tubes are queued, then one mesh each. */
class Parts {
  private readonly _by = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; shadow: boolean }>();
  private _mat(key: KitMaterialId | 'dark' | 'rust' | 'white'): THREE.Material {
    if (key === 'dark') return DARK;
    if (key === 'rust') return RUST;
    if (key === 'white') return WHITE;
    return kitMaterial(key);
  }
  add(key: KitMaterialId | 'dark' | 'rust' | 'white', g: THREE.BufferGeometry, shadow = true): void {
    let e = this._by.get(key);
    if (!e) { e = { mat: this._mat(key), geos: [], shadow }; this._by.set(key, e); }
    e.geos.push(g);
  }
  /** A box `sx` across, `sy` tall, `sz` long, centred at (cx, cy, cz), turned `rot` about y; texture in world units. */
  box(key: KitMaterialId | 'dark' | 'rust' | 'white', cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rot = 0, shadow = true): void {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    scaleBoxUv(g, sx, sy, sz);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(cx, cy, cz));
    this.add(key, g, shadow);
  }
  /** A beam from a to b: `w` wide (horizontal, across), `h` tall. */
  seg(key: KitMaterialId | 'dark' | 'rust' | 'white', a: V3, b: V3, w: number, h: number, shadow = true): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    if (len < 1e-5) return;
    d.divideScalar(len);
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(d, right).normalize();
    const g = new THREE.BoxGeometry(w, h, len);
    scaleBoxUv(g, w, h, len);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, d).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
    this.add(key, g, shadow);
  }
  /** A tube from a to b. */
  tube(key: KitMaterialId | 'dark' | 'rust' | 'white', a: V3, b: V3, r: number, segs = 10, shadow = true): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    if (len < 1e-5) return;
    const g = new THREE.CylinderGeometry(r, r, len, segs, 1, false);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)));
    this.add(key, g, shadow);
  }
  build(into: THREE.Group): void {
    for (const e of this._by.values()) {
      const merged = mergeGeometries(e.geos.map(g => { const x = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(n)) x.deleteAttribute(n); return x; }), false);
      for (const g of e.geos) g.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, e.mat);
      m.castShadow = e.shadow; m.receiveShadow = true;
      into.add(m);
    }
  }
}

/** Faces of a box carry UVs in world units (the kit's textures repeat per TEX_WORLD). */
function scaleBoxUv(g: THREE.BoxGeometry, sx: number, sy: number, sz: number): void {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims: Array<[number, number]> = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const k = f * 4 + v; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
}

const DARK = new THREE.MeshBasicMaterial({ color: 0x15120f, side: THREE.DoubleSide });
const RUST = new THREE.MeshStandardMaterial({ color: 0x7a4a2c, roughness: 0.75, metalness: 0.45 });
const WHITE = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.6 });

// ── helpers ──

export interface Frame { x: number; z: number; y: number; rot: number; fx: number; fz: number; nx: number; nz: number; bank: number }

function frames(plan: RoadPlan): Frame[] {
  const p = plan.pts, n = p.length;
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], rot = Math.atan2(b.x - a.x, b.z - a.z), fx = Math.sin(rot), fz = Math.cos(rot);
    return { x: q.x, z: q.z, y: q.y, rot, fx, fz, nx: fz, nz: -fx, bank: q.bank };
  });
}

/**
 * How far out from the bench edge a bank really stands: the offset (0..`reach`) where the road's ground meets the natural ground again.
 * `cut(o)` is the height of the roads's ground minus the natural at `o` beyond the bench edge. A bank facing never runs on past this
 * (it would lie flat on the grass as a loose strip) and shrinks to nothing where the bank dies away.
 */
export function bankExtent(diffAt: (o: number) => number, reach: number, step = 0.05, eps = 0.02): number {
  let end = 0;
  for (let o = step; o <= reach + 1e-9; o += step) if (Math.abs(diffAt(o)) > eps) end = o;
  return end === 0 ? 0 : Math.min(reach, end + step);
}

/**
 * The tallest a stone facing stands: 0.2 u is 4 ft (SCALE v2: 1 u is 20 ft). A retaining face is a course or two of dry-laid stone at the foot of the bank, running along the
 * road; a taller bank keeps its earth above the facing's top line. Without the cap a 10 ft cut was veneered 14 ft up the slope, a gray slab wider than the road itself.
 */
export const FACING_MAX_HEIGHT = 0.2;
/** Facing stones are laid at the kit's own scale: 9 to 12 in across, what a man lays by hand (at 0.4 they were flat cobbles 2 to 3 ft wide beside a person). */
export const FACING_UV_SCALE = 1;
/** The facing's own look: the kit's fieldstone, fading out by vertex alpha at its outer edge and its ends, so it dies away into the grass and is never cut off square. */
let FACING_MAT: THREE.MeshStandardMaterial | null = null;
const facingMat = (): THREE.MeshStandardMaterial => {
  if (FACING_MAT) return FACING_MAT;
  const src = kitMaterial('fieldstone'), m = src.clone();
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;
  m.vertexColors = true; m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
  return (FACING_MAT = m);
};

/** The horizontal reach of a facing on a bank `heightU` tall: the capped height at the bank's batter, plus a hand's width. Pure, tested. */
export function facingReachMax(heightU: number, ratio: number): number {
  return Math.min(FACING_MAX_HEIGHT, heightU) * ratio + 0.1;
}

/** The narrowest a bank facing may be, as a share of the full reach the bank would have: a narrower band is a sliver (a thin diagonal strip of stone up the slope) and is not drawn. */
export const FACING_MIN_SHARE = 0.45;

/**
 * The reach a station's facing is drawn at: its measured reach `ext` (already limited by the bend's room), or nothing when that is under `FACING_MIN_SHARE` of the bank's
 * full reach `full` (and never under a hand's width, 0.12). Where a bend pinches the bank, the room limit leaves long runs of stations a few tenths wide: drawn, they are
 * a thin diagonal strip of stone running up the slope; left bare, the cut reads as a plain bank. Never raises a reach, so it cannot bring the fold back.
 */
export function facingReach(ext: number, full: number): number {
  return ext < Math.max(0.12, FACING_MIN_SHARE * full) ? 0 : ext;
}

/** A drawn run of facing shorter than this many stations, or one that never gets near the bank's full reach, is a sliver (a thin diagonal band up the slope): not drawn. */
export const FACING_MIN_RUN = 4;
export const FACING_RUN_SHARE = 0.6;

/**
 * The reach drawn at each station: `facingReach` per station, then each run of drawn stations must be at least `FACING_MIN_RUN` long and reach `FACING_RUN_SHARE` of the
 * full reach somewhere (else it is a sliver and is dropped), and each kept run tapers to nothing over its first and last two stations, so a band never starts or ends square.
 * Only ever lowers a reach (it cannot bring the fold back). Pure, tested.
 */
export function facingReaches(ext: readonly number[], full: number): number[] {
  const out = ext.map(e => facingReach(e, full));
  let i = 0;
  while (i < out.length) {
    if (out[i] === 0) { i++; continue; }
    let j = i; while (j + 1 < out.length && out[j + 1] > 0) j++;
    const len = j - i + 1, peak = Math.max(...out.slice(i, j + 1));
    if (len < FACING_MIN_RUN || peak < FACING_RUN_SHARE * full) for (let k = i; k <= j; k++) out[k] = 0;
    else for (let k = i; k <= j; k++) out[k] *= Math.min(1, (k - i + 1) / 3, (j - k + 1) / 3);
    i = j + 1;
  }
  return out;
}

/**
 * Does the winding a, c, b (row r then r+1, offset k then k+1) of a bank strip face up? Rows run along the road (direction t), offsets run out along sg * n (n the road's
 * normal): the triangle's normal is (c - a) x (b - a) = t x (sg * n), whose y component has the sign of sg * (t x n).y. Pure, tested.
 */
export function facingWindingUp(f0: { x: number; z: number; nx: number; nz: number }, f1: { x: number; z: number }, sg: number): boolean {
  const tx = f1.x - f0.x, tz = f1.z - f0.z, ox = f0.nx * sg, oz = f0.nz * sg;
  // y of t x o (t = along the road, o = out), with x right, z toward the viewer: (t x o).y = tz * ox - tx * oz
  return tz * ox - tx * oz > 0;
}

/**
 * A strip following the ground at signed offsets from the bench edge of stations i0..i1 (the stone facing on a bank), UVs in world
 * units. Each row reaches only as far as the bank does (`bankExtent`) and the rows past the flagged span are included so the facing
 * dies away along the slope instead of ending square; a row with no bank collapses to a line.
 */
function bankStrip(fr: readonly Frame[], i0: number, i1: number, sg: number, reachMax: number, ground: Ground, natural: Ground, lift: number): THREE.BufferGeometry | null {
  const rows = i1 - i0 + 1, across = 8, col = new Float32Array(rows * (across + 1) * 4), pos = new Float32Array(rows * (across + 1) * 3), uv = new Float32Array(rows * (across + 1) * 2), idx: number[] = [];
  let sAcc = 0, any = false;
  const at = (r: number, o: number): [number, number] => { const f = fr[i0 + r]; return [f.x + f.nx * sg * (BED.halfW + o), f.z + f.nz * sg * (BED.halfW + o)]; };
  // how far the bank reaches at each row, smoothed along the road: the top edge of the facing is the line of the bank's crest, one clean line, not the jagged outline of a
  // per-row measurement (bankExtent flickers where the cut's slope and the terrain mesh disagree)
  const raw = Array.from({ length: rows }, (_, r) => bankExtent(o => { const [x, z] = at(r, o); return ground(x, z) - natural(x, z); }, reachMax));
  let ext = raw.slice();
  for (let pass = 0; pass < 3; pass++) ext = ext.map((_, r) => { let t = 0, w = 0; for (let d = -4; d <= 4; d++) { const q = r + d; if (q < 0 || q >= rows) continue; const k = 5 - Math.abs(d); t += ext[q] * k; w += k; } return t / w; });
  // on the inside of a bend the offset line is shorter than the road's and folds over itself once the offset passes the bend's radius: the facing stops short of that
  // (insideRoom, tested), so it follows the bend as one clean band and never doubles back
  const room = insideRoom(fr.slice(i0, i1 + 1), sg, BED.halfW);
  ext = ext.map((e, r) => Math.min(e, room[r]));
  const drawn = facingReaches(ext, reachMax);
  for (let r = 0; r < rows; r++) {
    const f = fr[i0 + r];
    if (r > 0) sAcc += Math.hypot(f.x - fr[i0 + r - 1].x, f.z - fr[i0 + r - 1].z);
    // the facing starts a hair out from the bench edge and ends before the toe: it never lies on level ground
    const reach = drawn[r] === 0 ? 0 : Math.max(0, drawn[r] - 0.04);   // (a bank that is only a sliver wide is no facing: no thin strip of stone lying up the slope)
    if (reach > 0.06) any = true;
    let arcRow = 0, prevO = 0;
    for (let k = 0; k <= across; k++) {
      const o = reach * k / across, [x, z] = at(r, o), q = r * (across + 1) + k;
      // laid on the highest ground within a terrain cell across the bank: the terrain mesh is coarser than the ground is sampled, and on a steep cut it rose through the stone
      const [x2, z2] = at(r, o + 0.09), [x3, z3] = at(r, Math.max(0, o - 0.09));
      pos[q * 3] = x; pos[q * 3 + 1] = Math.max(ground(x, z), ground(x2, z2), ground(x3, z3)) + lift; pos[q * 3 + 2] = z;
      // texture coordinates along the road and up the slope (the length of the stone's face, not its plan), in the larger facing scale
      const slope = k === 0 ? 0 : arcRow + Math.hypot(o - prevO, pos[q * 3 + 1] - pos[(q - 1) * 3 + 1]);
      arcRow = slope; prevO = o;
      col[q * 4] = col[q * 4 + 1] = col[q * 4 + 2] = 1; col[q * 4 + 3] = smooth01((1 - k / across) / 0.4) * smooth01(reach / (reachMax * 0.6));
      uv[q * 2] = sAcc * FACING_UV_SCALE; uv[q * 2 + 1] = slope * FACING_UV_SCALE;
    }
  }
  if (!any) return null;
  // wound so the face looks up on whichever side of the road the strip is on (the side flips the strip's handedness: a facing wound the wrong way was lit from below, i.e. black)
  const up = facingWindingUp(fr[i0], fr[Math.min(fr.length - 1, i0 + 1)], sg);
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < across; k++) { const a = r * (across + 1) + k, b = a + 1, c = a + across + 1, d = c + 1; if (up) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * How far out from the road's edge (beyond `halfW` from the center line) an offset line on side `sg` can run before it folds, at each station: on the inside of a
 * bend the offset curve has radius R - offset, so it must stay under ~80 % of R. Outside a bend, or on a straight, there is no limit (Infinity). The turn rate is
 * taken over a window of stations so a one-station kink does not pinch the strip, and the limit is smoothed so the facing edge is a clean line.
 */
export function insideRoom(fr: readonly Frame[], sg: number, halfW: number): number[] {
  const n = fr.length, lim = new Array<number>(n).fill(Infinity);
  for (let r = 0; r < n; r++) {
    // the turn rate over several windows: a kink inside one station pinches hard over a short window, a long sweeping bend only shows over a long one
    for (const win of [1, 2, 3, 5]) {
      const a = fr[Math.max(0, r - win)], b = fr[Math.min(n - 1, r + win)];
      const ds = Math.hypot(b.x - a.x, b.z - a.z);
      if (ds < 1e-6) continue;
      // heading change a -> b, and whether it turns toward the offset side (then this is the inside)
      const dfx = b.fx - a.fx, dfz = b.fz - a.fz, toward = (dfx * fr[r].nx + dfz * fr[r].nz) * sg;
      if (toward <= 0) continue;
      const kappa = Math.hypot(dfx, dfz) / ds;
      if (kappa < 1e-6) continue;
      lim[r] = Math.min(lim[r], Math.max(0, 0.8 / kappa - halfW));
    }
  }
  // smooth the limit along the road (min over a short window, then a taper) so the edge of the facing is one clean line
  const mn = lim.map((_, r) => { let m = Infinity; for (let d = -2; d <= 2; d++) { const q = r + d; if (q >= 0 && q < n) m = Math.min(m, lim[q]); } return m; });
  return mn.map((_, r) => { if (!Number.isFinite(mn[r])) { let m = Infinity; for (let d = -3; d <= 3; d++) { const q = r + d; if (q >= 0 && q < n && Number.isFinite(mn[q])) m = Math.min(m, mn[q] + Math.abs(d) * 0.05); } return m; } return mn[r]; });
}

const smooth01 = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** A strip on the ground with an alpha per vertex (0 at the outer edge, 1 at the inner), for the soft edges of a road. Rows `i0..i1`, offsets `o0..o1` (signed, left positive). */
export function featherStrip(fr: readonly Frame[], i0: number, i1: number, o0: number, o1: number, ground: Ground, lift: number, rgb: [number, number, number], alphaAt: (row: number, u: number) => number, across = 4): THREE.BufferGeometry | null {
  const rows = i1 - i0 + 1;
  if (rows < 2) return null;
  const pos = new Float32Array(rows * (across + 1) * 3), col = new Float32Array(rows * (across + 1) * 4), idx: number[] = [];
  for (let r = 0; r < rows; r++) {
    const f = fr[i0 + r];
    for (let k = 0; k <= across; k++) {
      const u = k / across, o = o0 + (o1 - o0) * u, x = f.x + f.nx * o, z = f.z + f.nz * o, q = r * (across + 1) + k;
      pos[q * 3] = x; pos[q * 3 + 1] = ground(x, z) + lift; pos[q * 3 + 2] = z;
      col[q * 4] = rgb[0]; col[q * 4 + 1] = rgb[1]; col[q * 4 + 2] = rgb[2]; col[q * 4 + 3] = alphaAt(r, u);
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < across; k++) { const a = r * (across + 1) + k, b = a + 1, c = a + across + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

let EDGE_MAT: THREE.Material | null = null;
const edgeMat = (): THREE.Material => EDGE_MAT ??= new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 1, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

/** The shoulder (a gravel wash 0.12 either side of the surface, soft at its outer edge, fading out along the last stations of a road that ends on open ground) and the ditch on a cut bank's foot. */
export function edgeGeometries(fr: readonly Frame[], a: number, b: number, w: number, cover: Uint8Array, plan: RoadPlan, ground: Ground, startOpen: boolean, endOpen: boolean, tail = 0): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], half = w / 2, FADE = 8, rows = b - a + 1;
  // a dead-end drive tapers (RoadRibbon `tail`): its pale shoulder is gone over the first 60% of the taper, so no halo wraps the narrow tip
  const cum: number[] = [0]; for (let i = a + 1; i <= b; i++) cum.push(cum[cum.length - 1] + Math.hypot(fr[i].x - fr[i - 1].x, fr[i].z - fr[i - 1].z));
  const total = cum[cum.length - 1] ?? 0, tailK = (r: number) => tail > 0 && endOpen && total >= tail * 1.5 ? 1 - smooth01((cum[r] - (total - tail)) / (tail * 0.6)) : 1;
  const endK = (r: number) => Math.min(startOpen ? smooth01(r / FADE) : 1, endOpen ? smooth01((rows - 1 - r) / FADE) : 1) * tailK(r);
  for (const sg of [1, -1]) {
    const lo = sg > 0 ? half - 0.03 : -(half + 0.2), hi = sg > 0 ? half + 0.2 : -(half - 0.03);
    // u runs from the first offset to the second: alpha 1 at the surface edge, 0 at the far edge
    const g = featherStrip(fr, a, b, lo, hi, ground, 0.016, [0.25, 0.205, 0.135], (r, u) => 0.75 * endK(r) * (sg > 0 ? 1 - u : u));
    if (g) out.push(g);
  }
  // a ditch where the bank is cut: the dark gutter at the foot of the cut, a little out from the shoulder
  for (const wl of plan.walls) {
    if (wl.kind !== 'cut') continue;
    const sg = wl.side === 'L' ? 1 : -1;
    let i0 = -1, i1 = -1;
    for (let i = a; i <= b; i++) { if (cover[i]) continue; const s = plan.pts[i].s; if (s >= wl.s0 - 1e-6 && s <= wl.s1 + 1e-6) { if (i0 < 0) i0 = i; i1 = i; } }
    if (i0 < 0 || i1 - i0 < 2) continue;
    const o0 = sg * (half + 0.1), o1 = sg * (half + 0.3), len = i1 - i0;
    const g = featherStrip(fr, i0, i1, Math.min(o0, o1), Math.max(o0, o1), ground, 0.014, [0.2, 0.17, 0.13], (r, u) => 0.55 * smooth01(Math.min(r, len - r) / 4) * Math.sin(Math.PI * u));
    if (g) out.push(g);
  }
  return out;
}

export interface RoadWorksOpts {
  /** The drive is built (benched, structures, walls); else a two-track along the survey line. */
  built: boolean;
  /** Surface material for the built road, and the two-track's. */
  surface: THREE.Material; track: THREE.Material;
  driveW: number;
  /** The bridge on the way in is down: its abutments stand, the deck and rails are gone. */
  bridgeDown?: boolean;
  /** The natural ground (no road): culverts find where the fill meets it. */
  natural: Ground;
  /** A dead-end drive: the last this-many units round off (not for a road that ends under a sally port's apron). */
  endTaper?: number;
  /** This drive ends in another one (a corner lot's second drive): its surface lies a hair under the other's where they meet. */
  joins?: boolean;
  /** Another drive joins this one over this stretch (units along it): no wall, rail or post stands across its mouth. */
  mouthAt?: readonly [number, number];
  /** The gravel of the turnaround laid over that end (`RoadRibbon.buildTurnaround`). */
  yard?: THREE.Material;
  /** Texture repeats along the built surface per repeat of its own length: the drive is about half a county road wide, so its grain drew out along it. */
  grain?: number;
}
/** Half the opening kept where another drive joins (units: 40 ft of it in all, a truck's turn). */
const MOUTH = 1;

/** The same line with stations no further apart than `step` over its last `len` units (and at the point where they begin). */
export function fineEnd(line: ReadonlyArray<[number, number]>, len: number, step: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let left = len;
  for (let i = line.length - 1; i > 0; i--) {
    const b = line[i], a = line[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.push(b);
    if (left <= 0 || l < 1e-6) continue;
    const stop = Math.min(l, left), k = Math.ceil(stop / step);
    for (let j = 1; j <= k; j++) { const t = stop * j / k / l; if (t < 1 - 1e-6) out.push([b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t]); }
    left -= l;
  }
  out.push(line[0]);
  return out.reverse();
}

/** Everything the plan draws on the ground, in one group. */
export function buildRoadWorks(plan: RoadPlan, ground: Ground, o: RoadWorksOpts): THREE.Group {
  const group = new THREE.Group();
  group.name = 'roadworks';
  const fr = frames(plan), n = fr.length;
  const style = ROAD_STYLE[plan.region];
  /** The first station at or past a distance along the road. */
  const stationAt = (sAlong: number) => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (plan.pts[m].s < sAlong) lo = m + 1; else hi = m; } return lo; };
  // the surface runs: everything but the spans a deck, a bore or a slab covers
  const cover = new Uint8Array(n);
  // (the ribbon runs on to the first and last station of the span, so no gap shows at a portal or an abutment)
  if (o.built) for (const s of plan.structures) if (NO_BED.has(s.kind)) { const [a, b] = spanIndices(plan, s); for (let i = a + 1; i < b; i++) cover[i] = 1; }
  const runs: Array<[number, number]> = [];
  for (let i = 0; i < n;) {
    if (cover[i]) { i++; continue; }
    let j = i; while (j + 1 < n && !cover[j + 1]) j++;
    if (j - i >= 1) runs.push([i, j]);
    i = j + 1;
  }
  const shut = (i: number): boolean => o.mouthAt !== undefined && (s => s > o.mouthAt![0] - MOUTH && s < o.mouthAt![1] + MOUTH)(plan.pts[Math.min(n - 1, Math.max(0, i))].s);
  const w = o.built ? o.driveW : o.driveW * 0.55;
  for (const [a, b] of runs) {
    let line = fr.slice(a, b + 1).map(f => [f.x, f.z] as [number, number]);
    if (b === n - 1 && o.endTaper) line = fineEnd(line, o.endTaper * (w / o.driveW), 0.08);   // (the rounded end needs close stations)
    // (stations are added where the ground bulges between two of them: a two-track over lumpy ground dived under it and came up again, in torn pieces)
    const lift = o.built ? (o.joins ? 0.019 : 0.024) : 0.006, tail = b === n - 1 ? (o.endTaper ?? 0) * (w / o.driveW) : 0;   // (the two-track lies lower than a laid path, 0.016, so it passes under the gravel where they cross)
    line = drapeLine(line, ground, { half: line.map(() => w / 2), color: line.map(() => [1, 1, 1, 1] as const), lift }).line.map(q => [q[0], q[1]] as [number, number]);
    const m = new THREE.Mesh(buildRibbon(line, w, ground, lift, 4, tail), o.built ? o.surface : o.track);
    if (o.built && o.grain) { const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * o.grain); }
    m.name = o.joins ? 'drive_ribbon2' : 'drive_ribbon'; m.receiveShadow = true; group.add(m);
    if (o.built && o.yard && o.endTaper && b === n - 1) {
      const e = line[line.length - 1], p = line.slice().reverse().find(q => Math.hypot(q[0] - e[0], q[1] - e[1]) > 0.3) ?? line[0], l = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1;
      const t = new THREE.Mesh(buildTurnaround(e, [(e[0] - p[0]) / l, (e[1] - p[1]) / l], w / 2, ground), o.yard);
      t.name = 'turnaround'; t.receiveShadow = true; t.renderOrder = 2; group.add(t);
    }
  }
  if (!o.built) return group;
  // ── the edge of the road blends into the ground: a gravel shoulder that fades out across and away at the ends, a ditch on the cut side ──
  const edge: THREE.BufferGeometry[] = [];
  for (const [a, b] of runs) edge.push(...edgeGeometries(fr, a, b, w, cover, plan, ground, a === 0, b === n - 1, b === n - 1 ? (o.endTaper ?? 0) : 0));
  const edgeMerged = edge.length ? mergeGeometries(edge, false) : null;
  for (const g of edge) g.dispose();
  if (edgeMerged) { const m = new THREE.Mesh(edgeMerged, edgeMat()); m.receiveShadow = true; m.renderOrder = 1; group.add(m); }   // (one mesh for every soft edge of the road)

  const parts = new Parts();
  const stone = new Parts();
  // ── stone facing on tall banks, a parapet on a tall fill ──
  for (const wl of plan.walls) {
    const i0 = stationAt(wl.s0 - 1e-6), i1 = stationAt(wl.s1 + 1e-6);
    if (i1 <= i0) continue;
    const sg = wl.side === 'L' ? 1 : -1, reach = facingReachMax(wl.heightU, wl.kind === 'cut' ? BED.cutRatio : BED.fillRatio);
    // (a few stations either side: the facing fades out along the slope where the bank dies away, never ends square on the grass)
    const g = bankStrip(fr, Math.max(0, i0 - 6), Math.min(n - 1, i1 + 6), sg, reach, ground, o.natural, 0.014);
    if (!g) continue;
    const mesh = new THREE.Mesh(g, facingMat());
    mesh.renderOrder = 1; mesh.receiveShadow = true; mesh.castShadow = false;
    group.add(mesh);
    // (a parapet of one unbroken course, lower toward each end: the curb does not stop square)
    if (wl.kind === 'fill') for (let i = i0; i < i1; i += 2) {
      if (shut(i)) continue;
      const f = fr[i], ox = f.x + f.nx * sg * (BED.halfW + 0.02), oz = f.z + f.nz * sg * (BED.halfW + 0.02);
      const ramp = Math.min(1, (i - i0 + 2) / 6, (i1 - i + 2) / 6), hgt = (0.06 + 0.01 * ((i * 7) % 3)) * (0.35 + 0.65 * ramp);
      stone.box('fieldstone', ox, ground(ox, oz) + hgt / 2, oz, 0.07, hgt, 1.04, f.rot);
    }
  }
  // ── guardrail ──
  const rail = style.guardrail;
  for (const r of plan.rails) {
    const i0 = stationAt(r.s0 - 1e-6);
    let i1 = i0; while (i1 + 1 < n && plan.pts[i1 + 1].s <= r.s1 + 1e-6) i1++;
    if (i1 <= i0) continue;
    const sg = r.side === 'L' ? 1 : -1;
    let prev: V3 | null = null;
    for (let i = i0; i <= i1; i += 3) {
      const f = fr[i], x = f.x + f.nx * sg * (BED.halfW - 0.02), z = f.z + f.nz * sg * (BED.halfW - 0.02), y = ground(x, z);
      if (shut(i)) { prev = null; continue; }
      if (rail === 'steel') {
        parts.box('steel', x, y + 0.05, z, 0.02, 0.1, 0.02, f.rot);
        const top: V3 = [x, y + 0.095, z];
        if (prev) parts.seg('steel', prev, top, 0.012, 0.055);
        prev = top;
      } else {
        // log posts and a rail: weathered timber
        parts.box('wood_dark', x, y + 0.045, z, 0.032, 0.09, 0.032, f.rot);
        const top: V3 = [x, y + 0.075, z];
        if (prev) parts.tube('wood_mid', prev, top, 0.016, 6);
        prev = top;
      }
    }
  }
  // ── structures ──
  for (const sx of plan.structures) {
    const [a, b] = spanIndices(plan, sx);
    switch (sx.kind) {
      case 'culvert': case 'arch_culvert': culvert(parts, fr, a, b, ground, o.natural, sx.kind === 'arch_culvert'); break;
      case 'ford': case 'low_water': slab(parts, fr, plan, a, b, ground, sx.kind === 'low_water'); break;
      case 'bridge1': case 'bridge': bridge(parts, stone, fr, plan, a, b, ground, sx.kind === 'bridge', !!o.bridgeDown); break;
      case 'tunnel': portals(group, parts, plan, a, b, ground); break;
      case 'cattle_guard': cattleGuard(parts, fr[Math.round((a + b) / 2)]); break;
      case 'pass': cairn(stone, fr[Math.round((a + b) / 2)], ground); break;
    }
  }
  // ── signs and delineators on the hairpins ──
  for (const h of plan.hairpins) {
    // the sign stands on the outside of the approach, 4 units before the apex, turned to the traffic coming in
    const i = stationAt(h.s - 4), f = fr[i], outSide = h.out === 'L' ? 1 : -1;
    const x = f.x + f.nx * outSide * (BED.halfW + 0.05), z = f.z + f.nz * outSide * (BED.halfW + 0.05), y = ground(x, z);
    parts.box('steel', x, y + 0.08, z, 0.012, 0.16, 0.012, f.rot);
    const sign = new THREE.BoxGeometry(0.11, 0.11, 0.008);
    sign.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 4));
    sign.applyMatrix4(new THREE.Matrix4().makeRotationY(f.rot + Math.PI).setPosition(x, y + 0.2, z));
    parts.add('paint_yellow', sign);
    // delineator posts around the apex
    for (let k = stationAt(h.s - 2.5); k < n && plan.pts[k].s < h.s + 2.5; k += 5) {
      if (shut(k)) continue;
      const q = fr[k], px = q.x + q.nx * outSide * (BED.halfW + 0.03), pz = q.z + q.nz * outSide * (BED.halfW + 0.03);
      parts.box('white', px, ground(px, pz) + 0.035, pz, 0.014, 0.07, 0.014, q.rot);
    }
  }
  // ── wildlife crossing signs: a yellow diamond with a deer, either side of every crossing deer use (sim/roadWildlife.ts) ──
  for (const c of deerCrossings(plan)) for (const dir of [-1, 1]) {
    if (o.bridgeDown && (c.kind === 'bridge' || c.kind === 'bridge1')) continue;   // (no road over it now: nothing to warn of)
    const i = stationAt(c.s + dir * 3.5), f = fr[Math.min(n - 1, Math.max(0, i))];
    if (cover[i]) continue;
    // on the verge the traffic meets it on: coming in (dir -1) on the right of the heading, going out on the left of it
    const side = dir < 0 ? -1 : 1, x = f.x + f.nx * side * (BED.halfW + 0.04), z = f.z + f.nz * side * (BED.halfW + 0.04), y = ground(x, z), face = f.rot + (dir < 0 ? Math.PI : 0);
    parts.box('steel', x, y + 0.08, z, 0.012, 0.16, 0.012, f.rot);
    const sign = new THREE.BoxGeometry(0.11, 0.11, 0.008);
    sign.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 4));
    sign.applyMatrix4(new THREE.Matrix4().makeRotationY(face).setPosition(x, y + 0.2, z));
    parts.add('paint_yellow', sign);
    // the deer: a dark body, a neck and head, four legs, set a hair proud of the sign's face
    const px = Math.sin(face) * 0.006, pz = Math.cos(face) * 0.006, rx = Math.cos(face), rz = -Math.sin(face);
    const put = (dx: number, dy: number, w: number, h: number) => parts.box('dark', x + px + rx * dx, y + 0.2 + dy, z + pz + rz * dx, w, h, 0.004, face, false);
    put(0, -0.005, 0.044, 0.02);          // body
    put(0.026, 0.017, 0.01, 0.026);       // neck
    put(0.034, 0.03, 0.016, 0.009);       // head
    put(0.03, 0.044, 0.014, 0.012);       // antlers
    for (const lx of [-0.018, -0.008, 0.008, 0.018]) put(lx, -0.025, 0.005, 0.022);   // legs
  }
  // ── a dry-stack wall along the lane (New England) ──
  if (style.laneWall) {
    const gate = plan.gateAt;
    for (const sg of [1, -1]) for (let i = gate + 6; i < n - 8; i += 2) {
      if (cover[i] || shut(i)) continue;
      const f = fr[i], x = f.x + f.nx * sg * (BED.halfW + 0.14), z = f.z + f.nz * sg * (BED.halfW + 0.14), y = ground(x, z);
      if (Math.abs(y - f.y) > 0.14 || fr[Math.max(0, i - 2)] === undefined) continue;
      // gaps: a gate gap now and then and where the road bends hard
      if ((i * 31 + (sg > 0 ? 7 : 3)) % 41 < 3) continue;
      stone.box('fieldstone', x, y + 0.045, z, 0.07, 0.09 + 0.012 * ((i * 13) % 4), 0.62, f.rot);
    }
  }
  parts.build(group);
  stone.build(group);
  return group;
}

// ── culvert: a corrugated pipe through the fill, ends at the toe of the slope, a headwall each ──

/** The two mouths of a culvert under the road at frame `f` (the toe of the fill each side, under the road surface), and the pipe radius. */
export function culvertEnds(f: Pick<Frame, 'x' | 'z' | 'y' | 'nx' | 'nz'>, ground: Ground, natural: Ground, big: boolean): { A: V3; B: V3; r: number } {
  const r = big ? 0.08 : 0.05;
  const toe = (sg: number): V3 => {
    // walk out along the cross-section to where the fill slope meets the natural ground
    let o = BED.halfW + 0.1;
    for (; o < 4; o += 0.05) { const x = f.x + f.nx * sg * o, z = f.z + f.nz * sg * o; if (ground(x, z) - natural(x, z) < 0.02) break; }
    const x = f.x + f.nx * sg * (o + 0.06), z = f.z + f.nz * sg * (o + 0.06);
    // (the pipe runs under the road: where the bed is cut into the hill the natural ground at the toe stands above the road, and a pipe laid on it lay on top of the road)
    return [x, Math.min(natural(x, z) + r + 0.01, f.y - r - 0.045), z];
  };
  return { A: toe(1), B: toe(-1), r };
}

function culvert(parts: Parts, fr: readonly Frame[], a: number, b: number, ground: Ground, natural: Ground, big: boolean): void {
  const f = fr[Math.round((a + b) / 2)];
  const { A, B, r } = culvertEnds(f, ground, natural, big);
  // the pipe: corrugated metal
  parts.tube('steel', A, B, r, 12);
  for (const e of [A, B]) {
    // a headwall of concrete around the mouth
    parts.box('concrete', e[0], e[1] - r * 0.2, e[2], 0.2 + (big ? 0.1 : 0), r * 2.6, 0.04, f.rot + Math.PI / 2);
    // the dark inside
    parts.tube('dark', [e[0], e[1], e[2]], [e[0] + (e === A ? -1 : 1) * f.nx * 0.001, e[1], e[2] + (e === A ? -1 : 1) * f.nz * 0.001], r * 0.92, 10, false);
  }
}

// ── a ford / low-water slab with vent pipes and depth posts ──

function slab(parts: Parts, fr: readonly Frame[], plan: RoadPlan, a: number, b: number, ground: Ground, vents: boolean): void {
  const lo = Math.max(0, a - 1), hi = Math.min(fr.length - 1, b + 1);
  for (let i = lo; i < hi; i++) {
    const p = fr[i], q = fr[i + 1], len = Math.hypot(q.x - p.x, q.z - p.z);
    const y = (plan.pts[i].y + plan.pts[i + 1].y) / 2;
    parts.box('concrete', (p.x + q.x) / 2, y - (vents ? 0.07 : 0.03), (p.z + q.z) / 2, 0.62, vents ? 0.14 : 0.06, len + 0.04, Math.atan2(q.x - p.x, q.z - p.z), true);
  }
  const mid = fr[Math.round((a + b) / 2)];
  if (vents) {
    // three vent pipes through the slab, mouths showing on both faces
    for (const k of [-0.18, 0, 0.18]) for (const sg of [1, -1]) {
      const x = mid.x + mid.fx * k + mid.nx * sg * 0.32, z = mid.z + mid.fz * k + mid.nz * sg * 0.32;
      parts.tube('dark', [x, plan.pts[Math.round((a + b) / 2)].y - 0.08, z], [x + mid.nx * sg * 0.01, plan.pts[Math.round((a + b) / 2)].y - 0.08, z + mid.nz * sg * 0.01], 0.034, 10, false);
    }
  }
  // depth posts at each end: white with a red band, 1 m
  for (const [i, sg] of [[lo, 1], [hi, 1], [lo, -1], [hi, -1]] as const) {
    const f = fr[i], x = f.x + f.nx * sg * 0.34, z = f.z + f.nz * sg * 0.34, y = ground(x, z);
    parts.box('white', x, y + 0.1, z, 0.02, 0.2, 0.02, f.rot);
    parts.box('paint_red', x, y + 0.17, z, 0.022, 0.04, 0.022, f.rot);
  }
}

// ── a one-lane bridge: plank deck on two steel girders, stone abutments, a rail each side ──

/** A box along the road that rises `dy` over its length (`Parts.box` where it is level). */
function beam(parts: Parts, key: KitMaterialId | 'rust', cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rot: number, dy: number): void {
  if (Math.abs(dy) < 0.004) { parts.box(key, cx, cy, cz, sx, sy, sz, rot); return; }
  const hx = Math.sin(rot) * sz / 2, hz = Math.cos(rot) * sz / 2;
  parts.seg(key, [cx - hx, cy - dy / 2, cz - hz], [cx + hx, cy + dy / 2, cz + hz], sx, sy);
}

function bridge(parts: Parts, stone: Parts, fr: readonly Frame[], plan: RoadPlan, a: number, b: number, ground: Ground, big: boolean, down: boolean, deckW?: number): void {
  const W = deckW ?? (big ? 0.78 : 0.62);
  for (let i = a; !down && i < b; i++) {
    const p = fr[i], q = fr[i + 1], len = Math.hypot(q.x - p.x, q.z - p.z), y = (plan.pts[i].y + plan.pts[i + 1].y) / 2, rot = Math.atan2(q.x - p.x, q.z - p.z);
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, nx = Math.cos(rot), nz = -Math.sin(rot);
    // (planks and girders lie along the slope of the deck: level ones stood up through the pavement as a stair on a bridge that falls)
    beam(parts, 'deck', mx, y - 0.0175, mz, W, 0.035, len + 0.02, rot, plan.pts[i + 1].y - plan.pts[i].y);
    for (const s of [-1, 1]) {
      beam(parts, 'rust', mx + nx * s * W * 0.34, y - 0.085, mz + nz * s * W * 0.34, 0.032, 0.07, len + 0.02, rot, plan.pts[i + 1].y - plan.pts[i].y);
    }
    // cross-bracing every few stations
    if ((i - a) % 3 === 0) parts.box('rust', mx, y - 0.075, mz, W * 0.7, 0.012, 0.014, rot);
  }
  // rails: posts every 0.3, two bars
  for (const s of down ? [] : [-1, 1]) {
    let prev: V3 | null = null, prev2: V3 | null = null;
    for (let i = a; i <= b; i += 2) {
      const f = fr[i], x = f.x + f.nx * s * (W / 2 - 0.015), z = f.z + f.nz * s * (W / 2 - 0.015), y = plan.pts[i].y;
      parts.box('steel', x, y + 0.075, z, 0.02, 0.15, 0.02, f.rot);
      const t1: V3 = [x, y + 0.14, z], t2: V3 = [x, y + 0.075, z];
      if (prev) parts.seg('steel', prev, t1, 0.012, 0.014);
      if (prev2) parts.seg('steel', prev2, t2, 0.012, 0.012);
      prev = t1; prev2 = t2;
    }
  }
  // abutments: stone blocks down to the ground, a little wider than the deck, with wing walls
  for (const [i, dir] of [[a, -1], [b, 1]] as const) {
    const f = fr[i], y = plan.pts[i].y;
    const x = f.x + f.fx * dir * 0.06, z = f.z + f.fz * dir * 0.06;
    let low = Infinity;
    for (const k of [-1, 0, 1]) low = Math.min(low, ground(x + f.nx * k * W * 0.45, z + f.nz * k * W * 0.45));
    const hgt = Math.max(0.12, y - low + 0.05);
    stone.box('fieldstone', x, y - 0.035 - hgt / 2 + 0.035, z, W + 0.16, hgt, 0.16, f.rot);
    for (const s of [-1, 1]) stone.box('fieldstone', x - f.fx * dir * 0.09 + f.nx * s * (W / 2 + 0.1), y - hgt * 0.4, z - f.fz * dir * 0.09 + f.nz * s * (W / 2 + 0.1), 0.1, hgt * 0.8, 0.32, f.rot);
  }
  void big;
}

// ── a rock bore: the same portals, wing walls, banked earth and dark tube as the rock tunnel (game/perimeter/boreGeometry.ts) ──

let _boreDark: THREE.MeshStandardMaterial | null = null;
const boreDark = (): THREE.MeshStandardMaterial => (_boreDark ??= new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1, side: THREE.BackSide }));

/** The road's two ends of a bore: where the plan's stations meet the face, with the ground the portals are set into (the road's own height at each end). */
/** Stations (0.5 u each) the faces stand out in the cutting from where the hill closes over, and how deep the headwall block is (a lined mouth 11 m long: longer than the ramp where the cut ends, so the hill never lies across the arch). */
export const FACE_OUT = 2, FACE_DEPTH = 1.9;
export function borePortals(plan: RoadPlan, a: number, b: number, ground: Ground): { pts: Array<[number, number]>; ground: Ground } {
  // the faces stand `FACE_OUT` stations out in the cutting, clear of the wall where the cut ends: a mesh cell cannot make a vertical step, so the ramp up to the hill would otherwise lie over the face
  const A = plan.pts[Math.max(0, a - FACE_OUT)], B = plan.pts[Math.min(plan.pts.length - 1, b + FACE_OUT)];
  return { pts: [[A.x, A.z], [B.x, B.z]], ground: (x, z) => (Math.hypot(x - A.x, z - A.z) < 1e-4 ? A.y : Math.hypot(x - B.x, z - B.z) < 1e-4 ? B.y : ground(x, z)) };
}

function portals(group: THREE.Group, parts: Parts, plan: RoadPlan, a: number, b: number, ground: Ground): void {
  const bp = borePortals(plan, a, b, ground), bore = boreParts(bp.pts, bp.ground, 1, true, false, false, FACE_DEPTH, false);
  for (const [m, g] of bore.parts) parts.add(m, worldUV(g));
  if (bore.tube) { const t = new THREE.Mesh(bore.tube, boreDark()); t.receiveShadow = false; group.add(t); }
}

// ── a cattle guard at the gate: pit, rails, concrete ends ──

function cattleGuard(parts: Parts, f: Frame): void {
  parts.box('dark', f.x, f.y - 0.01, f.z, 0.56, 0.005, 0.5, f.rot, false);
  for (let k = -3; k <= 3; k++) {
    const cx = f.x + f.fx * k * 0.065, cz = f.z + f.fz * k * 0.065;
    parts.tube('steel', [cx - f.nx * 0.28, f.y + 0.012, cz - f.nz * 0.28], [cx + f.nx * 0.28, f.y + 0.012, cz + f.nz * 0.28], 0.011, 6);
  }
  for (const s of [-1, 1]) parts.box('concrete', f.x + f.fx * s * 0.27, f.y + 0.004, f.z + f.fz * s * 0.27, 0.6, 0.02, 0.06, f.rot);
}

// ── a cairn on the pass ──

function cairn(stone: Parts, f: Frame, ground: Ground): void {
  const x = f.x + f.nx * 0.5, z = f.z + f.nz * 0.5, y = ground(x, z);
  stone.box('fieldstone', x, y + 0.02, z, 0.16, 0.04, 0.14, f.rot + 0.3);
  stone.box('fieldstone', x, y + 0.055, z, 0.11, 0.035, 0.1, f.rot - 0.2);
  stone.box('fieldstone', x, y + 0.085, z, 0.07, 0.03, 0.07, f.rot + 0.7);
  stone.box('fieldstone', x, y + 0.108, z, 0.04, 0.025, 0.04, f.rot);
}


// ── the county road over a creek, a ravine or a gorge: a two-lane deck on girders (deeper for a long span), stone abutments, piers where the floor is far below ──

export interface CountyBridgeIn { z0: number; z1: number; deckY: (z: number) => number; x: (z: number) => number; width: number }

export function buildCountyBridges(gaps: readonly CountyBridgeIn[], ground: Ground, step = 0.5): THREE.Group {
  const group = new THREE.Group();
  group.name = 'countybridges';
  const parts = new Parts(), stone = new Parts();
  for (const g of gaps) {
    const pts: RoadPlan['pts'] = [];
    for (let z = g.z0, s = 0; z <= g.z1 + 1e-6; z += step, s += step) pts.push({ x: g.x(z), z, y: g.deckY(z), s, bank: 0 });
    if (pts.length < 3) continue;
    const plan = { pts } as RoadPlan, fr = frames(plan), a = 0, b = pts.length - 1, W = g.width + 0.12;
    bridge(parts, stone, fr, plan, a, b, ground, true, false, W);
    // a deeper girder under a long span, and piers down to the floor every ~8 units where it is far below
    // (gfx116: the deep girder was RUST, a half-metal steel that printed from eye level as one dark flat bar floating on the skyline in PNW and Appalachia; a long county span is concrete girders, pale beside the piers, so the deck reads as a bridge)
    const len = (g.z1 - g.z0), gd = Math.min(0.5, Math.max(0.1, len * 0.012));
    if (gd > 0.12) for (const sd of [-1, 1]) for (let i = 0; i < b; i++) {
      const p = fr[i], q = fr[i + 1], y = (pts[i].y + pts[i + 1].y) / 2, rot = Math.atan2(q.x - p.x, q.z - p.z);
      beam(parts, 'concrete', (p.x + q.x) / 2 + Math.cos(rot) * sd * W * 0.34, y - 0.07 - gd / 2, (p.z + q.z) / 2 - Math.sin(rot) * sd * W * 0.34, 0.03, gd, Math.hypot(q.x - p.x, q.z - p.z) + 0.02, rot, pts[i + 1].y - pts[i].y);
    }
    const piers = Math.max(0, Math.round(len / 8) - 1);
    for (let k = 1; k <= piers; k++) {
      const i = Math.round((k / (piers + 1)) * b), f = fr[i], floor = Math.min(ground(f.x, f.z), ground(f.x + f.nx * W * 0.4, f.z + f.nz * W * 0.4), ground(f.x - f.nx * W * 0.4, f.z - f.nz * W * 0.4));
      const top = pts[i].y - 0.07 - gd, hgt = top - floor + 0.05;
      if (hgt > 0.3) stone.box('concrete', f.x, floor + hgt / 2 - 0.05, f.z, W * 0.8, hgt, 0.3, f.rot);
    }
  }
  parts.build(group); stone.build(group);
  return group;
}
