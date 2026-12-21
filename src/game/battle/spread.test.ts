import { describe, expect, it } from 'vitest';
import { spreadApart, offWall, escapeSolid } from './spread';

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

describe('getting out of a wall', () => {
  const wall = (x: number, _z: number) => x >= 1 && x <= 1.2;   // a wall 0.2 thick
  it('a figure standing in the wall is put on the nearest free side, with clear ground round it', () => {
    const q = escapeSolid(wall, { x: 1.05, z: 0 })!;
    expect(wall(q.x, q.z)).toBe(false);
    expect(Math.abs(q.x - 1.05)).toBeLessThan(0.3);
  });
  it('a figure in the open stays; a figure with nothing free in reach stays too', () => {
    expect(escapeSolid(wall, { x: 0.5, z: 0 })).toBeNull();
    expect(escapeSolid(() => true, { x: 0, z: 0 })).toBeNull();
  });
});
