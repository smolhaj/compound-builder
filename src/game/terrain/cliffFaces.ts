/**
 * cliffFaces — where a lot's ground is a rock face (docs/terrain/cliff_walls.md). The height field is drawn on a mesh with cells of 0.35 to 0.8 u, so a face
 * that falls 3 u in 1.5 u is smeared into a steep ramp. This finds the FOOT line of every steep band (marching squares on "slope over a threshold", keeping
 * only the edges where the steep ground is uphill) and, for each vertex of it, the top of the face; CliffWalls.ts lays a rock wall strip along the line.
 * Pure (no THREE) and deterministic: the same field gives the same faces.
 */

export type HeightFn = (x: number, z: number) => number;

export interface CliffRect { x0: number; z0: number; x1: number; z1: number }

/** One piece of a face line: the foot edge (a to b), the top point above each end, and the heights. */
export interface CliffSeg {
  ax: number; az: number; bx: number; bz: number;
  /** Ground y at each end of the foot. */
  ya: number; yb: number;
  /** Top of the face above each end: where the steep ground ends, and its ground y. */
  tax: number; taz: number; tbx: number; tbz: number;
  yta: number; ytb: number;
  /** Unit normal facing out of the rock (downhill), of the segment and at each end (shared with the neighbor, so the wall's roughness has no cracks). */
  nx: number; nz: number;
  nax: number; naz: number; nbx: number; nbz: number;
}

export interface CliffOpts {
  /** Grid step (u). */
  step?: number;
  /** Rise over run that counts as a face. */
  slope?: number;
  /** Least fall (u; 0.9 is 18 ft) of a face worth a wall. */
  minFall?: number;
  /** Longest climb to the top of a face (u). */
  maxClimb?: number;
  /** Widest ramp (horizontal run from the foot to the top, u) that still gets a wall: a broad slope (the canyon mouth's) looks better as the shaded ground it is than as a slab. */
  maxRun?: number;
}

export const CLIFF_DEFAULTS = { step: 0.4, slope: 1.1, minFall: 0.9, maxClimb: 14, maxRun: 2.8 } as const;

const grad = (h: HeightFn, x: number, z: number, e = 0.2): [number, number] => [(h(x + e, z) - h(x - e, z)) / (2 * e), (h(x, z + e) - h(x, z - e)) / (2 * e)];
const steep = (h: HeightFn, x: number, z: number): number => { const g = grad(h, x, z); return Math.hypot(g[0], g[1]); };

