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
}

export function pathName(o: THREE.Object3D): string {
  const parts: string[] = [];
  for (let n: THREE.Object3D | null = o; n; n = n.parent) parts.push(n.name || `<${n.type}>`);
  return parts.slice(0, 4).join(' < ');
}

const corner = new THREE.Vector3();
const box = new THREE.Box3();

export function lensScan(scene: THREE.Object3D, camera: THREE.Camera, opts: LensScanOpts = {}): LensHit[] {
  const [rx0, ry0, rx1, ry1] = opts.region ?? [-1, -1, 1, 1];
  const maxDist = opts.maxDist ?? 12, minArea = opts.minArea ?? 0.0005, limit = opts.limit ?? 40;
  camera.updateMatrixWorld(true);
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const vp = new THREE.Matrix4().multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse);
  const hits: LensHit[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (!n.visible) return;
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat && !Array.isArray(mat) && mat.visible === false) return;
    if ((o as THREE.Sprite).isSprite) {
      box.setFromCenterAndSize(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), new THREE.Vector3(o.scale.x, o.scale.y, o.scale.x));
    } else {
      const g = m.geometry as THREE.BufferGeometry | undefined;
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox) return;
      box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      if ((m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).count === 0) return;
    }
    if (box.isEmpty()) return;
    const dist = box.distanceToPoint(eye);
    if (dist > maxDist) return;
    const inside = box.containsPoint(eye);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = 0;
    const e = vp.elements;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      const w = e[3] * corner.x + e[7] * corner.y + e[11] * corner.z + e[15];
      if (w <= 1e-4) { behind++; continue; }
      corner.applyMatrix4(vp);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
    }
    if (behind === 8) return;
    if (behind > 0) { x0 = -1; x1 = 1; y0 = -1; y1 = 1; }   // straddles the near plane: it can fill the lens
    const cx0 = Math.max(x0, rx0), cx1 = Math.min(x1, rx1), cy0 = Math.max(y0, ry0), cy1 = Math.min(y1, ry1);
    if (cx1 <= cx0 || cy1 <= cy0) return;
    const area = ((cx1 - cx0) * (cy1 - cy0)) / 4;
    if (area < minArea && !inside) return;
    const sz = box.getSize(new THREE.Vector3());
    hits.push({
      name: pathName(o), kind: (m as THREE.InstancedMesh).isInstancedMesh ? `instanced x${(m as THREE.InstancedMesh).count}` : o.type, dist: +dist.toFixed(3),
      area: +area.toFixed(5), box: [+x0.toFixed(3), +y0.toFixed(3), +x1.toFixed(3), +y1.toFixed(3)], aspect: +(((x1 - x0) * 1.6) / Math.max(1e-6, y1 - y0)).toFixed(3),
      size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)], eyeInside: inside, uuid: o.uuid,
    });
  });
  hits.sort((a, b) => a.dist - b.dist);
  return hits.slice(0, limit);
}
