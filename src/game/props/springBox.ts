/**
 * The spring box (shop good `stock.spring_box`): a small stone box with a slab lid set into the ground at the spring,
 * a flat flagstone apron on its downhill side and a short pipe stub (the outflow) with a damp dark patch below it.
 * About 3 ft square and 2 ft proud of the ground (world units, 1 u = 20 ft). Procedural, merged: one fieldstone mesh,
 * one steel mesh, one water mesh; none of them casts a shadow (the budget's shadow casters stay as they are).
 * Local frame: origin at the box center on the ground, the outflow toward +z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial } from '../buildkit/materials';

export const SPRING_BOX = { w: 0.16, h: 0.1, lid: 0.018, apron: 0.2 } as const;

/** Radius (world units) of the footprint: box plus apron, for placement checks. */
export const SPRING_BOX_R = 0.19;

function stoneBox(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // the kit's stone texture repeats every 0.25 u: scale the box UVs to its size so the stones stay a hand across
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) / 0.25, uv.getY(i) * h / 0.25);
  g.translate(x, y, z);
  return g;
}

export function buildSpringBox(): THREE.Group {
  const S = SPRING_BOX, group = new THREE.Group();
  const stone: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = [], wet: THREE.BufferGeometry[] = [];
  // sunk 0.02 below the ground so the foot never hovers on a slope
  stone.push(stoneBox(S.w, S.h + 0.02, S.w, 0, (S.h - 0.02) / 2, 0));
  stone.push(stoneBox(S.w + 0.03, S.lid, S.w + 0.03, 0, S.h + S.lid / 2, 0));
  // flagstone apron downhill of the box (+z), flush with the ground
  stone.push(stoneBox(S.w * 0.9, 0.02, S.apron - S.w / 2, 0, 0.005, S.w / 2 + (S.apron - S.w / 2) / 2 - 0.004));
  // outflow pipe stub through the front face and a lid ring
  const pipe = new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8).rotateX(Math.PI / 2).translate(0.03, 0.04, S.w / 2 + 0.02);
  iron.push(pipe);
  iron.push(new THREE.TorusGeometry(0.014, 0.003, 5, 12).rotateX(Math.PI / 2).translate(0, S.h + S.lid + 0.003, 0));
  // the damp, dark patch the outflow makes on the apron
  wet.push(new THREE.CircleGeometry(0.05, 14).rotateX(-Math.PI / 2).scale(1, 1, 1.3).translate(0.03, 0.017, S.w / 2 + 0.07));
  const add = (gs: THREE.BufferGeometry[], mat: THREE.Material): void => {
    const gg = gs.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; });
    const m = new THREE.Mesh(mergeGeometries(gg, false)!, mat);
    m.castShadow = false; m.receiveShadow = true;
    group.add(m);
  };
  add(stone, kitMaterial('fieldstone'));
  add(iron, kitMaterial('steel'));
  const water = new THREE.MeshStandardMaterial({ color: 0x1d2a2e, roughness: 0.15, metalness: 0.05 });
  add(wet, water);
  group.userData = { type: 'spring_box' };
  return group;
}

export function disposeSpringBox(g: THREE.Group): void { g.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
