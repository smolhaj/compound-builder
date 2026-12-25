import { expect, it } from 'vitest';
import * as THREE from 'three';
import { roofOf } from './structureDamage';

const part = (layer: string, w: number, h: number, d: number, y: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.y = y + h / 2; m.userData.layer = layer; return m; };
const group = (...m: THREE.Mesh[]): THREE.Group => { const g = new THREE.Group(); g.add(...m); return g; };

it('measures a house roof, and finds none on a panel rack, a steep little coop or a bare shed', () => {
  const r = roofOf(group(part('walls', 2, 0.5, 1.4, 0), part('roof', 2.2, 0.5, 1.6, 0.5)))!;
  expect(r.ridgeZ).toBe(false); expect(r.along).toBeCloseTo(1.1); expect(r.across).toBeCloseTo(0.8); expect(r.ridgeY).toBeCloseTo(1);
  const g = group(part('walls', 2, 0.5, 1.4, 0), part('roof', 2.2, 0.5, 1.6, 0.5)); g.userData.chimneyTop = new THREE.Vector3(0.2, 1.1, 0.3); g.position.x = 5;
  expect(roofOf(g)!.pipe![0]).toBeCloseTo(5.2); expect(roofOf(g)!.pipe![1]).toBeCloseTo(0.3);
  expect(roofOf(group(part('roof', 3, 0.2, 3, 0.1)))).toBeNull();
  expect(roofOf(group(part('walls', 0.5, 0.4, 0.4, 0), part('roof', 0.5, 0.5, 0.4, 0.35)))).toBeNull();
  expect(roofOf(group(part('walls', 1, 1, 1, 0)))).toBeNull();
});
