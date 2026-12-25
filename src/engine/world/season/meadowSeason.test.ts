import { describe, expect, it } from 'vitest';
import { meadowShares, meadowTones, springFlush } from './meadowSeason';
import { CLIMATES, climateFor, overrideDay, seasonTargets } from './seasonState';
import type { RegionKind } from '../terrain/regionalLandscape';

// (terrain kind, climate) of the eleven playable regions
const REGIONS: Array<[RegionKind, string]> = [
  ['mountain', 'mountain_west'], ['drumlin', 'new_england'], ['sound', 'pacific_northwest'], ['appalachia', 'appalachia'], ['desert', 'desert_southwest'], ['north_woods', 'north_woods'],
  ['plains', 'great_plains'], ['upper_midwest', 'upper_midwest'], ['ozarks', 'ozarks'], ['hill_country', 'hill_country'], ['rust_belt', 'rust_belt'],
];
const at = (kind: RegionKind, clim: string, doy: number) => meadowShares(meadowTones(kind), seasonTargets(CLIMATES[clim], doy), CLIMATES[clim], doy);

describe('meadow through the year', () => {
  it('cures under turned woods in the cold-fall regions and is untouched in July', () => {
    for (const [k, c] of REGIONS.filter(([k]) => !['sound', 'desert', 'hill_country', 'mountain'].includes(k))) {
      expect(at(k, c, overrideDay('fall', climateFor(c))).straw, k).toBeGreaterThan(0.5);
      expect(at(k, c, 205).straw, k).toBe(0);
    }
    expect(at('sound', 'pacific_northwest', 296).straw).toBeLessThan(0.2);   // the fall rains keep the west side green
  });
  it('greens up in spring in every region, and never flushes while dormant', () => {
    for (const [k, c] of REGIONS) {
      const g = CLIMATES[c].greenUp;
      expect(at(k, c, g + 12).flush, k).toBeGreaterThan(0.15);
      expect(at(k, c, g + 12).straw, k).toBeLessThan(0.05);
      expect(at(k, c, 15).flush, k).toBe(0);
    }
  });
  it('keeps a clear step between the July and the October prairie', () => {
    const jul = at('plains', 'great_plains', 196), oct = at('plains', 'great_plains', 290);
    expect(jul.flush).toBeGreaterThan(0.3); expect(jul.straw).toBe(0);
    expect(oct.straw).toBeGreaterThan(0.6); expect(oct.flush).toBeLessThan(0.05);
  });
  it('stays in range and moves without jumps day to day', () => {
    for (const [k, c] of REGIONS) {
      let prev = at(k, c, 365);
      for (let d = 1; d <= 365; d++) {
        const s = at(k, c, d);
        for (const key of ['flush', 'straw'] as const) {
          expect(s[key]).toBeGreaterThanOrEqual(0); expect(s[key]).toBeLessThanOrEqual(1);
          expect(Math.abs(s[key] - prev[key]), `${k} ${key} day ${d}`).toBeLessThan(0.13);
        }
        prev = s;
      }
    }
    expect(springFlush({ greenUp: 100 }, 200)).toBe(0);
  });
});
