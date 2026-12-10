import { describe, expect, it } from 'vitest';
import { stairGeometry } from './pathGeometry';
import type { Pt } from '../../sim/pathRoute';
import { trailStairs } from './PathRenderer';
import { stairWanted } from './walkRoute';
import type { Trail } from './pathNet';

describe('dry-stack stair', () => {
  const ground = (x: number) => (x < 2 ? 0 : x > 5 ? 1.35 : (x - 2) * 0.45);
  const pts: Pt[] = []; for (let x = 2; x <= 5.01; x += 0.2) pts.push([x, 0]);

  it('has a tread per 27 cm of rise, each higher than the last, from the foot to the top', () => {
    const g = stairGeometry(pts, ground, 3);
    expect(g.length).toBe(30);                                   // 1.35 u / 0.045
    const tops = g.map(x => { x.computeBoundingBox(); return x.boundingBox!.max.y; });
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1]);
    expect(tops[0]).toBeCloseTo(0.075, 2);       // proud of the slope by 18 cm
    expect(tops[tops.length - 1]).toBeCloseTo(1.38, 2);
    const first = g[0].boundingBox!, last = g[g.length - 1].boundingBox!;
    expect(last.min.x).toBeGreaterThan(first.min.x);             // climbs along the trail
  });
  it('is nothing for a one-point trail', () => { expect(stairGeometry([[0, 0]], ground, 1)).toEqual([]); });
});

describe('no stray stair flights on unused trails (slab bug)', () => {
  const slope = (x: number) => x * 0.45;                         // 24 degrees: steep enough to want steps
  const pts: Pt[] = []; for (let x = 0; x <= 3.01; x += 0.2) pts.push([x, 0]);
  const trail = (o: Partial<Trail>): Trail => ({ id: 0, pts, endA: 1, endB: 2, lenM: 20, cum: 0, wear: 0, worn: 'none', laid: null, surface: null, hidden: false, ...o });
  const stairMeshes = (t: Trail): number => trailStairs(t, 17, slope).length > 0 ? 1 : 0;
  it('wants a stair only where the track is laid or bare', () => {
    expect(stairWanted({ laid: null, worn: 'none' })).toBe(false);
    expect(stairWanted({ laid: null, worn: 'desire' })).toBe(false);
    expect(stairWanted({ laid: null, worn: 'dirt' })).toBe(true);
    expect(stairWanted({ laid: 'gravel', worn: 'none' })).toBe(true);
  });
  it('draws no stair on a steep trail nobody has worn, and one once it is a bare track', () => {
    expect(stairMeshes(trail({}))).toBe(0);
    expect(stairMeshes(trail({ wear: 0.3, worn: 'desire' }))).toBe(0);
    expect(stairMeshes(trail({ wear: 0.7, worn: 'dirt' }))).toBe(1);
    expect(stairMeshes(trail({ laid: 'gravel' }))).toBe(1);
  });
});
