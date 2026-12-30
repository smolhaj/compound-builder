/** The drive meets the county road, at one level, at a grade, with no bridge over the mouth (docs/DECISIONS.md, "Roads meet at the mouth"): the steep and wet regions. The rest are in roadMouthB.test.ts. */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { classicCases, listingCases, lotCases, mouthFaults } from './roadMouthCases';
import type { RegionId } from './regions';

describe('the mouth of the drive', () => {
  for (const r of ['appalachia', 'ozarks', 'pnw', 'mountain_west', 'new_england', 'rust_belt'] as RegionId[]) it(r, { timeout: LONG_TEST_MS }, () => {
    expect([...classicCases(r), ...listingCases(r), ...lotCases(r)].flatMap(mouthFaults)).toEqual([]);
  });
});
