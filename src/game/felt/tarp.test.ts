import { expect, it } from 'vitest';
import * as THREE from 'three';
import { RoadsideProps } from './RoadsideProps';
import type { Prop } from './markPlacement';

/** Regress 142: the far-camera zoom grew a tarp to twice its house and hung it over the ridge. */
it('a tarp keeps the size of its roof and its pitch however far the camera is', () => {
  const p: Prop = { type: 'tarp', x: 10, y: 1, z: 5, rot: Math.PI / 2, scale: 1, color: 0x3d6fb0, markId: 'm', sheet: { w: 1.2, l: 0.8, pitch: 0.6 } };
  const size = (zoom: number) => { const r = new RoadsideProps(new THREE.Scene()); r.set([p], zoom); r.mesh.geometry.computeBoundingBox(); const s = r.mesh.geometry.boundingBox!.getSize(new THREE.Vector3()); r.dispose(); return s; };
  const a = size(1), b = size(6);
  expect(b.distanceTo(a)).toBeLessThan(1e-6);
  expect(a.z).toBeCloseTo(1.2, 3);                         // along the ridge
  expect(a.x).toBeCloseTo(0.8 * Math.cos(0.6), 1);         // down the slope, seen from above
  expect(a.y).toBeCloseTo(0.8 * Math.sin(0.6), 1);         // it falls with the roof
});
