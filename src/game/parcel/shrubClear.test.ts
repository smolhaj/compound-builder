import { describe, expect, it } from 'vitest';
import { SHRUB_BODY, trunkIndex, trunkRadius } from './shrubClear';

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
