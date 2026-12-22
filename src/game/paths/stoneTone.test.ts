import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { stairGeometry, stoneGeometry, stoneTone } from './pathGeometry';

describe('laid stone on trails (stair treads, stepping stones)', () => {
  const tones = Array.from({ length: 600 }, (_, i) => stoneTone(i, 17 + (i % 5)));
  it('are no longer the pale flat planks (the old lightness was .40 to .58 under a 0.7 material)', () => {
    expect(Math.max(...tones.map(t => t[2]))).toBeLessThan(0.47);
    const mean = tones.reduce((a, t) => a + t[2], 0) / tones.length;
    expect(mean).toBeGreaterThan(0.22); expect(mean).toBeLessThan(0.36);
  });
  it('vary in value, hue and saturation from stone to stone', () => {
    const spread = (k: 0 | 1 | 2) => Math.max(...tones.map(t => t[k])) - Math.min(...tones.map(t => t[k]));
    expect(spread(2)).toBeGreaterThan(0.2); expect(spread(0)).toBeGreaterThan(0.12); expect(spread(1)).toBeGreaterThan(0.1);
  });
  it('are painted into the geometry (a stair of three treads has three different colors)', () => {
    const ground = (_x: number, z: number) => 0.2 * z;
    const g = stairGeometry([[0, 0], [0, 1]], ground, 5);
    expect(g.length).toBeGreaterThanOrEqual(3);
    const seen = new Set(g.map(b => { const c = b.getAttribute('color'); return [c.getX(0), c.getY(0), c.getZ(0)].map(v => v.toFixed(3)).join(','); }));
    expect(seen.size).toBeGreaterThan(2);
    expect(stoneGeometry([[0, 0], [0, 1]], () => 0, 3).length).toBeGreaterThan(3);
    expect(new THREE.Color()).toBeTruthy();
  });
});
