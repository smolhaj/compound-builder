/** The drive meets the county road (roadMouthA.test.ts): the gentler regions. */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { classicCases, listingCases, lotCases, mouthFaults } from './roadMouthCases';
import type { RegionId } from './regions';

describe('the mouth of the drive', () => {
  for (const r of ['desert', 'north_woods', 'plains', 'upper_midwest', 'hill_country'] as RegionId[]) it(r, { timeout: LONG_TEST_MS }, () => {
    expect([...classicCases(r), ...listingCases(r), ...lotCases(r)].flatMap(mouthFaults)).toEqual([]);
  });
});
