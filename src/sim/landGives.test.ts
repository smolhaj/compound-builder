import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC, type Site } from './site';
import { aquiferDay, aquiferK, addPressure, abundanceCap, forageDay, landDepthOn, pickedLeft, recoveryK, springK, yearWet, FORAGE_RICH } from './landGives';
import { landGives } from './landReadout';
import { wildDay } from './wildfood';
import { wellYield } from './effects';
import type { RegionId } from './regions';

const mk = (region: RegionId = 'appalachia', doy = 285, diff: 'cozy' | 'standard' | 'hardcore' = 'standard', hunter = 4): GameState => {
  const site: Site = { ...CLASSIC, region, timber: 1.2 };
  const g = newGame(11, doy, 2027, { site, difficulty: diff });
  for (const p of g.people) p.skills.hunter = hunter;
  g.daily!.tally = { today: {}, yesterday: { hunt: 12 }, dusk: [] };
  return g;
};
const days = (g: GameState, n: number, f: (g: GameState) => void) => { const t0 = g.clock.t; for (let d = 0; d < n; d++) { g.clock.t = t0 + d; f(g); } };

describe('foraging by region and season', () => {
  it('nuts in a hickory region in the fall beat the desert, and depletion shows', () => {
    const a = mk('appalachia'), d = mk('desert');
    let na = 0, nd = 0;
    days(a, 30, g => { na += forageDay(g, 12).dry; }); days(d, 30, g => { nd += forageDay(g, 12).dry; });
    expect(na).toBeGreaterThan(nd * 1.2);
    expect(pickedLeft(a, 'nuts')).toBeLessThan(1);
    expect(FORAGE_RICH.appalachia[2]).toBeGreaterThan(FORAGE_RICH.mountain_west[2]);
  });
  it('picked-over bars refill out of season', () => {
    const g = mk('appalachia', 285);
    days(g, 40, x => forageDay(x, 12));
    const low = pickedLeft(g, 'nuts');
    g.clock.t += 120;
    days(g, 60, x => forageDay(x, 0));
    expect(pickedLeft(g, 'nuts')).toBeGreaterThan(low);
  });
  it('nothing in winter, and no hunt hours means no foraging', () => {
    const w = mk('appalachia', 20); expect(forageDay(w, 12)).toEqual({ fresh: 0, dry: 0 });
    const g = mk('appalachia', 285); expect(forageDay(g, 0)).toEqual({ fresh: 0, dry: 0 });
  });
  it('mushrooms: poisonings fall with skill; a family at Hunter 0 skips them unless hungry', () => {
    const run = (skill: number, hungry: boolean) => { const g = mk('pnw', 270, 'standard', skill); g.disaster.tracks.stores = hungry ? 0.2 : 1; g.stock.fresh = 5; const t00 = g.clock.t; let n = 0; for (let y = 0; y < 30; y++) { g.seed = 100 + y; g.clock.t = t00; days(g, 35, x => forageDay(x, 14)); n += g.wild.poisoned ?? 0; g.wild.poisoned = 0; } return n; };
    expect(run(0, false)).toBe(0);
    const p0 = run(0, true), p4 = run(4, false);
    expect(p0).toBeGreaterThan(p4);
    expect(p0).toBeGreaterThan(0);
  });
});

describe('overhunting memory', () => {
  it('kills raise pressure; it caps the woods and slows the refill, and years of rest clear it', () => {
    const g = mk();
    expect(abundanceCap(g)).toBe(1);
    for (let i = 0; i < 30; i++) addPressure(g, 0.3);
    expect(g.wild.pressure).toBeGreaterThan(0.8);
    expect(abundanceCap(g)).toBeLessThan(0.7);
    expect(recoveryK(g)).toBeLessThan(0.5);
    g.disaster.tracks.stores = 1;
    days(g, 365 * 9, x => wildDay(x, true));
    expect(g.wild.pressure!).toBeLessThan(0.05);
  });
});

describe('water by terrain', () => {
  it('years are seeded; dry runs draw the aquifer down, shallow wells feel it most', () => {
    const g = mk(); expect(yearWet(g, 2030)).toBe(yearWet(g, 2030));
    const shallow = mk('appalachia'); shallow.site = { ...shallow.site, gwDepth: 8 };
    const deep = mk('appalachia'); deep.site = { ...deep.site, gwDepth: 80 };
    for (const s of [shallow, deep]) { s.wild.aquifer = 1; for (let i = 0; i < 400; i++) { s.wild.aquifer = Math.max(0.55, s.wild.aquifer - 0.0012 * (s.site.gwDepth < 20 ? 1 : 0.4)); } }
    expect(aquiferK(shallow, 'well_hand')).toBeLessThan(aquiferK(deep, 'well_drilled'));
    expect(aquiferK(deep, 'well_drilled')).toBeGreaterThan(0.85);
    shallow.wild.aquifer = 0.58;
    expect(aquiferK(shallow, 'well_hand')).toBe(0);
    expect(wellYield(shallow, 'well_hand')).toBe(0);
  });
  it('the table moves with the year and stays in bounds', () => {
    const g = mk(); let lo = 1, hi = 0;
    days(g, 365 * 12, x => { aquiferDay(x); lo = Math.min(lo, x.wild.aquifer!); hi = Math.max(hi, x.wild.aquifer!); });
    expect(lo).toBeGreaterThanOrEqual(0.55); expect(hi).toBeLessThanOrEqual(1); expect(lo).toBeLessThan(1);
  });
  it('a spring box adds flow and the melt peaks in snow country', () => {
    const g = mk('mountain_west', 120); const open = springK(g); g.stock.spring_box = 1;
    expect(springK(g)).toBeCloseTo(open * 1.25, 5);
    expect(open).toBeGreaterThan(1.2);
    const dry = mk('mountain_west', 230); expect(springK(dry)).toBeLessThan(0.8);
  });
});

describe('Cozy and Hardcore are left alone', () => {
  for (const diff of ['cozy', 'hardcore'] as const) it(`${diff}: no new hook touches the state`, () => {
    const g = mk('appalachia', 285, diff);
    expect(landDepthOn(g)).toBe(false);
    g.stock.trap_line = 2; g.stock.spring_box = 1; g.disaster.tracks.stores = 0.2;
    days(g, 200, x => wildDay(x, true));
    expect(g.wild.pressure).toBeUndefined(); expect(g.wild.forage).toBeUndefined(); expect(g.wild.aquifer).toBeUndefined(); expect(g.wild.poisoned).toBeUndefined();
    expect(springK(g)).toBe(1); expect(aquiferK(g, 'well_hand')).toBe(1);
  });
});

describe('the Land readout', () => {
  it('reads in U.S. units with the priced choices', () => {
    for (const r of ['appalachia', 'desert', 'mountain_west', 'pnw', 'plains'] as RegionId[]) {
      const g = mk(r, 200); g.site = { ...g.site, spring: true };
      const t = landGives(g), all = [...t.game, ...t.forage, ...t.water].map(x => `${x.label} ${x.value}`).join('\n') + t.choices.map(c => c.note).join('\n');
      expect(t.on).toBe(true);
      expect(t.choices.some(c => c.label === 'Spring box')).toBe(true);
      expect(all).not.toMatch(/\b(liters?|meters?|km|kg|°C|mm)\b/i);
      expect(all).toMatch(/gal/);
    }
  });
});
