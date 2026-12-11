import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION } from './state';
import { CLASSIC } from './site';
import { WASTE, flushing, fouling, pantryPests, privySeep, setWastePlan, vermin, wasteDay, wasteDisease, wasteMorale, wasteOf, wasteReadout } from './wastePlan';
import { dysenteryBase } from './medical';
import { migrate } from './save/migrations';
import type { Difficulty } from './difficulty';

const fresh = (difficulty: Difficulty = 'standard') => newGame(3, 105, 2027, { site: { ...CLASSIC, region: 'mountain_west' }, difficulty, mode: 'scenario', peace: 'short', kind: 'grid_down' });
const days = (g: ReturnType<typeof fresh>, n: number) => {
  if (g.clock.t < g.disaster.hitAt) g.clock.t = g.disaster.hitAt; const out: string[] = []; for (let i = 0; i < n; i++) { g.clock.t += 1; out.push(...wasteDay(g)); } return out; };
const pipesOut = (g: ReturnType<typeof fresh>) => { g.utilities.hauling = true; g.structures = g.structures.filter(x => x.kind !== 'outhouse'); g.disaster.tracks.deliveries = 0.1; };
const privy = (g: ReturnType<typeof fresh>, n = 1) => { for (let i = 0; i < n; i++) g.structures.push({ ...g.structures[0], id: `px${i}`, kind: 'outhouse', unplaced: false, stage: 99, done: 1e9, hours: 1, finishedAt: 0 } as never); };

describe('toilet and trash plan (Standard only)', () => {
  it('does nothing while the flush works and the county takes the trash', () => {
    const g = fresh(); g.disaster.tracks.deliveries = 1;
    g.structures.push({ ...g.structures[0], id: 'sp', kind: 'septic', unplaced: false, stage: 99, done: 1e9, hours: 1, finishedAt: 0 } as never); g.utilities.report.waterL = 100;
    days(g, 60);
    expect(fouling(g)).toBe(0);
    expect(wasteReadout(g)!.level).toBe('ok');
  });
  it('Cozy and Hardcore never read or write it', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = fresh(d); pipesOut(g);
      expect(days(g, 40)).toEqual([]);
      expect(g.waste).toBeUndefined();
      expect(wasteDisease(g) + wasteMorale(g) + pantryPests(g)).toBe(0);
      expect(wasteReadout(g)).toBeNull();
      expect(privySeep(g)).toBe(1);
    }
  });
  it('a bucket-and-bags house with no privy warns in days, then costs disease, mood and pantry, with no hard fail', () => {
    const g = fresh(); pipesOut(g);
    expect(flushing(g)).toBe(false);
    const log = days(g, 14);
    expect(log.length).toBeGreaterThan(0);
    expect(log[0]).toMatch(/privy|toilet/i);
    expect(fouling(g)).toBeGreaterThan(WASTE.WARN);
    expect(wasteDisease(g)).toBeGreaterThan(0);
    expect(wasteDisease(g)).toBeLessThanOrEqual(WASTE.DISEASE);
    expect(dysenteryBase(g)).toBeGreaterThanOrEqual(wasteDisease(g));
    expect(wasteMorale(g)).toBeLessThan(0);
    expect(pantryPests(g)).toBeGreaterThan(0);
    days(g, 400);
    expect(fouling(g)).toBeLessThanOrEqual(1);
  });
  it('a privy for the house keeps the load level', () => {
    const g = fresh(); pipesOut(g); privy(g, 2);
    g.disaster.tracks.deliveries = 1;
    days(g, 200);
    expect(fouling(g)).toBeLessThan(WASTE.WARN);
  });
  it('it eases once the plan is fixed (the flush returns)', () => {
    const g = fresh(); pipesOut(g); days(g, 20);
    const bad = fouling(g); expect(bad).toBeGreaterThan(0.2);
    g.utilities.hauling = false; g.disaster.tracks.deliveries = 1;
    g.structures.push({ ...g.structures[0], id: 'sp', kind: 'septic', unplaced: false, stage: 99, done: 1e9, hours: 1, finishedAt: 0 } as never);
    g.utilities.report.waterL = 100; g.utilities.report.shortL = 0;
    days(g, 10);
    expect(fouling(g)).toBeLessThan(bad);
  });
  it('trash piles up when the county stops; the pit works in a wildfire, the barrel does not', () => {
    const g = fresh(); g.disaster.tracks.deliveries = 0.1; privy(g, 2);
    days(g, 30);
    const burn = wasteOf(g).trashLoad;
    const h = fresh(); h.disaster.tracks.deliveries = 0.1; privy(h, 2); setWastePlan(h, { trash: 'pit' });
    days(h, 30);
    expect(burn).toBeLessThan(wasteOf(h).trashLoad);
    expect(vermin(h)).toBeGreaterThan(0);
  });
  it('compost seals the well, uses cover, and works at half strength without it', () => {
    const g = fresh(); setWastePlan(g, { toilet: 'compost' });
    expect(privySeep(g)).toBe(WASTE.COMPOST_SEEP);
    pipesOut(g); privy(g, 2); g.stock.hay = 10; days(g, 5);
    expect(g.stock.hay).toBeLessThan(10);
    const bare = fresh(); setWastePlan(bare, { toilet: 'compost' }); pipesOut(bare); privy(bare, 2); bare.stock.hay = 0; days(bare, 30);
    const pit = fresh(); pipesOut(pit); privy(pit, 2); days(pit, 30);
    expect(fouling(bare)).toBeGreaterThan(fouling(pit));
  });
  it('an old save migrates from 153 to the current version with no waste state', () => {
    const g = fresh(); const raw = JSON.parse(JSON.stringify(g)); raw.version = 153; delete raw.waste;
    const m = migrate(raw);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.waste).toBeUndefined();
  });
});
