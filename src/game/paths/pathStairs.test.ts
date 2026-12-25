import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { laidRibbon, leadInRibbon, stairGeometry } from './pathGeometry';
import type { Pt } from '../../sim/pathRoute';
import { LEAD_OUT, betweenStairs, stairLeadIns, trailStairs, trailWear } from './PathRenderer';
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

describe('stair lead-ins and desire lines on steep faces (OLD 124)', () => {
  const ground = (x: number) => (x < 2 ? 0 : x > 5 ? 1.35 : (x - 2) * 0.45);
  const pts: Pt[] = []; for (let x = 0; x <= 7.01; x += 0.2) pts.push([x, 0]);
  const trail = (o: Partial<Trail>): Trail => ({ id: 0, pts, endA: 1, endB: 2, lenM: 20, cum: 0, wear: 0.7, worn: 'dirt', laid: null, surface: 'dirt', hidden: false, ...o });
  it('treads bare earth out from each end of a drawn flight, wider than the flight, none where no stair is built', () => {
    const l = stairLeadIns(trail({}), ground);
    expect(l.length).toBe(2);
    const [foot, head] = l;
    expect(foot[0][0]).toBeGreaterThan(2);             // from under the first tread
    expect(foot[foot.length - 1][0]).toBeCloseTo(2 - LEAD_OUT, 5);
    expect(head[head.length - 1][0]).toBeCloseTo(5 + LEAD_OUT, 1);
    const g = leadInRibbon(foot, ground, new THREE.Color(0x766849), 3)!; g.computeBoundingBox();
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeGreaterThan(0.45);   // the treads are 0.26 to 0.29 wide
    // a trail that ends at the flight's head (a door there) gets only a short step past it
    const short = stairLeadIns(trail({ pts: pts.filter(p => p[0] <= 5.01) }), ground)[1];
    expect(short[short.length - 1][0]).toBeLessThan(5.35);
    expect(stairLeadIns(trail({ worn: 'desire', wear: 0.3 }), ground)).toEqual([]);
    expect(stairLeadIns(trail({}), ground, () => true)).toEqual([]);   // a stair set in a wall is drawn with the wall
  });
  it('lays no gravel over the treads: the surface stops at the foot and starts again at the head', () => {
    const parts = betweenStairs(trail({ laid: 'gravel' }), ground);
    expect(parts.length).toBe(2);
    expect(parts[0][parts[0].length - 1][0]).toBeCloseTo(2, 5); expect(parts[1][0][0]).toBeCloseTo(5, 5);
    expect(betweenStairs(trail({ laid: 'gravel' }), () => 0)).toEqual([pts]);
  });
  it('beds every tread clear of a side slope', () => {
    const side = (x: number, z: number) => x * 0.45 + z * 0.5, line: Pt[] = []; for (let x = 0; x <= 2.01; x += 0.2) line.push([x, 0]);
    for (const g of stairGeometry(line, side, 5)) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.max.y).toBeGreaterThan(side((b.min.x + b.max.x) / 2, 0.13)); }
  });
  it('drapes a ribbon over a bump between two far trail points', () => {
    const bump = (x: number) => 0.2 * Math.exp(-((x - 1) ** 2) / 0.1), line: Pt[] = [[0, 0], [2, 0]];
    const p = laidRibbon(line, bump, 0.2, 0.016)!.getAttribute('position');
    const xs: Array<[number, number]> = []; for (let i = 1; i < p.count; i += 3) xs.push([p.getX(i), p.getY(i)]);
    for (let i = 1; i < xs.length; i++) for (const f of [0.25, 0.5, 0.75]) { const x = xs[i - 1][0] + (xs[i][0] - xs[i - 1][0]) * f; expect(xs[i - 1][1] + (xs[i][1] - xs[i - 1][1]) * f).toBeGreaterThan(bump(x)); }
    expect(laidRibbon(line, () => 0, 0.2, 0.016)!.getAttribute('position').count).toBe(6);   // flat ground: no extra points
  });
  it('draws no faint desire line up a face steeper than 0.85, and keeps it on easy ground', () => {
    const steep = (x: number) => x * 1.2, easy = (x: number) => x * 0.2;
    const t = trail({ worn: 'desire', wear: 0.3 });
    expect(trailWear(t, steep).every(w => w === 0)).toBe(true);
    expect(trailWear(t, easy).every(w => w === 0.3)).toBe(true);
    expect(trailWear(trail({}), steep).every(w => w === 0.7)).toBe(true);   // a bare track keeps its ribbon (and gets its stair)
  });
});
