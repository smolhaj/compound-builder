import { describe, it, expect } from 'vitest';
import { parkClear, truckHits } from './DeliveryTruck';
import type { Wp } from './paths/linkRoute';

describe('the parked delivery truck stays clear of buildings', () => {
  const porch = (x: number, z: number) => x > 8 && x < 14 && z > -3 && z < 3;     // a house with its porch, the drive running in from the west
  const route: Wp[] = [[0, 0], [4, 0], [7.9, 0]] as unknown as Wp[];
  it('an end that puts the nose on the porch is pulled back', () => {
    expect(truckHits(route, porch)).toBe(true);
    const r = parkClear(route, porch);
    expect(truckHits(r, porch)).toBe(false);
    const e = r[r.length - 1];
    expect(e[0]).toBeLessThan(7.9);
    expect(e[0]).toBeGreaterThan(5);
  });
  it('a clear end stays where it is', () => {
    const r = parkClear(route, () => false);
    expect(r[r.length - 1][0]).toBeCloseTo(7.9);
  });
});
