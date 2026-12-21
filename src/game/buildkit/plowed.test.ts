import { describe, expect, it } from 'vitest';
import { PLOWED, SOIL_BASE, plowedLift } from './materials';

describe('plowed ground of an unplanted field or garden', () => {
  it('is much lighter than the dark garden loam, so it does not read as a black slab', () => {
    expect(plowedLift()).toBeGreaterThan(1.4);
    expect(SOIL_BASE[0]).toBeLessThan(PLOWED.base[0]);
  });
  it('has ridges lighter and furrows darker than the base, so rows show from above', () => {
    const l = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(l(PLOWED.ridge)).toBeGreaterThan(l(PLOWED.base));
    expect(l(PLOWED.furrow)).toBeLessThan(l(PLOWED.base));
    expect(l(PLOWED.ridge) - l(PLOWED.furrow)).toBeGreaterThan(40);
  });
});
