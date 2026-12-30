/**
 * CliffWalls — a rock wall strip laid along each face line of a lot (cliffFaces.ts), so a plateau, scarp, mesa or canyon wall reads as a sheer cut and not
 * as the steep ramp the terrain mesh can draw. One merged mesh per lot (vertex colors, no texture): a fixed row count per segment so neighbors share their
 * column of vertices, bedded ledges and a hashed roughness that depend only on the world position (no cracks), and a buried skirt below the foot. Deterministic by the face list.
 */
import * as THREE from 'three';
import { longRuns, type CliffSeg } from './cliffFaces';
import { registerNightDim } from '../buildkit/nightDim';
import { addNightFill } from '../../engine/world/materials/nightFill';
import { VEG_NIGHT } from '../../engine/world/trees/treeGeometry';

const ROWS: Record<'low' | 'medium' | 'high', number> = { low: 10, medium: 16, high: 22 };
const SKIRT = 0.6;
const TAPER_SEGS = 5, TAPER_MIN = 0.12;

const hash = (x: number, y: number, z: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth value noise of a position (cells 0.5 u): continuous across segments. */
function vnoise(x: number, y: number, z: number): number {
  const fx = Math.floor(x * 2), fy = Math.floor(y * 2), fz = Math.floor(z * 2), tx = x * 2 - fx, ty = y * 2 - fy, tz = z * 2 - fz;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), sz = tz * tz * (3 - 2 * tz);
  const g = (a: number, b: number, c: number) => hash(fx + a, fy + b, fz + c);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(g(0, 0, 0), g(1, 0, 0), sx), l(g(0, 1, 0), g(1, 1, 0), sx), sy), l(l(g(0, 0, 1), g(1, 0, 1), sx), l(g(0, 1, 1), g(1, 1, 1), sx), sy), sz);
}

export interface CliffBuild { geometry: THREE.BufferGeometry; tris: number }

