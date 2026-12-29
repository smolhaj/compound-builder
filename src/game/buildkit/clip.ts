/**
 * Clip audit (pure, no THREE): oriented boxes of every solid thing the interior kit places (each authored part of a furniture piece,
 * each wall segment, each clear zone in front of a door or a stair), so a test can fail on any piece that stands in a wall, in another
 * piece or in a doorway. `interior.ts` records into `CLIP` while `CLIP.on` (the build-kit audit switches it on); nothing is recorded in the game.
 * `piece()` also uses the same list to FIT each new piece: a piece that stands in a wall, another piece, a doorway or outside its room is nudged to the nearest clear spot (a few centimeters to a few decimeters), or dropped if it has none and is not essential.
 * Units are world units (1 = 6 m), the building's own frame. A box is a rectangle in plan (center, half sizes, turn) with a height range.
 */
/** ('roof': a roof slab, rafter or purlin; recorded by the audit only) */
export type SolidKind = 'item' | 'wall' | 'clear' | 'roof';

export interface Solid {
  kind: SolidKind;
  /** The building being built when this was recorded. */
  owner: string;
  /** Which placed piece it belongs to (parts of one piece never clash with each other). Walls: -1. */
  item: number;
  /** What the piece is (a `tag` set by the furniture function, else the layer). */
  tag: string;
  cx: number; cz: number; hx: number; hz: number;
  /** Turn about +y (three.js rotateY): local x maps to (cos, -sin). */
  rot: number;
  y0: number; y1: number;
  /** A piece placed non-solid (rug, wall shelf, pegs, a lamp) never blocks. */
  solid: boolean;
  /** Layer it was sent to (interior, loft, walls ...). */
  layer: string;
  /**
   * The tight oriented box of a part that is tilted or turned inside its piece (a stair stringer, a rail, a turned armchair): the plan box above
   * is then only its bounding box (used for the broad phase), and overlaps are tested with this box (3D SAT) so a close layout is neither
   * flagged nor passed wrongly. `c` is the box center as an offset from (cx, middle of y0..y1, cz); `u` are its three unit axes and `h` its half sizes, building frame.
   */
  obb?: Obb;
  /** Recorded for the audit only: the fitter never moves a piece to clear it (boxes added straight to the parts, `shell.ts` recordRaw, were there before the furniture was fitted, and fitting around them would move furniture). */
  soft?: boolean;
  /**
   * Audit only (`CLIP.audit`): a round part (a pot, a flue, a drum, a bent tube, a log) as a stack or chain of cylinders in the building frame, each center an offset like `obb.c`.
   * `gap` marks what only the wider audit records (roofs, rafters, round raw parts): such a pair is always tested with the exact shapes, the older checks keep the part's bounding box.
   */
  round?: Cyl[];
  /** Works `round` out the first time a check needs it (most parts are never near anything). Null: not round after all; a raw part is then not checked, a piece's part keeps its box. */
  fit?: () => Cyl[] | null;
  gap?: boolean;
}

export type V3 = [number, number, number];
export interface Obb { c: V3; u: [V3, V3, V3]; h: V3 }
/** A cylinder: center, unit axis, half length and radius. */
export interface Cyl { c: V3; u: V3; h: number; r: number }

export interface RoomBox { owner: string; left: number; right: number; back: number; front: number; y0: number; y1: number }

export const CLIP: {
  on: boolean; owner: string; item: number;
  /** The clip audit is running: roofs, rafters and round parts are recorded too (never in the game: they are not needed to fit furniture and would cost build time). */
  audit: boolean;
  /** Set while clutter (things that stand on or hang by furniture: plates, jars, pictures) is placed: not recorded. */
  skip: boolean;
  solids: Solid[]; rooms: RoomBox[];
  /** The piece being built right now (furniture functions set `tag`, and add clear zones in its own frame). */
  cur: { tag: string; named: boolean; zones: Array<{ lx: number; lz: number; hx: number; hz: number; y0: number; y1: number }> } | null;
} = { on: false, audit: false, owner: '', item: 0, skip: false, solids: [], rooms: [], cur: null };

