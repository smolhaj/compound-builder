/** The alarm lamp hangs on the wall that faces the crew: small, off the wall it lights, dim by day, and gone (with everything it made) when the fight is over. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALARM_LIGHT, AlarmLamp, LAMP_R } from './AlarmLamp';

const wall = { x: 3, y: 0.4, z: -2, nx: 0, nz: -1 };

describe('the alarm lamp', () => {
  it('is a small globe on the outside of the wall, and its light stands clear of the wall, below the eaves', () => {
    const root = new THREE.Group(), light = new THREE.PointLight(), l = new AlarmLamp(root);
    l.hang(wall, light, false); root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.max.z).toBeLessThanOrEqual(wall.z + 1e-6);
    expect(box.getSize(new THREE.Vector3()).length()).toBeLessThan(0.1);   // under 2 ft across, bracket and all
    expect(LAMP_R * 2 * 20 * 12).toBeLessThan(9);                          // inches
    expect(light.position.z).toBeLessThan(wall.z - 0.2);
    expect(light.position.y).toBeLessThan(wall.y);
  });
  it('blinks only while the alarm is on, and by day it is a fraction of its night light', () => {
    const peak = (on: boolean, night: boolean, at: typeof wall | null = wall) => { const root = new THREE.Group(), light = new THREE.PointLight(), l = new AlarmLamp(root); l.hang(at, light, night); let k = 0; for (let t = 0; t < 3; t += 0.05) { l.tick(t, on, light, night); k = Math.max(k, light.intensity); } l.take(); return k; };
    expect(peak(false, true)).toBe(0);
    expect(peak(true, false)).toBeLessThan(peak(true, true) * 0.4);
    expect(peak(true, true)).toBeLessThanOrEqual(ALARM_LIGHT.night.k);
    expect(peak(true, true, null), 'no house, no red light from nowhere').toBe(0);
  });
  it('leaves nothing behind', () => {
    const root = new THREE.Group(), l = new AlarmLamp(root);
    for (let i = 0; i < 5; i++) { l.hang(wall, null, true); expect(root.children.length).toBe(1); }
    l.take(); expect(root.children.length).toBe(0); expect(l.up).toBe(false);
  });
});
