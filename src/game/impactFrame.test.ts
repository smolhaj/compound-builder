import { describe, expect, it } from 'vitest';
import { IMPACT_MAX_R, IMPACT_MIN_R, impactBegins, impactFrame } from './impactFrame';

const camp = { x: 100, z: 100 };
describe('impactFrame', () => {
  it('centers on the house and stays inside the radius bounds, per kind', () => {
    for (const k of ['wildfire', 'nuclear', 'ash_winter', 'pandemic', 'mega_quake', 'grid_down', null] as const) {
      const f = impactFrame(k, [{ x: 102, z: 98 }], camp);
      expect(f.radius).toBeGreaterThanOrEqual(IMPACT_MIN_R);
      expect(f.radius).toBeLessThanOrEqual(IMPACT_MAX_R);
      expect(Math.hypot(f.x - 102, f.z - 98)).toBeLessThan(1);
    }
  });
  it('never goes wider than the cap for a spread-out place', () => {
    const spread = [{ x: 90, z: 90 }, { x: 112, z: 110 }, { x: 100, z: 104 }];
    expect(impactFrame('wildfire', spread, camp).radius).toBeLessThanOrEqual(IMPACT_MAX_R);
  });
  it('a fire frame looks lower than a pandemic frame (the tree line stays in view)', () => {
    expect(impactFrame('wildfire', [], camp).pitch).toBeLessThan(impactFrame('pandemic', [], camp).pitch);
  });
  it('fires only on the change into impact', () => {
    expect(impactBegins('warning', 'impact')).toBe(true);
    expect(impactBegins('peace', 'impact')).toBe(true);
    expect(impactBegins('impact', 'impact')).toBe(false);
    expect(impactBegins('survival', 'impact')).toBe(false);
    expect(impactBegins(null, 'impact')).toBe(false);
    expect(impactBegins('impact', 'survival')).toBe(false);
  });
});
