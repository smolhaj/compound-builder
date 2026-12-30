import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STAND_PITCH, easeLean, leanTo } from './standLean';

const UP = new THREE.Vector3(0, 1, 0);
const stand = (rot: number, gx: number, gz: number): THREE.Quaternion => leanTo(new THREE.Quaternion().setFromAxisAngle(UP, rot), rot, -gx, -gz);

describe('a standing animal on a slope', () => {
  it('puts its fore and hind feet on the ground whichever way it faces', () => {
    for (const rot of [0, 0.7, 1.6, 2.9, 4.4]) for (const g of [0.1, 0.3, 0.45]) {
      const q = stand(rot, g * Math.sin(rot), g * Math.cos(rot));       // (facing straight uphill)
      for (const z of [0.1, -0.1]) {
        const p = new THREE.Vector3(0, 0, z).applyQuaternion(q), ground = g * (p.x * Math.sin(rot) + p.z * Math.cos(rot));
        expect(Math.abs(p.y - ground)).toBeLessThan(0.002);
      }
    }
  });
  it('never pitches past the limit, and stands level on the flat', () => {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(stand(0, 0, 3));
    expect(Math.atan2(f.y, f.z)).toBeCloseTo(Math.atan(STAND_PITCH), 3);
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(stand(0, 0, 0)).y).toBe(0);
  });
  it('eases from one ground to the next', () => {
    const [nx] = easeLean([0, 0], x => 0.2 * x, 0, 0, 0.1, 0.5);
    expect(nx).toBeCloseTo(-0.1, 6);
  });
});
