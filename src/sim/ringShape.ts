/**
 * Ring shapes (docs/DECISIONS.md, "Ring shapes"): the compound's wall does
 * not have to be a square. `ringPolygon` makes a closed outline inside the
 * core rectangle: a rounded oval, an octagon, or an irregular one that follows
 * the lay of the land (it pulls in where the ground drops off and bulges out
 * on the level). Everything downstream (the wall plan, the gate, the towers,
 * the patrol deck, the garage, the passage, the yard check) already works on a
 * polyline, so a shape is only a different list of points. Pure (tested).
 *
 * The gate side is always flat: a gatehouse garage needs a straight stretch of
 * wall, so a chord a little longer than the gate is cut where the driveway
 * comes in (`flattenAt`).
 */
import type { Rect } from './land';
import { firstEntry } from './roadGate';
import type { Pt } from './perimeter';

export type RingShape = 'square' | 'rounded' | 'octagon' | 'irregular';

export const RING_SHAPES: ReadonlyArray<{ id: RingShape; name: string; blurb: string }> = [
  { id: 'square', name: 'Square', blurb: 'Four straight walls and four corners: the cheapest to plan and the easiest to watch.' },
  { id: 'rounded', name: 'Round', blurb: 'A rounded oval: no corners to hide behind, towers spread evenly around it. A little less ground inside for the same box.' },
  { id: 'octagon', name: 'Octagon', blurb: 'Eight straight walls: corners cut off, so a tower on each looks along two walls at a gentler angle.' },
  { id: 'irregular', name: 'Follow the land', blurb: 'Pulls in where the ground drops away and runs out along the level, the way a wall hugs an outcrop. Every land is different.' },
];
export const ringShapeName = (s: RingShape): string => RING_SHAPES.find(x => x.id === s)!.name.toLowerCase();

/** A walled area: the closed outlines of its edge (first point not repeated) and a point-in-area test. */
export interface Region {
  loops: Pt[][];
  contains: (x: number, z: number) => boolean;
  /** Set when the area is a union of rectangles (the square ring and the property line): the tower siting has a faster path for those. */
  rects?: Rect[];
}

export function pointInPolygon(pts: readonly Pt[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function regionFromPolygon(poly: readonly Pt[]): Region {
  const pts = poly.map(p => [p[0], p[1]] as Pt);
  return { loops: [pts], contains: (x, z) => pointInPolygon(pts, x, z) };
}

/** Area (world units²), unsigned. */
export function polygonArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

export function polygonLength(pts: readonly Pt[]): number {
  return pts.reduce((a, p, i) => a + Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]), 0);
}

/** Does a polygon cross itself? (O(n²): rings are a few dozen points.) */
export function selfIntersects(pts: readonly Pt[]): boolean {
  const n = pts.length;
  const ccw = (a: Pt, b: Pt, c: Pt) => (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    const a = pts[i], b = pts[(i + 1) % n], c = pts[j], d = pts[(j + 1) % n];
    if (ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0) return true;
  }
  return false;
}

/** Seeded 0–1 sequence (the shape of an irregular ring is the same on every look at the plan). */
function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export interface RingOptions {
  /** Buildings the wall must not run through (their footprints): see `avoidRects`. */
  avoid?: readonly Rect[];
  /** Where the driveway (or the farm gate) meets the ring: the wall is cut flat there. */
  drive?: readonly Pt[];
  roadGate?: Pt;
  /** The gate gap the flat stretch must hold (world units). */
  gateW: number;
  seed: number;
  /** Ground height (world units) at a point: the irregular ring follows it. */
  ground?: (x: number, z: number) => number;
}

/** How steep (rise over run) the ground may get before an irregular ring stops short of it (≈ 22°). */
export const STEEP = 0.4;
/** The fewest and most points a ring has. */
const ROUND_N = 28, IRREG_N = 18;

