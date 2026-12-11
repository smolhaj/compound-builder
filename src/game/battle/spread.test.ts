import { describe, expect, it } from 'vitest';
import { spreadApart } from './spread';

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
