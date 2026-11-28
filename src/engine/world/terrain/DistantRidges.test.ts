import { describe, expect, it } from 'vitest';
import { CLEAR_FOG_DENSITY, extraRelief, fogExcess, ridgePlan, ringHaze, ringPoint, ridgeVeil } from './DistantRidges';

describe('DistantRidges', () => {
  it('walks the square ring at constant Chebyshev radius and closes', () => {
    for (let k = 0; k <= 40; k++) {
      const [x, z] = ringPoint(10, -20, 2070, k / 40 % 1);
      expect(Math.max(Math.abs(x - 10), Math.abs(z + 20))).toBeCloseTo(2070, 6);
    }
    const a = ringPoint(0, 0, 100, 0), b = ringPoint(0, 0, 100, 1 - 1e-9);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1e-3);
  });
  it('gets hazier ring by ring and cheaper with the tier; ranges differ by region', () => {
    expect(ringHaze(0, 3)).toBeLessThan(ringHaze(1, 3));
    expect(ringHaze(2, 3)).toBeLessThan(1);
    const t = (q: 'low' | 'medium' | 'high') => { const p = ridgePlan(q); return p.rings * p.seg * 2; };
    expect(t('low')).toBeLessThan(t('medium'));
    expect(t('high')).toBeLessThan(4000);
    expect(extraRelief('mountain')).toBeGreaterThan(extraRelief('plains') * 5);
  });
  it('only the weather\'s fog over the clear day\'s veils the ridges: a storm hides the rock, a clear day keeps the ranges', () => {
    expect(fogExcess(CLEAR_FOG_DENSITY)).toBe(0);
    expect(fogExcess(CLEAR_FOG_DENSITY * 0.4)).toBe(0);
    const storm = fogExcess(0.0027);
    // the nearest ring stands 2.1 km out: in a storm nothing of its own colour is left, on a clear day all of it is
    expect(ridgeVeil(storm, 2100)).toBeLessThan(0.01);
    expect(ridgeVeil(fogExcess(CLEAR_FOG_DENSITY), 2100)).toBe(1);
    // a faint haze leaves half the range visible
    expect(ridgeVeil(fogExcess(CLEAR_FOG_DENSITY * 1.02), 2100)).toBeGreaterThan(0.5);
  });
});
