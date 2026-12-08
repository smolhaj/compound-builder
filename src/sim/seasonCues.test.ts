import { describe, expect, it } from 'vitest';
import { cuesOf, cueOn, seasonCueDay } from './seasonCues';
import { REGIONS, REGION_IDS } from './regions';
import { newGame } from './state';

describe('season cues', () => {
  for (const id of REGION_IDS) {
    it(`${id}: the cues tile the year in order`, () => {
      const r = REGIONS[id], all = cuesOf(r);
      for (let d = 1; d <= 365; d++) {
        const hits = all.filter(c => (c.from <= c.to ? d >= c.from && d <= c.to : d >= c.from || d <= c.to));
        expect(hits.length, `${id} day ${d}`).toBe(1);
      }
      expect(cueOn(r, r.frost[1] - 20).id).toBe('harvest');
      expect(cueOn(r, r.frost[0] + 20).id).toBe('planting');
    });
  }
  it('mud season only where it snows; logs once on the day it begins', () => {
    expect(cuesOf(REGIONS.hill_country)[0].label).toBe('Late winter');
    expect(cuesOf(REGIONS.new_england)[0].label).toBe('Mud season');
    const g = newGame(3), r = REGIONS[g.site.region], first = cuesOf(r)[4];
    g.clock.startDoy = first.from; g.clock.t = 0;
    expect(seasonCueDay(g)[0]).toMatch(/^Harvest light\./);
    g.clock.startDoy = first.from + 1;
    expect(seasonCueDay(g)).toEqual([]);
  });
});

import { harvestGlow } from './seasonCues';
describe('harvest light', () => {
  it('is zero in spring, full at harvest and eases out after the first frost', () => {
    const r = REGIONS.new_england, f = r.frost[1];
    expect(harvestGlow(r, r.frost[0])).toBe(0);
    expect(harvestGlow(r, f - 20)).toBe(1);
    expect(harvestGlow(r, f + 10)).toBeGreaterThan(0);
    expect(harvestGlow(r, f + 30)).toBe(0);
    let prev = 0; for (let d = f - 60; d < f + 30; d++) { const v = harvestGlow(r, d); expect(Math.abs(v - prev)).toBeLessThan(0.2); prev = v; }
  });
});