/** Foot lines of every rock face in `rect`. `slopeH` shapes the mask (cheap, analytic); `ground` gives the drawn heights; `rock` (the lot's own 0-1 bare-rock field) keeps a steep grassy bank from becoming a wall. */
export function cliffFaces(slopeH: HeightFn, ground: HeightFn, rect: CliffRect, opts: CliffOpts = {}, rock?: HeightFn): CliffSeg[] {
  const o = { ...CLIFF_DEFAULTS, ...opts }, s = o.step;
  const nx = Math.ceil((rect.x1 - rect.x0) / s), nz = Math.ceil((rect.z1 - rect.z0) / s);
  const v: number[] = new Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) v[j * (nx + 1) + i] = steep(slopeH, rect.x0 + i * s, rect.z0 + j * s) - o.slope;
  const at = (i: number, j: number) => v[j * (nx + 1) + i];
  const segs: Array<[number, number, number, number]> = [];
  const lerpPt = (i0: number, j0: number, i1: number, j1: number): [number, number] => {
    const a = at(i0, j0), b = at(i1, j1), t = a === b ? 0.5 : a / (a - b);
    return [rect.x0 + (i0 + (i1 - i0) * t) * s, rect.z0 + (j0 + (j1 - j0) * t) * s];
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    // corners: 0 (i, j), 1 (i+1, j), 2 (i+1, j+1), 3 (i, j+1); a bit set where the ground is steep
    const c = [at(i, j) > 0, at(i + 1, j) > 0, at(i + 1, j + 1) > 0, at(i, j + 1) > 0];
    const code = (c[0] ? 1 : 0) | (c[1] ? 2 : 0) | (c[2] ? 4 : 0) | (c[3] ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const e = [lerpPt(i, j, i + 1, j), lerpPt(i + 1, j, i + 1, j + 1), lerpPt(i, j + 1, i + 1, j + 1), lerpPt(i, j, i, j + 1)];   // top, right, bottom, left
    const add = (p: number, q: number) => segs.push([e[p][0], e[p][1], e[q][0], e[q][1]]);
    switch (code) {
      case 1: case 14: add(3, 0); break;
      case 2: case 13: add(0, 1); break;
      case 3: case 12: add(3, 1); break;
      case 4: case 11: add(1, 2); break;
      case 5: add(3, 0); add(1, 2); break;
      case 6: case 9: add(0, 2); break;
      case 7: case 8: add(3, 2); break;
      case 10: add(0, 1); add(3, 2); break;
    }
  }
  const out: CliffSeg[] = [];
  // the top of the face above a foot vertex: climb the gradient until the ground stops being steep
  const topOf = (x: number, z: number): { x: number; z: number; y: number } => {
    let px = x, pz = z, was = false;
    for (let d = 0; d < o.maxClimb; d += 0.15) {
      const [gx, gz] = grad(slopeH, px, pz), m = Math.hypot(gx, gz);
      if (m < 1e-6) break;
      const sl = steep(slopeH, px, pz);
      if (sl > o.slope * 0.8) was = true; else if (was) break;
      px += gx / m * 0.15; pz += gz / m * 0.15;
    }
    return { x: px, z: pz, y: ground(px, pz) };
  };
  for (const [ax, az, bx, bz] of segs) {
    if (Math.hypot(bx - ax, bz - az) < 1e-4) continue;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, [gx, gz] = grad(slopeH, mx, mz), gm = Math.hypot(gx, gz);
    if (gm < 1e-6) continue;
    const ux = gx / gm, uz = gz / gm;
    // the steep ground must lie uphill of this edge (a foot), not downhill of it (the brink above a face)
    if (steep(slopeH, mx + ux * 0.7, mz + uz * 0.7) < o.slope * 1.1 || steep(slopeH, mx - ux * 0.7, mz - uz * 0.7) > o.slope) continue;
    if (rock && Math.max(rock(mx, mz), rock(mx + ux * 0.6, mz + uz * 0.6)) < 0.45) continue;
    const ya = ground(ax, az), yb = ground(bx, bz), ta = topOf(ax, az), tb = topOf(bx, bz);
    if ((ta.y - ya + tb.y - yb) / 2 < o.minFall) continue;
    if (Math.max(Math.hypot(ta.x - ax, ta.z - az), Math.hypot(tb.x - bx, tb.z - bz)) > o.maxRun) continue;
    const vn = (x: number, z: number): [number, number] => { const [qx, qz] = grad(slopeH, x, z), m = Math.hypot(qx, qz) || 1; return [-qx / m, -qz / m]; };
    const na = vn(ax, az), nb = vn(bx, bz);
    out.push({ ax, az, bx, bz, ya, yb, tax: ta.x, taz: ta.z, tbx: tb.x, tbz: tb.z, yta: ta.y, ytb: tb.y, nx: -ux, nz: -uz, nax: na[0], naz: na[1], nbx: nb[0], nbz: nb[1] });
  }
  return out;
}

/** Total foot length of a set of faces (u). */
export const cliffLength = (f: readonly CliffSeg[]): number => f.reduce((a, s) => a + Math.hypot(s.bx - s.ax, s.bz - s.az), 0);

/** Least length of a face (u; 6 is 120 ft) that gets a wall, and how far apart two pieces of its foot line may be and still be one face. */
export const MIN_FACE = 6, FACE_GAP = 1.5;
/**
 * The segments that belong to a face at least `min` long. A short line on its own never stands up between its two tapered ends and shows as a loose shard on
 * a grassy bank; the pieces of a long face that comes and goes stay.
 */
export function standingFaces(segs: readonly CliffSeg[], min = MIN_FACE, gap = FACE_GAP): CliffSeg[] {
  const n = segs.length, up = segs.map((_, i) => i);
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const mx = segs.map(s => (s.ax + s.bx) / 2), mz = segs.map(s => (s.az + s.bz) / 2);
  const cells = new Map<string, number[]>(), key = (i: number, dx = 0, dz = 0) => `${Math.floor(mx[i] / gap) + dx},${Math.floor(mz[i] / gap) + dz}`;
  for (let i = 0; i < n; i++) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of cells.get(key(i, dx, dz)) ?? []) if (Math.hypot(mx[i] - mx[j], mz[i] - mz[j]) <= gap) up[root(i)] = root(j);
    const k = key(i); (cells.get(k) ?? cells.set(k, []).get(k)!).push(i);
  }
  const len = new Array<number>(n).fill(0);
  segs.forEach((s, i) => { len[root(i)] += Math.hypot(s.bx - s.ax, s.bz - s.az); });
  return segs.filter((_, i) => len[root(i)] >= min);
}