function base(shape: RingShape, r: Rect, o: RingOptions): Pt[] {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, a = (r.x1 - r.x0) / 2, b = (r.z1 - r.z0) / 2;
  if (shape === 'square') return [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
  if (shape === 'octagon') {
    const cut = 0.2929 * Math.min(2 * a, 2 * b);
    return [[r.x0 + cut, r.z0], [r.x1 - cut, r.z0], [r.x1, r.z0 + cut], [r.x1, r.z1 - cut], [r.x1 - cut, r.z1], [r.x0 + cut, r.z1], [r.x0, r.z1 - cut], [r.x0, r.z0 + cut]];
  }
  if (shape === 'rounded') {
    // a squircle (exponent 2.4): rounder than a rectangle with cut corners, fuller than an ellipse
    const e = 2 / 2.4;
    return Array.from({ length: ROUND_N }, (_, i) => {
      const t = (i / ROUND_N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      return [cx + a * Math.sign(c) * Math.abs(c) ** e, cz + b * Math.sign(s) * Math.abs(s) ** e] as Pt;
    });
  }
  // irregular: rays from the middle, each as far out as the ground stays walkable, with seeded give and take
  const rnd = rng(o.seed * 2654435761);
  const raw = Array.from({ length: IRREG_N }, (_, i) => {
    const t = (i / IRREG_N) * Math.PI * 2 + (rnd() - 0.5) * 0.12, c = Math.cos(t), s = Math.sin(t);
    // the longest reach inside the rectangle along this ray
    const R = Math.min(c !== 0 ? a / Math.abs(c) : Infinity, s !== 0 ? b / Math.abs(s) : Infinity);
    let reach = R * (0.74 + 0.26 * rnd());
    if (o.ground) {
      // walk out; stop where the ground turns steep (a cliff, an outcrop's flank), with a little margin
      let prev = o.ground(cx, cz);
      const step = 0.5;
      for (let d = step; d <= reach; d += step) {
        const h = o.ground(cx + c * d, cz + s * d);
        if (Math.abs(h - prev) / step > STEEP) { reach = Math.max(R * 0.55, d - 0.8); break; }
        prev = h;
      }
    }
    return { t, c, s, reach, R };
  });
  // one pass of smoothing so a single short ray does not make a spike
  const sm = raw.map((q, i) => Math.max(q.R * 0.5, Math.min(q.reach, 0.25 * raw[(i + IRREG_N - 1) % IRREG_N].reach + 0.5 * q.reach + 0.25 * raw[(i + 1) % IRREG_N].reach)));
  return raw.map((q, i) => [cx + q.c * Math.min(sm[i], q.R), cz + q.s * Math.min(sm[i], q.R)] as Pt);
}

/** Cut a flat chord into a closed outline where `p` lies on it: the vertices within `w / 2 + margin` (along the outline) go, two points on the edge replace them. */
export function flattenAt(poly: readonly Pt[], p: Pt, w: number, margin = 0.4): Pt[] {
  const n = poly.length;
  const cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + Math.hypot(poly[(i + 1) % n][0] - poly[i][0], poly[(i + 1) % n][1] - poly[i][1]));
  const L = cum[n];
  // arc position of p
  let best = { d: Infinity, s: 0 };
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    const d = Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
    if (d < best.d) best = { d, s: cum[i] + t * Math.sqrt(l2) };
  }
  const half = w / 2 + margin;
  const at = (s: number): Pt => {
    s = ((s % L) + L) % L;
    let i = 0;
    while (i < n - 1 && cum[i + 1] <= s) i++;
    const a = poly[i], b = poly[(i + 1) % n], l = cum[i + 1] - cum[i], t = l > 0 ? (s - cum[i]) / l : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  if (L < 4 * half) return poly.map(q => [q[0], q[1]] as Pt);
  const lo = best.s - half, hi = best.s + half;
  const arcDist = (s: number) => { const d = Math.abs(((s - best.s + L / 2) % L + L) % L - L / 2); return d; };
  // walk the outline from `hi` round to `lo`, keeping the vertices outside the cut
  const keep: Pt[] = [];
  const startIdx = (() => { let i = 0; const h = ((hi % L) + L) % L; while (i < n && cum[i] <= h) i++; return i % n; })();
  for (let k = 0; k < n; k++) {
    const i = (startIdx + k) % n;
    if (arcDist(cum[i]) > half + 1e-9) keep.push([poly[i][0], poly[i][1]]);
  }
  return keep.length >= 1 ? [at(hi), ...keep, at(lo)] : poly.map(q => [q[0], q[1]] as Pt);
}

/** Where the ring is crossed by the driveway (else the point nearest the farm gate, else the east side): the gate goes here. */
export function gatePoint(poly: readonly Pt[], o: Pick<RingOptions, 'drive' | 'roadGate'>): Pt {
  if (o.drive && o.drive.length > 1) {
    const e = firstEntry([poly], o.drive);
    if (e) return [e.c.x, e.c.z];
  }
  const target = o.roadGate ?? [Math.max(...poly.map(p => p[0])) + 100, poly.reduce((a, p) => a + p[1], 0) / poly.length];
  let best: Pt = poly[0], bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dz) / l2)) : 0;
    const q: Pt = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(target[0] - q[0], target[1] - q[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/**
 * The outline of a ring of this shape inside `rect`, flat where the gate goes.
 * `square` is the rectangle itself (the plan keeps its fast rectangle path).
 */
export function ringPolygon(shape: RingShape, rect: Rect, o: RingOptions): Pt[] {
  let poly = base(shape, rect, o);
  if (o.avoid?.length) poly = avoidRects(poly, o.avoid);
  if (shape === 'square') return poly;
  const gp = gatePoint(poly, o);
  return flattenAt(poly, gp, o.gateW);
}

/** Fraction of the rectangle's ground the ring encloses (a rounder ring holds less for the same box). */
export function fillOf(poly: readonly Pt[], rect: Rect): number {
  return polygonArea(poly) / Math.max(1e-9, (rect.x1 - rect.x0) * (rect.z1 - rect.z0));
}

/**
 * The corners of the outline where a tower can stand: every vertex that turns
 * by at least `minTurn` radians, with the inward bisector there (pointing
 * into the region). Pure helper for the tower siting.
 */
export function cornersOf(poly: readonly Pt[], region: Pick<Region, 'contains'>, minTurn = 0.25): Array<{ at: Pt; inward: Pt; turn: number }> {
  const n = poly.length, out: Array<{ at: Pt; inward: Pt; turn: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], pa = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const u1: Pt = [pa[0] - a[0], pa[1] - a[1]], u2: Pt = [b[0] - a[0], b[1] - a[1]];
    const l1 = Math.hypot(u1[0], u1[1]) || 1, l2 = Math.hypot(u2[0], u2[1]) || 1;
    u1[0] /= l1; u1[1] /= l1; u2[0] /= l2; u2[1] /= l2;
    const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (turn < minTurn) continue;
    let bx = u1[0] + u2[0], bz = u1[1] + u2[1];
    const bl = Math.hypot(bx, bz);
    if (bl < 1e-6) continue;
    bx /= bl; bz /= bl;
    if (!region.contains(a[0] + bx * 0.1, a[1] + bz * 0.1)) { bx = -bx; bz = -bz; }
    out.push({ at: [a[0], a[1]], inward: [bx, bz], turn });
  }
  return out;
}

// ── a wall that goes around what is already built ──

type Box = { x0: number; z0: number; x1: number; z1: number };
const signedArea = (p: readonly Pt[]): number => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const strictlyIn = (b: Box, x: number, z: number): boolean => x > b.x0 + 1e-6 && x < b.x1 - 1e-6 && z > b.z0 + 1e-6 && z < b.z1 - 1e-6;

/** Where the segment a-b crosses the box's boundary, as parameters along it (0 to 1), sorted (up to two). */
function crossings(a: Pt, b: Pt, r: Box): number[] {
  const out: number[] = [];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const tryT = (t: number) => { if (t > 1e-9 && t < 1 - 1e-9) { const x = a[0] + dx * t, z = a[1] + dz * t; if (x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6) out.push(t); } };
  if (Math.abs(dx) > 1e-12) { tryT((r.x0 - a[0]) / dx); tryT((r.x1 - a[0]) / dx); }
  if (Math.abs(dz) > 1e-12) { tryT((r.z0 - a[1]) / dz); tryT((r.z1 - a[1]) / dz); }
  return out.sort((p, q) => p - q);
}

/** Position of a boundary point along the box's perimeter, counter-clockwise (math orientation, z up) from its (x0, z0) corner, in 0 .. 4 (one unit a side). */
function perimT(b: Box, p: Pt): number {
  const w = b.x1 - b.x0, h = b.z1 - b.z0, eps = 1e-6 * Math.max(w, h, 1);
  if (Math.abs(p[1] - b.z0) < eps) return (p[0] - b.x0) / w;                // bottom, left to right
  if (Math.abs(p[0] - b.x1) < eps) return 1 + (p[1] - b.z0) / h;            // right, up
  if (Math.abs(p[1] - b.z1) < eps) return 2 + (b.x1 - p[0]) / w;            // top, right to left
  return 3 + (b.z1 - p[1]) / h;                                             // left, down
}

/** The corners passed walking the box's boundary from perimeter position `from` to `to`, counter-clockwise (ccw) or clockwise. */
function boxRoute(b: Box, from0: number, to0: number, ccw: boolean): Pt[] {
  // (a crossing a hair off the boundary reads a perimeter position far outside 0..4, which once walked tens of thousands of corners and then grew the outline without end: the walk is at most one lap)
  const lap = (t: number): number => (Number.isFinite(t) ? (t >= 0 && t <= 4 ? t : ((t % 4) + 4) % 4) : 0);
  const from = lap(from0), to = lap(to0);
  const corners: Pt[] = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]];   // at positions 0, 1, 2, 3
  const out: Pt[] = [];
  if (ccw) { const t = from; const end = to > from ? to : to + 4; for (let k = Math.floor(t) + 1; k < end; k++) out.push(corners[k % 4]); }
  else { const start = from, end = to < from ? to : to - 4; for (let k = Math.ceil(start) - 1; k > end; k--) out.push(corners[((k % 4) + 4) % 4]); }
  return out;
}

