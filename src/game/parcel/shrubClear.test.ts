import { describe, expect, it } from 'vitest';
import { crownIndex, SHRUB_BODY, trunkIndex, trunkRadius } from './shrubClear';

describe('trunkIndex', () => {
  const clear = trunkIndex([{ x: 10, z: 10, scale: 1 }, { x: 2.1, z: -3.9, scale: 1.5 }]);
  it('rejects a shrub that would swallow a trunk', () => {
    expect(clear(10.2, 10, 1)).toBe(false);
    expect(clear(10, 10, 0.8)).toBe(false);
    expect(clear(2.1 + SHRUB_BODY, -3.9, 1)).toBe(false);   // across a cell border
  });
  it('accepts a shrub clear of the trunk', () => {
    expect(clear(10 + SHRUB_BODY + trunkRadius(1) + 0.02, 10, 1)).toBe(true);
    expect(clear(30, 30, 1.4)).toBe(true);
  });
  it('an empty plan clears everything', () => { expect(trunkIndex([])(0, 0, 2)).toBe(true); });
});

describe('crownIndex', () => {
  const under = crownIndex([{ x: 5, z: 5, kind: 'broadleaf', scale: 2, sx: 1 }, { x: -3, z: 8, kind: 'conifer', scale: 1, sx: 1 }]);
  it('is true under a crown and false outside it', () => {
    expect(under(5, 5)).toBe(true);
    expect(under(6.7, 5)).toBe(true);    // 0.9 * 2 = 1.8 u
    expect(under(7.0, 5)).toBe(false);
    expect(under(-3.7, 8)).toBe(true);   // across a cell border, conifer 0.78 u
    expect(under(-3.9, 8)).toBe(false);
  });
  it('an empty plan is never under a crown', () => { expect(crownIndex([])(0, 0)).toBe(false); });
});