/** Start recording a building (`buildLayers` does this): a fresh list, and furniture placed from now on is fitted against it. */
export function clipBegin(owner = ''): void { CLIP.on = true; CLIP.owner = owner; CLIP.item = 0; CLIP.skip = false; CLIP.solids = []; CLIP.rooms = []; CLIP.cur = null; }
/** Stop recording; the list of the building just built stays readable (the audit reads it). */
export function clipEnd(): void { CLIP.on = false; CLIP.skip = false; CLIP.cur = null; }

/** Name the piece being built (when auditing). */
export function clipTag(tag: string): void { if (CLIP.on && CLIP.cur && !CLIP.cur.named) { CLIP.cur.tag = tag; CLIP.cur.named = true; } }
/** A clear zone beside the piece being built, in the piece's own frame (a stair's landing). */
export function clipZone(lx: number, lz: number, hx: number, hz: number, y0 = 0, y1 = 0.3): void { if (CLIP.on && CLIP.cur) CLIP.cur.zones.push({ lx, lz, hx, hz, y0, y1 }); }

/**
 * Fit the tight oriented box of a part's geometry (positions, optional index), from its face normals: the largest-area face direction, the largest
 * face perpendicular to it, and their cross product (exact for a box, a good bound for anything made of boxes). Returns null when the part
 * is already axis-aligned (the plain box is exact) or has no usable faces. Same frame as the positions.
 */
export function fitObb(pos: ArrayLike<number>, index: ArrayLike<number> | null): Obb | null {
  const nt = index ? Math.floor(index.length / 3) : Math.floor(pos.length / 9);
  if (nt < 1) return null;
  const vi = (t: number, k: number) => (index ? index[t * 3 + k] : t * 3 + k) * 3;
  const dirs: Array<{ n: V3; a: number }> = [];
  for (let t = 0; t < nt; t++) {
    const i0 = vi(t, 0), i1 = vi(t, 1), i2 = vi(t, 2);
    const ex = pos[i1] - pos[i0], ey = pos[i1 + 1] - pos[i0 + 1], ez = pos[i1 + 2] - pos[i0 + 2];
    const fx = pos[i2] - pos[i0], fy = pos[i2 + 1] - pos[i0 + 1], fz = pos[i2 + 2] - pos[i0 + 2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    const area = l / 2; nx /= l; ny /= l; nz /= l;
    let d = dirs.find(q => Math.abs(q.n[0] * nx + q.n[1] * ny + q.n[2] * nz) > 0.9995);
    if (!d) dirs.push(d = { n: [nx, ny, nz], a: 0 });
    d.a += area;
  }
  if (!dirs.length) return null;
  dirs.sort((p, q) => q.a - p.a);
  const n1 = dirs[0].n;
  const d2 = dirs.find(q => Math.abs(q.n[0] * n1[0] + q.n[1] * n1[1] + q.n[2] * n1[2]) < 0.02);
  let n2: V3;
  if (d2) { const k = d2.n[0] * n1[0] + d2.n[1] * n1[1] + d2.n[2] * n1[2]; n2 = [d2.n[0] - k * n1[0], d2.n[1] - k * n1[1], d2.n[2] - k * n1[2]]; }
  else { n2 = Math.abs(n1[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const k = n2[0] * n1[0] + n2[1] * n1[1] + n2[2] * n1[2]; n2 = [n2[0] - k * n1[0], n2[1] - k * n1[1], n2[2] - k * n1[2]]; }
  const l2 = Math.hypot(n2[0], n2[1], n2[2]); n2 = [n2[0] / l2, n2[1] / l2, n2[2] / l2];
  const n3: V3 = [n1[1] * n2[2] - n1[2] * n2[1], n1[2] * n2[0] - n1[0] * n2[2], n1[0] * n2[1] - n1[1] * n2[0]];
  const u: [V3, V3, V3] = [n1, n2, n3];
  // only a box-like part (nearly every face square to the three axes) gets a tight box: for a rounded part the fitted box would reach past the real shape
  let total = 0, aligned = 0;
  for (const q of dirs) { total += q.a; if (u.some(a => Math.abs(a[0] * q.n[0] + a[1] * q.n[1] + a[2] * q.n[2]) > 0.998)) aligned += q.a; }
  if (aligned < total * 0.98) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let ax0 = Infinity, ax1 = -Infinity, ay0 = Infinity, ay1 = -Infinity, az0 = Infinity, az1 = -Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    ax0 = Math.min(ax0, x); ax1 = Math.max(ax1, x); ay0 = Math.min(ay0, y); ay1 = Math.max(ay1, y); az0 = Math.min(az0, z); az1 = Math.max(az1, z);
    for (let k = 0; k < 3; k++) { const d = x * u[k][0] + y * u[k][1] + z * u[k][2]; if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }
  }
  const vo = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]), va = (ax1 - ax0) * (ay1 - ay0) * (az1 - az0);
  if (!(vo > 0) || vo > va * 0.97) return null;
  const mid = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2);
  // center in the positions' frame, as an offset from the AABB center
  const cx = mid[0] * u[0][0] + mid[1] * u[1][0] + mid[2] * u[2][0], cy = mid[0] * u[0][1] + mid[1] * u[1][1] + mid[2] * u[2][1], cz = mid[0] * u[0][2] + mid[1] * u[1][2] + mid[2] * u[2][2];
  return { c: [cx - (ax0 + ax1) / 2, cy - (ay0 + ay1) / 2, cz - (az0 + az1) / 2], u, h: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2] };
}

