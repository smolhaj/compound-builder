/**
 * Lens scan (QA): for the live camera, list every visible scene object whose projected box overlaps a region of the lens, so a stray prop in
 * the picture (a thin post in front of a bed) can be named. Pure over THREE; `window.__cb.qa.lensScan()` wraps it with the live scene and camera.
 */
import * as THREE from 'three';

export interface LensHit {
  /** Path of named ancestors, the object first. */
  name: string;
  kind: string;
  /** Eye to the nearest point of the object's world box (units). */
  dist: number;
  /** Projected box area as a fraction of the whole lens (0-1, clipped to the region). */
  area: number;
  /** Projected box in NDC (-1..1): x0, y0, x1, y1. */
  box: [number, number, number, number];
  /** Projected width over height in pixels at 16:10 (thin vertical posts are far below 1). */
  aspect: number;
  /** World box size (units). */
  size: [number, number, number];
  /** Whether the eye is inside the world box (a camera inside geometry). */
  eyeInside: boolean;
  uuid: string;
}

export interface LensScanOpts {
  /** Region of the lens in NDC, [x0, y0, x1, y1]; default the whole lens. */
  region?: [number, number, number, number];
  /** Ignore objects farther than this (units); default 12. */
  maxDist?: number;
  /** Ignore objects whose clipped area is below this fraction of the lens; default 0.0005. */
  minArea?: number;
  /** Keep at most this many hits (nearest first); default 40. */
  limit?: number;
  /**
   * Merged meshes make one whole-world box useless, so each mesh is also split into clusters: the triangles (or instances) within `maxDist` of
   * the eye that project into the region are grouped by 0.25-unit grid cells and each connected group is one hit with its own world and screen box.
   * Default true; false gives the coarse per-mesh box only.
   */
  split?: boolean;
}

export function pathName(o: THREE.Object3D): string {
  const parts: string[] = [];
  for (let n: THREE.Object3D | null = o; n; n = n.parent) parts.push(n.name || `<${n.type}>`);
  return parts.slice(0, 4).join(' < ');
}

const corner = new THREE.Vector3();
const box = new THREE.Box3();
const CELL = 0.25;

interface Acc { box: THREE.Box3; n: number; x0: number; y0: number; x1: number; y1: number; dist: number }

