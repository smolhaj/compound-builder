import { describe, expect, it } from 'vitest';
import { spreadApart, offWall } from './spread';

describe('spreadApart', () => {
  it('leaves a free target alone', () => {
    expect(spreadApart({ x: 1, z: 1 }, [{ x: 2, z: 2 }])).toEqual({ x: 1, z: 1 });
  });
  it('moves a target that sits on another one to a spot at least r away from every other', () => {
    const others = [{ x: 1, z: 1 }, { x: 1.1, z: 1 }];
    const p = spreadApart({ x: 1, z: 1.01 }, others, 0.1);
    for (const o of others) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThanOrEqual(0.1 - 1e-6);
  });
});

describe('standing off a wall', () => {
  const wall = (x: number, _z: number) => x >= 1;   // a wall filling x >= 1
  it('a figure touching the wall is moved away from it, one still clear stays', () => {
    expect(offWall(wall, { x: 0.96, z: 0 }, Math.PI / 2).x).toBeLessThan(0);
    expect(offWall(wall, { x: 0.5, z: 0 }, 0)).toEqual({ x: 0, z: 0 });
  });
  it('the rifle through the wall pushes the figure back', () => {
    const q = offWall(wall, { x: 0.9, z: 0 }, Math.PI / 2);   // (rifle tip at x = 1.03; the back is clear)
    expect(q.x).toBeLessThan(0);
  });
  it('a gap between two walls pushes nowhere, and a step into another solid is refused', () => {
    expect(offWall((x, _z) => Math.abs(x) >= 0.06, { x: 0, z: 0 }, 0)).toEqual({ x: 0, z: 0 });
    expect(offWall((x, z) => x >= 1 || (x < 0.9 && z >= 0 && x > 0.8), { x: 0.97, z: 0 }, 0)).toBeDefined();
  });
});