/** How much of its tight box a part fills (closed-mesh volume over the oriented or axis-aligned box volume): about 1 for a box, low for a slab with a hole or a merged set of parts. */
export function boxFill(pos: ArrayLike<number>, index: ArrayLike<number> | null, obb: Obb | null): number {
  const nt = index ? Math.floor(index.length / 3) : Math.floor(pos.length / 9);
  let vol = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  // (measured from the box's middle: for an open mesh, a half dome, the sum depends on the origin, and far from it the dome passed for a full box)
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
  for (let t = 0; t < nt; t++) {
    const a = (index ? index[t * 3] : t * 3) * 3, b = (index ? index[t * 3 + 1] : t * 3 + 1) * 3, c = (index ? index[t * 3 + 2] : t * 3 + 2) * 3;
    const ax = pos[a] - mx, ay = pos[a + 1] - my, az = pos[a + 2] - mz, bx = pos[b] - mx, by = pos[b + 1] - my, bz = pos[b + 2] - mz, cx = pos[c] - mx, cy = pos[c + 1] - my, cz = pos[c + 2] - mz;
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  const box = obb ? 8 * obb.h[0] * obb.h[1] * obb.h[2] : (x1 - x0) * (y1 - y0) * (z1 - z0);
  return box > 0 ? Math.abs(vol) / box : 0;
}

/** An oriented box in 3D: the solid's own `obb`, or for a plain solid its yawed box. Center absolute. */
function fullObb(a: Solid, inflate = 0): { c: V3; u: [V3, V3, V3]; h: V3 } {
  const mid = (a.y0 + a.y1) / 2;
  if (a.obb) return { c: [a.cx + a.obb.c[0], mid + a.obb.c[1], a.cz + a.obb.c[2]], u: a.obb.u, h: [a.obb.h[0] + inflate, a.obb.h[1] + inflate, a.obb.h[2] + inflate] };
  const c = Math.cos(a.rot), s = Math.sin(a.rot);
  return { c: [a.cx, mid, a.cz], u: [[c, 0, -s], [0, 1, 0], [s, 0, c]], h: [a.hx + inflate, (a.y1 - a.y0) / 2 + inflate, a.hz + inflate] };
}

/** Penetration depth of two oriented 3D boxes (SAT over the 15 axes), 0 when apart. */
export function obbDepth(A: ReturnType<typeof fullObb>, B: ReturnType<typeof fullObb>): number {
  const d: V3 = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  const axes: V3[] = [...A.u, ...B.u];
  for (const p of A.u) for (const q of B.u) {
    const x: V3 = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const l = Math.hypot(x[0], x[1], x[2]);
    if (l > 1e-3) axes.push([x[0] / l, x[1] / l, x[2] / l]);
  }
  let best = Infinity;
  for (const ax of axes) {
    let ra = 0, rb = 0;
    for (let k = 0; k < 3; k++) { ra += A.h[k] * Math.abs(A.u[k][0] * ax[0] + A.u[k][1] * ax[1] + A.u[k][2] * ax[2]); rb += B.h[k] * Math.abs(B.u[k][0] * ax[0] + B.u[k][1] * ax[1] + B.u[k][2] * ax[2]); }
    // (interval overlap, like planDepth and heightOverlap: a box standing wholly inside another's span counts by its own length)
    const o = Math.min(ra + rb - Math.abs(d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]), 2 * ra, 2 * rb);
    if (o <= 0) return 0;
    if (o < best) best = o;
  }
  return best === Infinity ? 0 : best;
}