/** The merged wall geometry for a face list. `color` is the region's rock (hex). Null when there is no face. */
export function buildCliffGeometry(segs: readonly CliffSeg[], color: number, quality: 'low' | 'medium' | 'high'): CliffBuild | null {
  segs = longRuns(segs);
  if (!segs.length) return null;
  const N = ROWS[quality], base = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  const vert = (x: number, y: number, z: number, nx: number, nz: number, face: boolean, top: number): void => {
    // bedded ledges (about 0.7 u apart) and rough blocks; only the face is pushed in and out
    let ox = 0, oz = 0;
    if (face) {
      const ledge = Math.sin(y * 13.8 + 2 * vnoise(x * 0.5, 0, z * 0.5)) * 0.045, rough = (vnoise(x * 2.2, y * 2.2, z * 2.2) - 0.5) * 0.1;
      const d = ledge + rough;
      ox = nx * d; oz = nz * d;
    }
    pos.push(x + ox, y, z + oz);
    // strata bands, a dark foot and a pale brink
    const bed = y * 2.2 + 1.5 * vnoise(x * 0.35, 0, z * 0.35), band = Math.min(1, Math.max(0, 0.5 + 1.3 * Math.sin(bed * 6.28)))
    const n = vnoise(x * 1.7, y * 1.3, z * 1.7);   // (beds have sharp edges and tilt a little along the face)
    const l = hsl.l * (0.68 + 0.4 * band + 0.1 * (n - 0.5)) * (face ? 1 - 0.18 * (1 - top) : 1.04);
    c.setHSL(hsl.h + (n - 0.5) * 0.02, hsl.s * 0.55 * (0.85 + 0.3 * band), Math.min(0.9, l));   // (rock is grayer than the region's mossy or red loose stone)
    col.push(c.r, c.g, c.b);
  };
  let tris = 0;
  // a strip that stops in the open (a node used by one segment only) tapers down to the ground over its last few segments, so a face fading into a ramp is not cut off square
  const key = (x: number, z: number): string => `${Math.round(x * 1000)},${Math.round(z * 1000)}`;
  const nbrs = new Map<string, string[]>();
  for (const s of segs) {
    const ka = key(s.ax, s.az), kb = key(s.bx, s.bz);
    (nbrs.get(ka) ?? nbrs.set(ka, []).get(ka)!).push(kb);
    (nbrs.get(kb) ?? nbrs.set(kb, []).get(kb)!).push(ka);
  }
  const hops = new Map<string, number>(), queue: string[] = [];
  for (const [k, v] of nbrs) if (v.length < 2) { hops.set(k, 0); queue.push(k); }
  for (let qi = 0; qi < queue.length; qi++) {
    const k = queue[qi], d = hops.get(k)!;
    if (d >= TAPER_SEGS) continue;
    for (const m of nbrs.get(k)!) if (!hops.has(m)) { hops.set(m, d + 1); queue.push(m); }
  }
  const taper = (x: number, z: number): number => { const d = hops.get(key(x, z)); return d === undefined ? 1 : TAPER_MIN + (1 - TAPER_MIN) * (d / TAPER_SEGS); };
  for (const s of segs) {
    // the quad grid of the face: columns a and b, N + 1 rows from the buried skirt up to the brink
    const ta = taper(s.ax, s.az), tb = taper(s.bx, s.bz);
    const yt = [s.ya + (s.yta - s.ya) * ta, s.yb + (s.ytb - s.yb) * tb], xs = [s.ax, s.bx], zs = [s.az, s.bz], yf = [s.ya, s.yb];
    const first = pos.length / 3;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      for (let e = 0; e < 2; e++) {
        const y = k === 0 ? yf[e] - SKIRT : yf[e] + (yt[e] - yf[e]) * t;
        vert(xs[e], y, zs[e], e ? s.nbx : s.nax, e ? s.nbz : s.naz, k > 0, t);
      }
    }
    // winding so the front faces out of the rock (along n)
    const ex = s.bx - s.ax, ez = s.bz - s.az, front = (ez * s.nx - ex * s.nz) > 0;   // cross (b - a) x up(0,1,0) = (-ez... ) tested against the outward normal
    for (let k = 0; k < N; k++) {
      const a = first + k * 2, b = a + 1, c2 = a + 2, d = a + 3;
      if (front) idx.push(a, c2, b, b, c2, d); else idx.push(a, b, c2, b, d, c2);
      tris += 2;
    }
    // (no cap: from above the wall's back is culled and the old ramp shows behind its lip; a flat cap read as pale fan-shaped tiles on a curving face)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geometry: g, tris };
}

/** The wall mesh of a lot, added to a scene and rebuilt or removed with it. */
export class CliffWalls {
  private _mesh: THREE.Mesh | null = null;
  private _mat: THREE.MeshStandardMaterial | null = null;
  private _shown = true;
  tris = 0;
  /** The drawn wall mesh (audits read its vertices), or null. */
  get mesh(): THREE.Mesh | null { return this._mesh; }
  private readonly _scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this._scene = scene; }
  set visible(v: boolean) { this._shown = v; if (this._mesh) this._mesh.visible = v; }
  build(segs: readonly CliffSeg[], color: number, quality: 'low' | 'medium' | 'high'): void {
    this.clear();
    const b = buildCliffGeometry(segs, color, quality);
    if (!b) return;
    // gfx116: the rock face took no night treatment while the retaining wall beside it (the same white vertex-colored stone) did, so one night frame held a dimmed wall (a6a6a6) next to an undimmed cliff (ffffff): the same dim and moon floor as the wall (RetainWalls.ts)
    this._mat = addNightFill(registerNightDim(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.FrontSide }), 0.74), VEG_NIGHT, 1.8);
    this._mesh = new THREE.Mesh(b.geometry, this._mat);
    this._mesh.name = 'cliff_walls';
    this._mesh.userData = { type: 'cliff_walls' };
    this._mesh.castShadow = quality !== 'low';
    this._mesh.receiveShadow = true;
    this._mesh.visible = this._shown;
    this.tris = b.tris;
    this._scene.add(this._mesh);
  }
  clear(): void {
    if (this._mesh) { this._scene.remove(this._mesh); this._mesh.geometry.dispose(); }
    this._mat?.dispose();
    this._mesh = null; this._mat = null; this.tris = 0;
  }
  dispose(): void { this.clear(); }
}
