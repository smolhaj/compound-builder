import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { compactGeometry, slim16 } from './compactGeometry';
import { weldExact, weldKit } from './weldExact';

const soup = (n: number, uv = true): THREE.BufferGeometry => {
  const g = mergeGeometries(Array.from({ length: n }, (_, i) => new THREE.BoxGeometry(1, 2, 3).toNonIndexed().translate(i * 1.5, 0, i % 3)))!;
  if (!uv) g.deleteAttribute('uv');
  return compactGeometry(g);
};
/** Every attribute of every corner as drawn, in drawing order. */
const drawn = (g: THREE.BufferGeometry): number[] => {
  const out: number[] = [], n = g.index?.count ?? g.attributes.position.count;
  for (let i = 0; i < n; i++) { const v = g.index ? g.index.getX(i) : i; for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k]; for (let j = 0; j < a.itemSize; j++) out.push(a.array[v * a.itemSize + j]); } }
  return out;
};
const bytes = (g: THREE.BufferGeometry): number => Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) + (g.index?.array.byteLength ?? 0);

describe('weldExact', () => {
  it('draws the same triangles in the same order from fewer bytes', () => {
    for (const uv of [true, false]) {
      const g = soup(40, uv), was = drawn(g), b = bytes(g), count = g.attributes.position.count;
      expect(weldExact(g)).toBe(g);
      expect(g.index!.count).toBe(count);   // (a draw range counted in the old vertices still means the same triangles)
      expect(drawn(g)).toEqual(was);
      expect(g.attributes.position.count).toBe(40 * 24);
      expect(bytes(g)).toBeLessThan(b * 0.82);
      expect(g.attributes.normal.normalized).toBe(true);
    }
  });
  it('leaves alone what would not shrink, what is indexed, and per-mesh attributes', () => {
    const lone = new THREE.BufferGeometry(); lone.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 300 * 3 }, (_, i) => Math.sin(i * 7.3)), 3));
    expect(weldExact(lone).index).toBeNull();
    const box = new THREE.BoxGeometry(), ix = box.index; expect(weldExact(box).index).toBe(ix);
    const g = soup(10, false), wear = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); g.setAttribute('aWear', wear);
    weldExact(g); expect(g.index).not.toBeNull(); expect(g.getAttribute('aWear')).toBe(wear);
  });
  it('tells apart corners that differ in one attribute only (a crease, a seam)', () => {
    const g = soup(4), was = drawn(g); (g.attributes.uv.array as Float32Array)[3] += 0.25;
    const now = drawn(g); expect(now).not.toEqual(was); weldExact(g); expect(drawn(g)).toEqual(now);
  });
  it('weldKit takes the kit meshes of a group and only those', () => {
    const root = new THREE.Group(), kit = new THREE.MeshStandardMaterial({ name: 'kit_wood' }), other = new THREE.MeshStandardMaterial(), nested = new THREE.Group();
    const a = new THREE.Mesh(soup(10), kit), b = new THREE.Mesh(soup(10), other), c = new THREE.Mesh(soup(10), kit), d = new THREE.Mesh(a.geometry, kit);
    nested.add(c); root.add(a, b, nested, d); weldKit(root);
    expect(a.geometry.index).not.toBeNull(); expect(d.geometry).toBe(a.geometry); expect(b.geometry.index).toBeNull(); expect(c.geometry.index).toBeNull();
  });
});

describe('slim16', () => {
  it('keeps normals and colors to a 16-bit step, and floats where a color is over 1', () => {
    const g = new THREE.SphereGeometry(1, 12, 8), n = g.attributes.position.count, was = g.attributes.normal.clone();
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 97) / 96), 4)); const col = g.attributes.color.clone();
    slim16(g);
    for (let i = 0; i < n; i++) { expect(Math.abs(g.attributes.normal.getY(i) - was.getY(i))).toBeLessThan(2e-5); expect(Math.abs(g.attributes.color.getW(i) - col.getW(i))).toBeLessThan(1e-5); }
    const hot = new THREE.PlaneGeometry(); hot.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(1.4), 3)); slim16(hot); expect(hot.attributes.color.array).toBeInstanceOf(Float32Array);
  });
});