/** What `fitRound` reads of a geometry (structural: this file has no THREE). */
export interface RoundSource { type?: string; parameters?: { tubularSegments?: number; radialSegments?: number; radius?: number; tube?: number } }
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 | null => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null; };

/**
 * A round part as cylinders, or null when it is not one: a bent tube or a ring as one cylinder a segment, and any solid of revolution (a drum, a pot, a ball, a cone, a leaning post) as a
 * stack of them. `hollow` is set for a shell with no ends or a thick-walled vessel (things may stand inside it). Same frame as the positions, centers absolute.
 */
export function fitRound(pos: ArrayLike<number>, index: ArrayLike<number> | null, src: RoundSource = {}): { cyl: Cyl[]; hollow: boolean } | null {
  const P = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n = Math.floor(pos.length / 3), q = src.parameters;
  const chain = (cs: V3[], r: number): Cyl[] => {
    const out: Cyl[] = [];
    for (let i = 0; i + 1 < cs.length; i++) { const d: V3 = [cs[i + 1][0] - cs[i][0], cs[i + 1][1] - cs[i][1], cs[i + 1][2] - cs[i][2]], u = unit(d); if (u) out.push({ c: [cs[i][0] + d[0] / 2, cs[i][1] + d[1] / 2, cs[i][2] + d[2] / 2], u, h: Math.hypot(...d) / 2, r }); }
    return out;
  };
  const tubes = q?.tubularSegments ?? 0, sides = q?.radialSegments ?? 0;
  if ((src.type === 'TubeGeometry' || src.type === 'TorusGeometry') && tubes && sides && n === (tubes + 1) * (sides + 1)) {
    const at = (i: number, j: number) => (src.type === 'TubeGeometry' ? i * (sides + 1) + j : j * (tubes + 1) + i), cs: V3[] = [];
    let r = 0;
    for (let i = 0; i <= tubes; i++) { const c: V3 = [0, 0, 0]; for (let j = 0; j < sides; j++) { const v = P(at(i, j)); for (let k = 0; k < 3; k++) c[k] += v[k] / sides; } cs.push(c); const v = P(at(i, 0)); r = Math.max(r, Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2])); }
    return { cyl: chain(cs, r * (1 + Math.cos(Math.PI / sides)) / 2), hollow: false };
  }
  if (n < 6 || n > 4000) return null;
  // the distinct corners, their middle and the likely axes: the frame's own, the largest faces' normals (an end cap), and the line square to two of them (the side of an open tube)
  const seen = new Set<string>(), pts: V3[] = [], mid: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) { const v = P(i), k = v.map(x => Math.round(x * 1e5)).join(); if (!seen.has(k)) { seen.add(k); pts.push(v); } }
  if (pts.length < 6) return null;
  for (const v of pts) for (let k = 0; k < 3; k++) mid[k] += v[k] / pts.length;
  const dirs: V3[] = [], nt = index ? Math.floor(index.length / 3) : Math.floor(n / 3);
  let vol = 0;
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map(k => { const v = P(index ? index[t * 3 + k] : t * 3 + k); return [v[0] - mid[0], v[1] - mid[1], v[2] - mid[2]] as V3; });
    vol += dot(a, cross(b, c)) / 6;
    if (dirs.length < 24) { const u = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])); if (u && !dirs.some(d => Math.abs(dot(d, u)) > 0.9995)) dirs.push(u); }
  }
  const axes: V3[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], ...dirs], side = dirs.length > 1 ? unit(cross(dirs[0], dirs[1])) : null;
  if (side) axes.push(side);
  // an open mesh (an edge with one face only) is a shell: a bowl, a bent sheet, a half dome
  const edges = new Map<string, number>(), key = (v: V3): string => v.map(x => Math.round(x * 1e5)).join();
  for (let t = 0; t < nt; t++) { const ks = [0, 1, 2].map(k => key(P(index ? index[t * 3 + k] : t * 3 + k))); if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) continue; for (let k = 0; k < 3; k++) { const e = [ks[k], ks[(k + 1) % 3]].sort().join('|'); edges.set(e, (edges.get(e) ?? 0) + 1); } }
  const open = [...edges.values()].some(c => c === 1);
  let best: Cyl[] | null = null, bestVol = Infinity;
  for (const u of axes) {
    const levels = new Map<number, Array<{ v: V3; r: number }>>();
    for (const p of pts) { const v: V3 = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], d = dot(v, u), k = Math.round(d * 5e3), o: V3 = [v[0] - d * u[0], v[1] - d * u[1], v[2] - d * u[2]]; let l = levels.get(k); if (!l) levels.set(k, l = []); l.push({ v: o, r: Math.hypot(...o) }); }
    if (levels.size < 2 || levels.size > 60) continue;
    const rs: Array<{ d: number; r: number }> = []; let round = true, big = 0;
    for (const l of levels.values()) for (const e of l) big = Math.max(big, e.r);
    for (const [k, l] of [...levels].sort((a, b) => a[0] - b[0])) {
      const R = Math.max(...l.map(e => e.r));
      if (R < big * 0.02 || R < 1e-4) { rs.push({ d: k / 5e3, r: 0 }); continue; }
      const rim = l.filter(e => e.r > R * 0.97), c = [0, 1, 2].map(j => rim.reduce((a, e) => a + e.v[j], 0) / rim.length);
      if (rim.length < 5 || Math.hypot(...c) > R * 0.06) { round = false; break; }
      rs.push({ d: k / 5e3, r: R * (1 + Math.cos(Math.PI / rim.length)) / 2 });
    }
    if (!round) continue;
    const out: Cyl[] = []; let v = 0;
    for (let i = 0; i + 1 < rs.length; i++) {
      // (a taper is cut in steps: a cone is four drums)
      const a = rs[i], b = rs[i + 1], n = Math.abs(a.r - b.r) > 0.3 * Math.max(a.r, b.r) ? 4 : 1, h = (b.d - a.d) / 2 / n;
      v += Math.PI * (a.r * a.r + a.r * b.r + b.r * b.r) / 3 * (b.d - a.d);
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, r = a.r + (b.r - a.r) * t, d = a.d + (b.d - a.d) * t; if (r > 1e-4) out.push({ c: [mid[0] + u[0] * d, mid[1] + u[1] * d, mid[2] + u[2] * d], u, h, r }); }
    }
    if (out.length && v < bestVol) { best = out; bestVol = v; }
  }
  // (more solid than its cylinders: not turned about that axis after all)
  return best && (open || Math.abs(vol) < bestVol * 1.15) ? { cyl: best, hollow: open || Math.abs(vol) < bestVol * 0.8 } : null;
}

