import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildDamageGeometry, clearSpot } from './RaidDamageRenderer';
import type { RaidDamage } from '../../sim/raidDamage';

const base = { day: 0, hours: 8, done: 0, supplied: true, bill: {}, x: 4, z: 2 };
const list: RaidDamage[] = [
  { ...base, id: 'd1', kind: 'collapse', mat: 'stone', runId: 'r' }, { ...base, id: 'd2', kind: 'collapse', mat: 'container', runId: 'r', x: 9 },
  { ...base, id: 'd3', kind: 'rubble', x: 1 }, { ...base, id: 'd4', kind: 'scorch', face: Math.PI / 2, w: 1.6, structure: 'h', x: 12 }, { ...base, id: 'd5', kind: 'pocks', face: 0, w: 1.6, structure: 'h', x: 16 },
];

describe('damage marks draw as one merged mesh', () => {
  it('every new kind makes geometry, merged into one buffer with vertex colors', () => {
    for (const d of list) {
      const g = buildDamageGeometry([d], () => 0, () => 0)!;
      expect(g, d.kind).toBeTruthy();
      expect(g.getAttribute('color')).toBeTruthy();
      expect(g.getAttribute('position').count % 3).toBe(0);
    }
    const all = buildDamageGeometry(list, () => 0, () => 0)!;
    expect(all.getAttribute('position').count / 3).toBeLessThan(4000);   // triangles: a handful of marks stays tiny
  });
  it('a repaired job draws nothing', () => {
    expect(buildDamageGeometry(list.map(d => ({ ...d, done: d.hours })), () => 0, () => 0)).toBeNull();
  });
  it('a mark sits on the wall it names: the soot is at the face point, facing out', () => {
    const g = buildDamageGeometry([{ ...base, id: 'sx', kind: 'scorch', face: Math.PI / 2, w: 1.6, structure: 'h', x: 10, z: 5 }], () => 0, () => 0)!;
    g.computeBoundingBox();
    const bb = g.boundingBox as THREE.Box3;
    expect(bb.min.x).toBeGreaterThan(9.9);       // pieces stand on +x of the face
    expect(bb.max.y).toBeLessThan(0.6);          // below a one-storey eave (a person is 0.28 tall)
  });
});

describe('burned wreck', () => {
  it('is a bounded, finite heap of vertex-colored pieces lying on the ground', async () => {
    const { burnPieces } = await import('./RaidDamageRenderer');
    const { mulberry32 } = await import('../../sim/rng');
    for (const seed of [1, 7, 99]) {
      const parts = burnPieces('d' + seed, mulberry32(seed));
      expect(parts.length).toBeGreaterThan(20);
      expect(parts.length).toBeLessThan(90);   // (with the wall stubs, the chimney and the fallen roof)
      let tris = 0;
      for (const g of parts) {
        const p = g.getAttribute('position');
        tris += (g.index ? g.index.count : p.count) / 3;
        g.computeBoundingBox();
        const b = g.boundingBox!;
        for (const v of [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]) expect(Number.isFinite(v)).toBe(true);
        expect(b.min.y).toBeGreaterThanOrEqual(-0.01);     // nothing sunk into the ground
        expect(b.max.y).toBeLessThan(0.7);                 // nothing taller than a charred post or a leaning beam
        expect(Math.hypot(b.max.x, b.max.z)).toBeLessThan(1.3);
      }
      expect(tris).toBeLessThan(1500);
    }
  });
});

describe('a heap of rubble is not drawn through what stands there (raids135)', () => {
  const tent = (x: number, z: number, r: number) => Math.abs(x) < 0.5 + r && Math.abs(z) < 0.3 + r;
  it('moves to the nearest clear ground, and stays put when it is clear', () => {
    const p = clearSpot({ x: 0.4, z: 0.1 }, tent);
    expect(tent(p.x, p.z, 0.42)).toBe(false);
    expect(Math.hypot(p.x - 0.4, p.z - 0.1)).toBeLessThan(1.2);
    expect(clearSpot({ x: 5, z: 5 }, tent)).toEqual({ x: 5, z: 5 });
  });
});

describe('on a slope (raids135)', () => {
  it('a wreck follows the ground: no piece hangs under it or floats over it', () => {
    const slope = (x: number, z: number) => x * 0.2 + z * 0.1;
    const flat = buildDamageGeometry([{ ...base, id: 'b1', kind: 'burn' }], () => 0, () => 0)!, on = buildDamageGeometry([{ ...base, id: 'b1', kind: 'burn' }], slope, () => 0)!;
    const a = flat.getAttribute('position'), b = on.getAttribute('position');
    for (let i = 0; i < a.count; i += 7) expect(b.getY(i) - slope(b.getX(i), b.getZ(i))).toBeCloseTo(a.getY(i), 4);
  });
});
