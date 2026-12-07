import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { installFakeDom } from '../audit/fakeDom';
import { integrityLog, noteIntegrity, repairGroup, repairPositions } from './integrity';

installFakeDom();

describe('runtime visual integrity (the auto-repair half of the gate)', () => {
  it('pulls NaN, Infinity and absurd vertices to a good vertex: the triangle collapses, nothing spikes across the screen', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, NaN, 2, 1, Infinity, 0, 0, 1e9, 0, 0]), 3));
    expect(repairPositions(g)).toBe(3);
    const a = g.getAttribute('position').array as Float32Array;
    expect([...a].every(Number.isFinite)).toBe(true);
    expect([...a.slice(9, 12)]).toEqual([0, 0, 0]);
    expect(repairPositions(g)).toBe(0);
    expect(Number.isFinite(g.boundingSphere!.radius)).toBe(true);
  });
  it('a geometry that is all bad becomes all zero (invisible), not NaN', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([NaN, NaN, NaN]), 3));
    repairPositions(g);
    expect([...(g.getAttribute('position').array as Float32Array)]).toEqual([0, 0, 0]);
  });
  it('repairs a built group and logs one bounded line, however often it happens', () => {
    integrityLog.clear();
    for (let i = 0; i < 500; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, NaN, 0, 0, 0, 1, 0]), 3));
      const root = new THREE.Group(); root.add(new THREE.Mesh(g)); repairGroup(root, 'test_piece');
    }
    expect(integrityLog.entries).toHaveLength(1);
    expect(integrityLog.entries[0].count).toBe(500);
  });
  it('the log never grows past its cap', () => {
    integrityLog.clear();
    for (let i = 0; i < 1000; i++) noteIntegrity('x', `piece${i}`);
    expect(integrityLog.entries.length).toBeLessThanOrEqual(48);
    expect(integrityLog.dropped).toBeGreaterThan(900);
    integrityLog.clear();
  });
  it('an unknown material id falls back to a plain material instead of crashing the build', async () => {
    const { kitMaterial } = await import('../buildkit/materials');
    integrityLog.clear();
    const m = kitMaterial('no_such_material' as never);
    expect(m.color.r).toBeGreaterThan(0.2); expect(m.color.r).toBeLessThan(0.8);
    expect(integrityLog.entries[0]?.what).toBe('unknown-material');
    integrityLog.clear();
  });
});