/** Cylinders with their centers as offsets from the solid's own center (the `Solid.round` form). */
export const roundOf = (cyl: readonly Cyl[], s: Pick<Solid, 'cx' | 'cz' | 'y0' | 'y1'>): Cyl[] => cyl.map(y => ({ ...y, c: [y.c[0] - s.cx, y.c[1] - (s.y0 + s.y1) / 2, y.c[2] - s.cz] }));

type Shape = { c: V3; axes: V3[]; ext: (a: V3) => number; near: (p: V3) => V3 };
const boxShape = (o: { c: V3; u: [V3, V3, V3]; h: V3 }): Shape => ({ c: o.c, axes: o.u, ext: a => o.h[0] * Math.abs(dot(o.u[0], a)) + o.h[1] * Math.abs(dot(o.u[1], a)) + o.h[2] * Math.abs(dot(o.u[2], a)),
  near: p => { const d: V3 = [p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]], out: V3 = [...o.c]; for (let k = 0; k < 3; k++) { const t = Math.max(-o.h[k], Math.min(o.h[k], dot(d, o.u[k]))); for (let j = 0; j < 3; j++) out[j] += t * o.u[k][j]; } return out; } });
/** (`near` gives the closest point of the axis: the direction from there is the one that can part a round side from a corner) */
const cylShape = (y: Cyl): Shape => ({ c: y.c, axes: [y.u], ext: a => { const d = Math.min(1, Math.abs(dot(y.u, a))); return y.h * d + y.r * Math.sqrt(1 - d * d); },
  near: p => { const t = Math.max(-y.h, Math.min(y.h, dot([p[0] - y.c[0], p[1] - y.c[1], p[2] - y.c[2]], y.u))); return [y.c[0] + t * y.u[0], y.c[1] + t * y.u[1], y.c[2] + t * y.u[2]]; } });
