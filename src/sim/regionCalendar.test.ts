import { describe, expect, it } from 'vitest';
import { plantingGuide, REGION_FAILS } from './regionCalendar';
import { REGIONS, REGION_IDS } from './regions';
import { newGame } from './state';

const gameIn = (region: string) => { const g = newGame(7); g.site = { ...g.site, region: region as never }; return g; };

describe('planting guide', () => {
  it('has fail notes for every region', () => {
    for (const id of REGION_IDS) expect(REGION_FAILS[id].length).toBeGreaterThanOrEqual(2);
  });
  for (const id of REGION_IDS) {
    it(`${id}: windows sit inside the year and agree with the frost dates`, () => {
      const g = gameIn(id), gd = plantingGuide(g);
      expect(gd.frostFree).toBe(REGIONS[id].frost[1] - REGIONS[id].frost[0]);
      for (const w of gd.windows) {
        expect(w.from).toBeGreaterThanOrEqual(1); expect(w.from).toBeLessThanOrEqual(365);
        expect(w.to).toBeGreaterThanOrEqual(1); expect(w.to).toBeLessThanOrEqual(365);
        expect(w.note.length).toBeGreaterThan(10);
      }
      const beans = gd.windows.find(w => w.id === 'beans')!;
      expect(beans.from).toBeGreaterThan(gd.lastFrost);
      expect(gd.markers.find(m => m.id === 'last_frost')!.doy).toBe(gd.lastFrost);
    });
  }
  it('regions differ: the desert plants potatoes earlier than the north woods and has a hot-summer warning', () => {
    const d = plantingGuide(gameIn('desert')), n = plantingGuide(gameIn('north_woods'));
    expect(d.windows.find(w => w.id === 'potatoes')!.from).toBeLessThan(n.windows.find(w => w.id === 'potatoes')!.from);
    expect(d.fails.some(f => /hot/i.test(f))).toBe(true);
    expect(n.fails.some(f => /frost-free days/.test(f))).toBe(true);
  });
});
