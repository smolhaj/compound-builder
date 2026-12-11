/**
 * CliffWalls — a rock wall strip laid along each face line of a lot (cliffFaces.ts), so a plateau, scarp, mesa or canyon wall reads as a sheer cut and not
 * as the steep ramp the terrain mesh can draw. One merged mesh per lot (vertex colors, no texture): a fixed row count per segment so neighbors share their
 * column of vertices, bedded ledges and a hashed roughness that depend only on the world position (no cracks), a buried skirt below the foot, and a flat cap
 * from the brink back to the top of the old ramp. Deterministic by the face list.
 */
import * as THREE from 'three';
import type { CliffSeg } from './cliffFaces';

const ROWS: Record<'low' | 'medium' | 'high', number> = { low: 6, medium: 9, high: 12 };
const SKIRT = 0.6;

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
  if (!segs.length) return null;
  const N = ROWS[quality], base = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  const vert = (x: number, y: number, z: number, nx: number, nz: number, face: boolean, top: number): void => {
    // bedded ledges (about 0.7 u apart) and rough blocks; only the face is pushed in and out
    let ox = 0, oz = 0;
    if (face) {
      const ledge = Math.sin(y * 4.4 + 2 * vnoise(x * 0.5, 0, z * 0.5)) * 0.04, rough = (vnoise(x * 2.2, y * 2.2, z * 2.2) - 0.5) * 0.1;
      const d = ledge + rough;
      ox = nx * d; oz = nz * d;
    }
    pos.push(x + ox, y, z + oz);
    // strata bands, a dark foot and a pale brink
    const band = 0.5 + 0.5 * Math.sin(y * 3.1 + 3 * vnoise(x * 0.4, y * 0.8, z * 0.4)), n = vnoise(x * 1.7, y * 1.3, z * 1.7);
    const l = hsl.l * (0.78 + 0.26 * band + 0.16 * (n - 0.5)) * (face ? 1 - 0.18 * (1 - top) : 1.04);
    c.setHSL(hsl.h + (n - 0.5) * 0.02, hsl.s * (0.85 + 0.3 * band), Math.min(0.9, l));
    col.push(c.r, c.g, c.b);
  };
  let tris = 0;
  for (const s of segs) {
    // the quad grid of the face: columns a and b, N + 1 rows from the buried skirt up to the brink
    const yt = [s.yta, s.ytb], xs = [s.ax, s.bx], zs = [s.az, s.bz], yf = [s.ya, s.yb];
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
    // the cap: from the brink back to the top points, flat at the top of each end
    const f2 = pos.length / 3, top = first + N * 2;
    vert(s.ax, s.yta, s.az, s.nax, s.naz, true, 1); vert(s.bx, s.ytb, s.bz, s.nbx, s.nbz, true, 1);   // (the brink is displaced like the top row of the face: no crack between them)
    vert(s.tbx, s.ytb, s.tbz, s.nx, s.nz, false, 1); vert(s.tax, s.yta, s.taz, s.nx, s.nz, false, 1);
    void top;
    // up-facing: (a, b, tb, ta) is counter-clockwise from above when it runs along the face with the rock on its left
    const up = (s.bx - s.ax) * (s.tbz - s.az) - (s.bz - s.az) * (s.tbx - s.ax) < 0;
    if (up) idx.push(f2, f2 + 1, f2 + 2, f2, f2 + 2, f2 + 3); else idx.push(f2, f2 + 2, f2 + 1, f2, f2 + 3, f2 + 2);
    tris += 2;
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
  private readonly _scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this._scene = scene; }
  set visible(v: boolean) { this._shown = v; if (this._mesh) this._mesh.visible = v; }
  build(segs: readonly CliffSeg[], color: number, quality: 'low' | 'medium' | 'high'): void {
    this.clear();
    const b = buildCliffGeometry(segs, color, quality);
    if (!b) return;
    this._mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.FrontSide });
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