function shapeDepth(A: Shape, B: Shape): number {
  const d: V3 = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]], axes: V3[] = [...A.axes, ...B.axes];
  for (const p of A.axes) for (const q of B.axes) { const x = cross(p, q); if (Math.hypot(...x) > 1e-3) axes.push(unit(x)!); }
  let p = A.near(B.c), q = B.near(p);
  for (let k = 0; k < 4; k++) { p = A.near(q); q = B.near(p); }
  const w = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]); if (w) axes.push(w);
  for (const S of [A, B]) if (S.axes.length === 1) { const u = S.axes[0], t = dot(d, u), r = unit([d[0] - t * u[0], d[1] - t * u[1], d[2] - t * u[2]]); if (r) axes.push(r); }
  let best = Infinity;
  for (const ax of axes) { const ra = A.ext(ax), rb = B.ext(ax), o = Math.min(ra + rb - Math.abs(dot(d, ax)), 2 * ra, 2 * rb); if (o <= 0) return 0; if (o < best) best = o; }
  return best === Infinity ? 0 : best;
}
const shapesOf = (a: Solid): Shape[] => {
  if (a.fit) { const r = a.fit(); a.fit = undefined; if (r) a.round = r; else if (a.gap) a.round = []; }
  return a.round ? a.round.map(y => cylShape({ ...y, c: [a.cx + y.c[0], (a.y0 + a.y1) / 2 + y.c[1], a.cz + y.c[2]] })) : [boxShape(fullObb(a))];
};
/** How far two solids stand in each other by their exact shapes (round parts as cylinders). */
export function exactPenetration(a: Solid, b: Solid): number {
  if (heightOverlap(a, b) <= 0) return 0;
  let worst = 0; const B = shapesOf(b);
  for (const p of shapesOf(a)) for (const q of B) worst = Math.max(worst, shapeDepth(p, q));
  return worst;
}

