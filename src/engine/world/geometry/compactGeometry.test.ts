import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compactGeometry, materialIgnoresUv, sameGeometry } from './compactGeometry';
import { setMeshWear } from '../../../game/atmosphere/weathering';

describe('compactGeometry', () => {
  const box = () => new THREE.BoxGeometry(1, 1, 1);
  it('stores normals as normalized bytes and keeps them within half a degree', () => {
    const g = box(), before = Array.from(g.getAttribute('normal').array as Float32Array);
    compactGeometry(g);
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    expect(n.array).toBeInstanceOf(Int8Array); expect(n.normalized).toBe(true);
    for (let i = 0; i < n.count; i++) expect(Math.abs(n.getX(i) - before[i * 3])).toBeLessThan(0.01);
    // axis-aligned faces are exact
    expect(Math.abs(n.getY(0)) + Math.abs(n.getX(0)) + Math.abs(n.getZ(0))).toBeCloseTo(1, 5);
  });
  it('turns a Uint32 index into Uint16 for a small mesh and keeps the triangles', () => {
    const g = box(); const ix = Array.from(g.getIndex()!.array); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
    compactGeometry(g);
    expect(g.getIndex()!.array).toBeInstanceOf(Uint16Array); expect(Array.from(g.getIndex()!.array)).toEqual(ix);
  });
  it('stores vertex colors as normalized bytes', () => {
    const g = box(), c = new Float32Array(g.getAttribute('position').count * 3).fill(0.5);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); compactGeometry(g);
    const a = g.getAttribute('color') as THREE.BufferAttribute; expect(a.array).toBeInstanceOf(Uint8Array); expect(a.getX(0)).toBeCloseTo(0.5, 2);
  });
});

describe('setMeshWear', () => {
  it('keeps one vec4 for the mesh (divisor 1), not one per vertex, and updates it in place', () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    setMeshWear(m, [1, 2, 3, 0.5]);
    const a = m.geometry.getAttribute('aWear') as THREE.InstancedBufferAttribute;
    expect(a.isInstancedBufferAttribute).toBe(true); expect(a.meshPerAttribute).toBe(1); expect(a.count).toBe(1);
    setMeshWear(m, [0.25, 0, 0, 1]);
    expect(m.geometry.getAttribute('aWear')).toBe(a); expect(Array.from(a.array)).toEqual([0.25, 0, 0, 1]);
  });
});

describe('sameGeometry and uvFree', () => {
  it('shares byte-identical geometry and keeps different ones apart', () => {
    const seen = new Map<number, THREE.BufferGeometry[]>();
    const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.BoxGeometry(1, 1, 1), c = new THREE.BoxGeometry(1, 2, 1);
    expect(sameGeometry(a, seen)).toBe(a);
    expect(sameGeometry(b, seen)).toBe(a);
    expect(sameGeometry(c, seen)).toBe(c);
  });
  it('a patched material that says it reads no uv lets the UV set go', () => {
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = () => {};
    expect(materialIgnoresUv(m)).toBe(false);
    m.userData.uvFree = true;
    expect(materialIgnoresUv(m)).toBe(true);
  });
});
