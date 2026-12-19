import { describe, expect, it } from 'vitest';
import { drawerWidth } from './drawerRegistry';
import { bannerMaxWidth } from './BreakingBanner';

describe('breaking banner width', () => {
  it('never reaches under a right drawer at common desktop widths', () => {
    for (const vw of [1280, 1366, 1512, 1920]) {
      const half = bannerMaxWidth(vw) / 2;
      expect(vw / 2 + half).toBeLessThanOrEqual(vw - drawerWidth(vw) - 16);
    }
  });
  it('keeps a readable minimum', () => { expect(bannerMaxWidth(900)).toBeGreaterThanOrEqual(280); });
});