/**
 * Boxes that overlap or touch become the one box round them all, repeated until none do (raids119: the router's walk round a box lands inside the next
 * one in a dense hamlet, so every pass wound the outline round them again and the planner gave the ring up; round the union's bounding box it is one clean lap).
 * The box is a little more than the buildings, never less, so a ring round it still clears every one of them.
 */
export function mergeOverlapping(boxes: readonly Box[]): Box[] {
  const out = boxes.map(b => ({ ...b }));
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < out.length && !again; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1) {
        out[i] = { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) };
        out.splice(j, 1); again = true; break;
      }
    }
  }
  return out;
}

/** Does the outline (closed, or an open run with `closed` false) run through (or lie inside) any of these boxes, grown by `pad`? */
export function outlineCuts(poly: readonly Pt[], boxes: readonly Box[], pad = 0.05, closed = true): boolean {
  for (const b0 of boxes) {
    const b = { x0: b0.x0 - pad, z0: b0.z0 - pad, x1: b0.x1 + pad, z1: b0.z1 + pad };
    for (let i = 0; i < (closed ? poly.length : poly.length - 1); i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      if (crossings(a, c, b).length > 0 || strictlyIn(b, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) return true;
    }
  }
  return false;
}

/**
 * A closed outline made to go around the boxes (building footprints, grown by `pad`) it would otherwise run through. Where the outline crosses a box,
 * the stretch inside it is replaced by a walk around the box's edge: a box whose middle is inside the outline is enclosed (the wall bulges out round
 * it), one whose middle is outside is left out (the wall bends in around it). Rings and the ring wall use it so a wall never cuts a house in two.
 * Returns the outline unchanged when it clears every box, or when the result would cross itself. Pure (tested).
 */
export function avoidRects(poly: readonly Pt[], boxes: readonly Box[], pad = 0.5): Pt[] {
  let cur: Pt[] = poly.map(p => [p[0], p[1]] as Pt);
  if (cur.length < 3) return cur;
  const ccwPoly = signedArea(cur) > 0;
  const grown = mergeOverlapping(boxes.map(b => ({ x0: b.x0 - pad, z0: b.z0 - pad, x1: b.x1 + pad, z1: b.z1 + pad })));
  // (a dense hamlet with boxes that overlap each other can make every pass wind the outline around them again: it grew past 20,000 points and the planner never came back. Past a generous size the outline is given up as it came: `outlineCuts` then tells the caller it still runs through a building.)
  const cap = 60 + 12 * boxes.length;
  for (let pass = 0; pass < 6; pass++) {
    if (cur.length > cap) return poly.map(p => [p[0], p[1]] as Pt);
    let changed = false;
    for (const b of grown) {
      if (cur.length > cap) break;
      const enclose = pointInPolygon(cur, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      // 1. every point where the outline crosses the box's boundary becomes a vertex
      const withX: Pt[] = [];
      for (let i = 0; i < cur.length; i++) {
        const a = cur[i], c = cur[(i + 1) % cur.length];
        withX.push(a);
        for (const t of crossings(a, c, b)) withX.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
      }
      const n = withX.length;
      const edgeIn = (i: number) => { const a = withX[i], c = withX[(i + 1) % n]; return strictlyIn(b, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2); };
      if (!withX.some((_, i) => edgeIn(i))) continue;
      // 2. start at a vertex whose outgoing edge is outside the box, so no stretch inside wraps past the start
      let s0 = 0; while (s0 < n && edgeIn(s0)) s0++;
      if (s0 >= n) continue;   // the whole outline lies inside the box: nothing sensible to do
      const out: Pt[] = [];
      let i = 0;
      while (i < n) {
        const k = (s0 + i) % n;
        if (!edgeIn(k)) { out.push(withX[k]); i++; continue; }
        // a run of edges inside the box: from vertex k (on the boundary) to vertex j (on the boundary)
        let m = i; while (m < n && edgeIn((s0 + m) % n)) m++;
        const from = withX[k], to = withX[(s0 + m) % n];
        out.push(from);
        // enclose: keep the box on the outline's inside (walk around it with the box on the left for a counter-clockwise outline)
        const walkCcw = enclose === ccwPoly;
        for (const c of boxRoute(b, perimT(b, from), perimT(b, to), walkCcw)) out.push(c);
        i = m;
      }
      // drop repeated points
      const spaced = out.filter((p, q) => Math.hypot(p[0] - out[(q + out.length - 1) % out.length][0], p[1] - out[(q + out.length - 1) % out.length][1]) > 1e-6);
      // (and the vertices a crossing left in the middle of a straight stretch: each pass cut every edge at every box it met, so a dense hamlet grew the outline to tens of thousands of points and the planner never came back)
      const dedup = spaced.filter((p, q) => { const a = spaced[(q + spaced.length - 1) % spaced.length], c = spaced[(q + 1) % spaced.length]; return Math.abs((p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0])) > 1e-9 || (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1]) < 0; });
      if (dedup.length >= 3 && !selfIntersects(dedup)) { cur = dedup; changed = true; }
    }
    if (!changed) break;
  }
  return cur;
}
