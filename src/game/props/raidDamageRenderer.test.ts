import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildDamageGeometry } from './RaidDamageRenderer';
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
