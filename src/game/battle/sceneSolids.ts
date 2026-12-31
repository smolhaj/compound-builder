/**
 * The solid things standing in the scene, as the cutscene camera's keep-out boxes, read from what is drawn and not from a list of kinds: the wall tent, a delivery
 * stack, pallets and crates, the woodpile, the well house, a wrecked car, a roadside barrier. (play 189: the camera stood inside the family's tent, which no list
 * named, and the whole picture was flat gray canvas.) Every separate piece of a mesh becomes the tightest upright box round it, tiled so that it stays tight
 * whichever way the thing is turned. Runs once per cutscene. No WebGL, tested headless (`sceneSolids.test.ts`).
 */
import * as THREE from 'three';
import type { Box } from './cameraObstacles';

/** Pieces lower than this over the ground (a rug, a board, a paving stone) are nothing the lens can be in. */
const LOW = 0.1;
/** A piece thinner than this in two directions is a cord or a wire. */
const THIN = 0.012;
/** The tile a turned box is cut into on the plan, and the cell small pieces are gathered in. */
const TILE = 0.3;
/** A piece wider than this on the plan is not one lump (a fence welded into one, a run of rail): only the cells its surface passes through are solid. */
const WIDE = 4;
const PAD = 0.03;
/** A piece as long as this is the ground, a road or the sky, not a thing standing in the yard. */
const HUGE = 90;

interface Piece { /** x, y, z triplets, in the mesh's own frame */ pts: Float32Array; /** corner indices of its triangles into `pts` */ tri: Uint32Array }

const pieceCache = new WeakMap<THREE.BufferGeometry, { v: number; list: Piece[] }>();