const corners = (a: Solid): Array<[number, number]> => {
  const c = Math.cos(a.rot), s = Math.sin(a.rot), ux = [c, -s], uz = [s, c];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [a.cx + ux[0] * a.hx * i + uz[0] * a.hz * j, a.cz + ux[1] * a.hx * i + uz[1] * a.hz * j]);
};

const obbCorners = (a: Solid): Array<[number, number]> => {
  const o = fullObb(a), out: Array<[number, number]> = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) out.push([o.c[0] + i * o.h[0] * o.u[0][0] + j * o.h[1] * o.u[1][0] + k * o.h[2] * o.u[2][0], o.c[2] + i * o.h[0] * o.u[0][2] + j * o.h[1] * o.u[1][2] + k * o.h[2] * o.u[2][2]]);
  return out;
};

/** Plan penetration depth of two oriented boxes (SAT: the smallest overlap over the four axes), 0 when they are apart. */
export function planDepth(a: Solid, b: Solid): number {
  const ca = corners(a), cb = corners(b);
  let best = Infinity;
  for (const s of [a, b]) {
    for (const ang of [s.rot, s.rot + Math.PI / 2]) {
      const ax = Math.cos(ang), az = -Math.sin(ang);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, z] of ca) { const d = x * ax + z * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const [x, z] of cb) { const d = x * ax + z * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      if (o < best) best = o;
    }
  }
  return best === Infinity ? 0 : best;
}

export const heightOverlap = (a: Solid, b: Solid): number => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

/** How far two solids stand in each other: the smaller of the plan depth and the height overlap (0 when they only touch or are apart). */
export function penetration(a: Solid, b: Solid, inflate = 0): number {
  if (a.gap || b.gap) return exactPenetration(a, b);
  if (a.obb || b.obb) return obbDepth(fullObb(a, inflate), fullObb(b));
  const h = heightOverlap(a, b);
  if (h <= 0) return 0;
  const d = planDepth(a, b);
  return d <= 0 ? 0 : Math.min(d, h);
}

/** How far a solid stands outside the room's inner faces (its corners beyond left/right/back/front), 0 when inside. */
export function outsideRoom(a: Solid, r: RoomBox): number {
  let worst = 0;
  const pts = a.obb ? obbCorners(a) : corners(a);
  for (const [x, z] of pts) worst = Math.max(worst, r.left - x, x - r.right, r.back - z, z - r.front);
  return worst;
}

/** Clip depth the fitter accepts (a little under the audit's, so a fitted piece always passes it), world units. */
export const FIT_TOL = 0.003;
/** The farthest a piece may be nudged to clear a clip (world units, 1 = 6 m), and the step of the search. */
export const FIT_REACH = 0.14;
/** The gap (u, 1 = 6 m; 0.012 is 7 cm) the fitter first tries to leave between a piece and its neighbors and the room partitions; when no spot gives it, a spot that only clears the tolerance is taken. */
export const FIT_GAP = 0.012;
const FIT_STEP = 0.01;

const exOf = (a: Solid): number => Math.abs(Math.cos(a.rot)) * a.hx + Math.abs(Math.sin(a.rot)) * a.hz;
const ezOf = (a: Solid): number => Math.abs(Math.sin(a.rot)) * a.hx + Math.abs(Math.cos(a.rot)) * a.hz;