/** Project a world point; returns false when it is behind the camera. */
function proj(e: ArrayLike<number>, p: THREE.Vector3, out: [number, number]): boolean {
  const w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
  if (w <= 1e-4) return false;
  out[0] = (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / w;
  out[1] = (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / w;
  return true;
}

export function lensScan(scene: THREE.Object3D, camera: THREE.Camera, opts: LensScanOpts = {}): LensHit[] {
  const [rx0, ry0, rx1, ry1] = opts.region ?? [-1, -1, 1, 1];
  const maxDist = opts.maxDist ?? 12, minArea = opts.minArea ?? 0.0005, limit = opts.limit ?? 40, split = opts.split !== false;
  camera.updateMatrixWorld(true);
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const vp = new THREE.Matrix4().multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse);
  const e = vp.elements;
  const hits: LensHit[] = [];
  const pr: [number, number] = [0, 0];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3(), tmp = new THREE.Vector3();
  const push = (o: THREE.Object3D, kind: string, wb: THREE.Box3, x0: number, y0: number, x1: number, y1: number, inside: boolean, dist: number, behind: boolean) => {
    if (behind) { x0 = -1; x1 = 1; y0 = -1; y1 = 1; }
    const cx0 = Math.max(x0, rx0), cx1 = Math.min(x1, rx1), cy0 = Math.max(y0, ry0), cy1 = Math.min(y1, ry1);
    if (cx1 <= cx0 || cy1 <= cy0) return;
    const area = ((cx1 - cx0) * (cy1 - cy0)) / 4;
    if (area < minArea && !inside) return;
    const sz = wb.getSize(new THREE.Vector3());
    hits.push({
      name: pathName(o), kind, dist: +dist.toFixed(3), area: +area.toFixed(5), box: [+x0.toFixed(3), +y0.toFixed(3), +x1.toFixed(3), +y1.toFixed(3)],
      aspect: +(((x1 - x0) * 1.6) / Math.max(1e-6, y1 - y0)).toFixed(3), size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)], eyeInside: inside, uuid: o.uuid,
    });
  };
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (!n.visible) return;
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat && !Array.isArray(mat) && mat.visible === false) return;
    const sprite = (o as THREE.Sprite).isSprite;
    const g = m.geometry as THREE.BufferGeometry | undefined;
    if (sprite) box.setFromCenterAndSize(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), new THREE.Vector3(o.scale.x, o.scale.y, o.scale.x));
    else {
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox) return;
      box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    }
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh && im.count === 0) return;
    if (box.isEmpty()) return;
    const dist = box.distanceToPoint(eye);
    if (dist > maxDist) return;
    const pos = g?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!split || sprite || !pos || !m.isMesh) {
      // coarse: the whole box
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = 0;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
        if (!proj(e, corner, pr)) { behind++; continue; }
        x0 = Math.min(x0, pr[0]); x1 = Math.max(x1, pr[0]); y0 = Math.min(y0, pr[1]); y1 = Math.max(y1, pr[1]);
      }
      if (behind === 8) return;
      push(o, sprite ? 'Sprite' : o.type, box, x0, y0, x1, y1, box.containsPoint(eye), dist, behind > 0);
      return;
    }
    // split: group the near, in-region triangles (or instances) into grid-cell clusters
    const idx = g!.getIndex();
    const tris = idx ? idx.count / 3 : pos.count / 3;
    const insts = im.isInstancedMesh ? im.count : 1;
    const im4 = new THREE.Matrix4(), world = new THREE.Matrix4();
    const cells = new Map<string, Acc>();
    const key = (p: THREE.Vector3) => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)},${Math.floor(p.z / CELL)}`;
    const budget = 400000; let spent = 0;
    for (let k = 0; k < insts && spent < budget; k++) {
      if (im.isInstancedMesh) { im.getMatrixAt(k, im4); world.multiplyMatrices(o.matrixWorld, im4); } else world.copy(o.matrixWorld);
      if (im.isInstancedMesh) {
        // an instance whose box is out of reach is skipped whole
        tmp.setFromMatrixPosition(world);
        if (tmp.distanceTo(eye) > maxDist + g!.boundingBox!.getSize(new THREE.Vector3()).length() * Math.max(1, world.getMaxScaleOnAxis())) continue;
      }
      for (let t = 0; t < tris; t++) {
        spent++;
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(world); b.fromBufferAttribute(pos, i1).applyMatrix4(world); c.fromBufferAttribute(pos, i2).applyMatrix4(world);
        mid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
        const d = mid.distanceTo(eye);
        if (d > maxDist) continue;
        let tx0 = Infinity, ty0 = Infinity, tx1 = -Infinity, ty1 = -Infinity, bh = false, nb3 = 0;
        for (const p of [a, b, c]) { if (!proj(e, p, pr)) { bh = true; nb3++; continue; } tx0 = Math.min(tx0, pr[0]); tx1 = Math.max(tx1, pr[0]); ty0 = Math.min(ty0, pr[1]); ty1 = Math.max(ty1, pr[1]); }
        if (nb3 === 3) continue;
        if (bh) { tx0 = -1; tx1 = 1; ty0 = -1; ty1 = 1; }
        if (tx1 < rx0 || tx0 > rx1 || ty1 < ry0 || ty0 > ry1) continue;
        const kk = key(mid);
        let ac = cells.get(kk);
        if (!ac) { ac = { box: new THREE.Box3(), n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, dist: Infinity }; cells.set(kk, ac); }
        ac.box.expandByPoint(a).expandByPoint(b).expandByPoint(c); ac.n++;
        ac.x0 = Math.min(ac.x0, tx0); ac.x1 = Math.max(ac.x1, tx1); ac.y0 = Math.min(ac.y0, ty0); ac.y1 = Math.max(ac.y1, ty1); ac.dist = Math.min(ac.dist, d);
      }
    }
    // connect cells up to two apart into clusters (a thin post's face centers are half a unit apart)
    const seen = new Set<string>();
    for (const [k0, first] of cells) {
      if (seen.has(k0)) continue;
      seen.add(k0);
      const cl: Acc = { box: first.box.clone(), n: first.n, x0: first.x0, y0: first.y0, x1: first.x1, y1: first.y1, dist: first.dist };
      const stack = [k0];
      while (stack.length) {
        const [cx, cy, cz] = stack.pop()!.split(',').map(Number);
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
          const nk = `${cx + dx},${cy + dy},${cz + dz}`, nb = cells.get(nk);
          if (!nb || seen.has(nk)) continue;
          seen.add(nk); stack.push(nk);
          cl.box.union(nb.box); cl.n += nb.n; cl.x0 = Math.min(cl.x0, nb.x0); cl.x1 = Math.max(cl.x1, nb.x1); cl.y0 = Math.min(cl.y0, nb.y0); cl.y1 = Math.max(cl.y1, nb.y1); cl.dist = Math.min(cl.dist, nb.dist);
        }
      }
      push(o, `${im.isInstancedMesh ? 'instanced ' : ''}${o.type} cluster ${cl.n} tris @ ${cl.box.min.toArray().map(v => v.toFixed(2)).join(',')}`, cl.box, cl.x0, cl.y0, cl.x1, cl.y1, cl.box.containsPoint(eye), cl.dist, false);
    }
  });
  hits.sort((p, q) => p.dist - q.dist);
  return hits.slice(0, limit);
}