/** The separate pieces of a geometry: triangles that share a corner position belong together. */
function piecesOf(geo: THREE.BufferGeometry): Piece[] {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return [];
  const v = pos.version ?? 0, hit = pieceCache.get(geo);
  if (hit && hit.v === v) return hit.list;
  const n = pos.count, up = new Int32Array(n), seen = new Map<string, number>();
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`, f = seen.get(k);
    if (f === undefined) { seen.set(k, i); up[i] = i; } else up[i] = f;
  }
  const idx = geo.index, m = idx ? idx.count : n, at = (i: number): number => (idx ? idx.getX(i) : i);
  for (let i = 0; i + 2 < m; i += 3) { const a = find(at(i)), b = find(at(i + 1)), c = find(at(i + 2)); up[b] = a; up[find(c)] = a; }
  const tris = new Map<number, number[]>();
  for (let i = 0; i + 2 < m; i += 3) { const r = find(at(i)); (tris.get(r) ?? tris.set(r, []).get(r)!).push(at(i), at(i + 1), at(i + 2)); }
  const list: Piece[] = [];
  for (const t of tris.values()) {
    const no = new Map<number, number>(), pts: number[] = [], tri = new Uint32Array(t.length);
    t.forEach((q, j) => { let k = no.get(q); if (k === undefined) { k = no.size; no.set(q, k); pts.push(pos.getX(q), pos.getY(q), pos.getZ(q)); } tri[j] = k; });
    list.push({ pts: new Float32Array(pts), tri });
  }
  pieceCache.set(geo, { v, list });
  return list;
}

/** Is the mesh drawn solid? (Glass, light cones, smoke, decals and the sky, which leave no depth, are not something to stand inside; nor is anything hidden.) */
function solidMaterial(mesh: THREE.Mesh): boolean {
  const ms = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return ms.some(m => m && m.visible && m.depthWrite && !(m.transparent && m.opacity < 0.9) && m.blending !== THREE.AdditiveBlending);
}

const shown = (o: THREE.Object3D | null): boolean => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

export interface SolidOpts {
  ground: (x: number, z: number) => number;
  /** Only things within `r` of this point. */
  around: { x: number; z: number; r: number };
  /** Names of objects (whole branches) to pass over. */
  skip?: (o: THREE.Object3D) => boolean;
}

/** The boxes of everything solid under `roots`. */
export function sceneSolids(roots: readonly THREE.Object3D[], o: SolidOpts): Box[] {
  const out: Box[] = [], cells = new Map<string, { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; what: string }>();
  const put = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, what: string): void => {
    const g = o.ground((x0 + x1) / 2, (z0 + z1) / 2), h = y1 - g, low = y0 - g;
    if (h < LOW || low > 6) return;
    out.push({ x0: x0 - PAD, x1: x1 + PAD, z0: z0 - PAD, z1: z1 + PAD, h: h + PAD, ...(low > 0.12 ? { y0: low - PAD } : {}), kind: 'building', what });
  };
  /** Small pieces standing together (the boards of a crate, split logs) are one lump per cell and height band. */
  const gather = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, what: string): void => {
    const k = `${what}|${Math.floor((x0 + x1) / 2 / TILE)},${Math.floor((z0 + z1) / 2 / TILE)},${Math.floor(y1 / TILE)}`, c = cells.get(k);
    if (!c) cells.set(k, { x0, x1, z0, z1, y0, y1, what });
    else { c.x0 = Math.min(c.x0, x0); c.x1 = Math.max(c.x1, x1); c.z0 = Math.min(c.z0, z0); c.z1 = Math.max(c.z1, z1); c.y0 = Math.min(c.y0, y0); c.y1 = Math.max(c.y1, y1); }
  };
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), inst = new THREE.Matrix4();
  const piece = (p: Piece, m: THREE.Matrix4, what: string): void => {
    const n = p.pts.length / 3, w = new Float64Array(p.pts.length);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      v.set(p.pts[i * 3], p.pts[i * 3 + 1], p.pts[i * 3 + 2]).applyMatrix4(m);
      w[i * 3] = v.x; w[i * 3 + 1] = v.y; w[i * 3 + 2] = v.z;
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
    }
    if (!Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) return;
    if (Math.hypot((x0 + x1) / 2 - o.around.x, (z0 + z1) / 2 - o.around.z) > o.around.r) return;
    if (Math.max(x1 - x0, z1 - z0) > HUGE) return;
    const dims = [x1 - x0, y1 - y0, z1 - z0].sort((a, b) => a - b);
    if (dims[1] < THIN) return;
    if (y1 - o.ground((x0 + x1) / 2, (z0 + z1) / 2) < LOW && dims[2] < 2) return;
    if (x1 - x0 <= TILE && z1 - z0 <= TILE) { gather(x0, x1, z0, z1, y0, y1, what); return; }
    if (x1 - x0 > WIDE || z1 - z0 > WIDE) { surface(p, w, what); return; }
    // the tightest upright box: the plan's bounds in the turned frame that makes them smallest
    let best = (x1 - x0) * (z1 - z0) * 0.97, ba = 0, bu0 = x0, bu1 = x1, bv0 = z0, bv1 = z1;
    for (let a = 1; a < 18; a++) {
      const t = a * Math.PI / 36, c = Math.cos(t), s = Math.sin(t);
      let u0 = Infinity, u1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      for (let i = 0; i < n; i++) { const u = w[i * 3] * c + w[i * 3 + 2] * s, q = -w[i * 3] * s + w[i * 3 + 2] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); q0 = Math.min(q0, q); q1 = Math.max(q1, q); }
      if ((u1 - u0) * (q1 - q0) < best) { best = (u1 - u0) * (q1 - q0); ba = t; bu0 = u0; bu1 = u1; bv0 = q0; bv1 = q1; }
    }
    if (ba === 0) { put(x0, x1, z0, z1, y0, y1, what); return; }
    const c = Math.cos(ba), s = Math.sin(ba), nu = Math.max(1, Math.ceil((bu1 - bu0) / TILE)), nq = Math.max(1, Math.ceil((bv1 - bv0) / TILE));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nq; j++) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const e of [0, 1]) for (const f of [0, 1]) {
        const u = bu0 + (i + e) * (bu1 - bu0) / nu, q = bv0 + (j + f) * (bv1 - bv0) / nq, x = u * c - q * s, z = u * s + q * c;
        a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, z); b1 = Math.max(b1, z);
      }
      put(a0, a1, b0, b1, y0, y1, what);
    }
  };
  /** A wide piece: the cells its surface runs through. */
  const surface = (p: Piece, w: Float64Array, what: string): void => {
    for (let t = 0; t + 2 < p.tri.length; t += 3) {
      const a = p.tri[t] * 3, b = p.tri[t + 1] * 3, c = p.tri[t + 2] * 3;
      const L = Math.max(Math.hypot(w[a] - w[b], w[a + 2] - w[b + 2]), Math.hypot(w[b] - w[c], w[b + 2] - w[c + 2]), Math.hypot(w[c] - w[a], w[c + 2] - w[a + 2]));
      const k = Math.min(200, Math.max(1, Math.ceil(L / (TILE * 0.8))));
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const f = i / k, g = j / k, h = 1 - f - g, x = w[a] * f + w[b] * g + w[c] * h, y = w[a + 1] * f + w[b + 1] * g + w[c + 1] * h, z = w[a + 2] * f + w[b + 2] * g + w[c + 2] * h;
        if (y - o.ground(x, z) < LOW) continue;
        gather(x - 0.02, x + 0.02, z - 0.02, z + 0.02, y - 0.02, y + 0.02, what);
      }
    }
  };
  const walk = (ob: THREE.Object3D, name: string): void => {
    if (!ob.visible || o.skip?.(ob)) return;
    const mesh = ob as THREE.Mesh, what = ob.name || name;
    if (mesh.isMesh && solidMaterial(mesh)) {
      const im = mesh as THREE.InstancedMesh, list = piecesOf(mesh.geometry);
      if (im.isInstancedMesh) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, inst); m4.multiplyMatrices(mesh.matrixWorld, inst); for (const p of list) piece(p, m4, what); }
      else for (const p of list) piece(p, mesh.matrixWorld, what);
    }
    for (const c of ob.children) walk(c, what);
  };
  for (const r of roots) if (shown(r)) { r.updateWorldMatrix(true, true); walk(r, r.name); }
  for (const c of cells.values()) put(c.x0, c.x1, c.z0, c.z1, c.y0, c.y1, c.what);
  return tidy(out);
}

/** Drop the boxes that lie wholly inside another. */
function tidy(list: Box[]): Box[] {
  const S = 1.5, grid = new Map<string, Box[]>(), keep: Box[] = [];
  const order = [...list].sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) * (b.h - (b.y0 ?? 0)) - (a.x1 - a.x0) * (a.z1 - a.z0) * (a.h - (a.y0 ?? 0)));
  for (const b of order) {
    const near = grid.get(`${Math.floor((b.x0 + b.x1) / 2 / S)},${Math.floor((b.z0 + b.z1) / 2 / S)}`) ?? [];
    if (near.some(q => q.x0 <= b.x0 && q.x1 >= b.x1 && q.z0 <= b.z0 && q.z1 >= b.z1 && q.h >= b.h && (q.y0 ?? 0) <= (b.y0 ?? 0))) continue;
    keep.push(b);
    for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++) for (let j = Math.floor(b.z0 / S); j <= Math.floor(b.z1 / S); j++) { const k = `${i},${j}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(b); }
  }
  return keep;
}