/** Does a piece (its part boxes, shifted by dx, dz) stand in the walls, the other pieces, the room's outside or a doorway recorded so far? */
export function clips(parts: readonly Solid[], dx: number, dz: number, solid: boolean, solids: readonly Solid[] = CLIP.solids, rooms: readonly RoomBox[] = CLIP.rooms, ext?: { ex: number[]; ez: number[] }, gap = 0): boolean {
  const moved: Solid = { ...parts[0] };
  const ex = ext?.ex ?? solids.map(exOf), ez = ext?.ez ?? solids.map(ezOf);
  for (const a0 of parts) {
    Object.assign(moved, a0, { cx: a0.cx + dx, cz: a0.cz + dz });
    const ax = exOf(a0), az = ezOf(a0);
    for (let k = 0; k < solids.length; k++) {
      const b = solids[k];
      if ((b.kind === 'clear' && !solid) || b.soft) continue;
      // a visible gap (`gap`) is kept from other pieces and from room partitions; against an outer wall (thicker than 0.03 u) a piece may stand flush
      const g = gap > 0 && (b.kind === 'item' || (b.kind === 'wall' && Math.min(b.hx, b.hz) < 0.015)) ? gap : 0;
      if (Math.abs(b.cx - moved.cx) >= ax + ex[k] + g - FIT_TOL || Math.abs(b.cz - moved.cz) >= az + ez[k] + g - FIT_TOL) continue;
      if (g > 0) { moved.hx = a0.hx + g; moved.hz = a0.hz + g; }
      const d = penetration(moved, b, g);
      if (g > 0) { moved.hx = a0.hx; moved.hz = a0.hz; }
      if (d > FIT_TOL) return true;
    }
    for (const r of rooms) {
      if (!(moved.y0 < r.y1 && moved.y1 > r.y0)) continue;
      const was = a0.cx > r.left && a0.cx < r.right && a0.cz > r.back && a0.cz < r.front;
      const is = moved.cx > r.left && moved.cx < r.right && moved.cz > r.back && moved.cz < r.front;
      if (was && !is) return true;                      // a piece that stood in the room stays in it (never nudged out through a wall)
      if (is && outsideRoom(moved, r) > FIT_TOL) return true;
    }
  }
  return false;
}

/** The smallest nudge (dx, dz) that makes a piece clear, or null when none within reach does. (0, 0) first, then rings outward. */
export function fitNudge(parts: readonly Solid[], solid: boolean): { dx: number; dz: number } | null {
  if (!parts.length) return { dx: 0, dz: 0 };
  // only what is near the piece can matter
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const a of parts) { const r = Math.hypot(a.hx, a.hz); x0 = Math.min(x0, a.cx - r); x1 = Math.max(x1, a.cx + r); z0 = Math.min(z0, a.cz - r); z1 = Math.max(z1, a.cz + r); y0 = Math.min(y0, a.y0); y1 = Math.max(y1, a.y1); }
  const m = FIT_REACH + FIT_TOL;
  const near = CLIP.solids.filter(b => { const r = Math.hypot(b.hx, b.hz); return b.cx + r > x0 - m && b.cx - r < x1 + m && b.cz + r > z0 - m && b.cz - r < z1 + m && b.y1 > y0 && b.y0 < y1; });
  const rooms = CLIP.rooms.filter(r => r.y1 > y0 && r.y0 < y1);
  const ext = { ex: near.map(exOf), ez: near.map(ezOf) };
  // (bunker rooms and sheds record no door clearance, so a piece there is not nudged for a gap: it could be nudged into a doorway)
  for (const gap of CLIP.rooms.length ? [FIT_GAP, 0] : [0]) {
    if (!clips(parts, 0, 0, solid, near, rooms, ext, gap)) return { dx: 0, dz: 0 };
    // (a gap is only worth a small move: a piece is not shifted far from where its layout put it just to stand off a neighbor)
    for (let r = FIT_STEP; r <= (gap > 0 ? 0.03 : FIT_REACH) + 1e-9; r += FIT_STEP) {
      const n = Math.max(8, Math.round(r / FIT_STEP) * 6);
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2, dx = Math.cos(th) * r, dz = Math.sin(th) * r;
        if (!clips(parts, dx, dz, solid, near, rooms, ext, gap)) return { dx, dz };
      }
    }
  }
  return null;
}
