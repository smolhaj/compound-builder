import { describe, expect, it } from 'vitest';
import { settleEnd } from './pathNet';
import { findCells } from '../../sim/pathRoute';

describe('a walk end on blocked ground (a tower on the wall line)', () => {
  const wall = (_x: number, z: number) => Math.abs(z - 5) < 0.23;       // a wall along z = 5, padded
  it('moves a door spot out of the wall to the open ground nearest the other end', () => {
    const p = settleEnd([3, 5.05], [3, 0], wall);
    expect(wall(p[0], p[1])).toBe(false);
    expect(p[1]).toBeLessThan(5);                                      // the near side, not across the wall
  });
  it('leaves a free end alone', () => { expect(settleEnd([3, 2], [3, 0], wall)).toEqual([3, 2]); });
  it('never routes through wall ground in the free cells next to an end', () => {
    const solid = (_x: number, z: number) => Math.abs(z - 5) < 0.23;
    const cells = findCells([3, 5.0], [3, 2], { blocked: solid, solid, margin: 2 })!;
    expect(cells).not.toBeNull();
    expect(cells.slice(1).some(c => solid(c[0], c[1]))).toBe(false);   // it steps out of the band at once and stays out
  });
});
