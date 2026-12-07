import { describe, expect, it } from 'vitest';
import { debrisAt } from './FloodPlane';

describe('flood debris', () => {
  it('drifts downstream, wraps, and stays in the flooded band', () => {
    for (let i = 0; i < 16; i++) {
      const a = debrisAt(i, 16, 0), b = debrisAt(i, 16, 20);
      expect(a.along).toBeGreaterThanOrEqual(0); expect(a.along).toBeLessThan(1);
      expect(Math.abs(a.lateral)).toBeLessThanOrEqual(1);
      expect(Math.abs(b.bob)).toBeLessThan(0.02);
    }
    const x0 = debrisAt(3, 16, 0).along, x1 = debrisAt(3, 16, 5).along;
    expect(((x1 - x0) + 1) % 1).toBeGreaterThan(0);
  });
  it('spreads the logs along the whole creek', () => {
    const xs = Array.from({ length: 16 }, (_, i) => debrisAt(i, 16, 0).along).sort((p, q) => p - q);
    expect(xs[15] - xs[0]).toBeGreaterThan(0.6);
  });
});
