import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { creekDaily, riskLeft, waterMethod } from './waterTreat';
import { chain, purifyDay, sourceOf, supplyDays, tryMethod, waterPlanLines, waterReadout, WOOD_PP } from './purify';
import { jarCheck, jarFailRate, kitchenOf } from './kitchen';
import { pantryDay, WARM_AGING } from './pantry';
import { addFood } from './pantry';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';
import { waterDay } from './water';
import { dysenteryBase } from './medical';
import { putByDay } from './kitchen';
import { foodUnits } from './pantry';

const creek = (g: GameState) => { g.utilities.hauling = true; };
const day = (g: GameState, d: number) => { g.clock.t = d; };

describe('the boil-water default (Standard)', () => {
  it('Standard boils; Cozy and Hardcore keep the old rule until the player picks a method', () => {
    expect(waterMethod(newGame(1))).toBe('boil');
    const c = newGame(1); c.disaster.difficulty = 'cozy';
    expect(waterMethod(c)).toBe('auto');
    const h = newGame(1); h.disaster.difficulty = 'hardcore';
    expect(waterMethod(h)).toBe('auto');
    h.waterCare = { method: 'boil', day: -1, used: 'clean', cut: 0, risk: 0 };
    expect(waterMethod(h)).toBe('boil');
  });
  it('the old rule: no change in the daily chance (creek water, no fuel, filter or shed)', () => {
    const h = newGame(1); h.disaster.difficulty = 'hardcore'; creek(h);
    h.stock.firewood = 0; h.stock.water_filter = 0;
    expect(creekDaily(h)).toBe(0.006);
    h.stock.firewood = 1;
    expect(creekDaily(h)).toBe(0);
  });
  it('boiling creek water burns firewood by the head and takes out 97 % of the danger', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 2;
    const n = g.personState.length;
    expect(purifyDay(g)).toEqual([]);
    expect(g.waterCare!.used).toBe('boil');
    expect(g.waterCare!.cut).toBeCloseTo(0.97, 2);
    expect(g.stock.firewood).toBeCloseTo(2 - WOOD_PP * n, 5);
    expect(riskLeft(g)).toBeCloseTo(0.03, 2);
    expect(creekDaily(g)).toBeCloseTo(0.006 * 0.03, 6);
  });
  it('a clean drilled well costs nothing; a well near the privy and rain from a roof are boiled', () => {
    const g = newGame(1); g.stock.firewood = 2;
    g.structures.push({ id: 'w', kind: 'well_drilled', x: 0, z: 0, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    expect(sourceOf(g).kind).toBe('clean');
    purifyDay(g);
    expect(g.waterCare!.used).toBe('clean');
    expect(g.stock.firewood).toBe(2);
    const r = newGame(2); r.stock.firewood = 2;
    r.structures.push({ id: 'c', kind: 'cistern', x: 0, z: 0, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    expect(sourceOf(r).kind).toBe('rain');
    purifyDay(r);
    expect(r.waterCare!.used).toBe('boil');
    expect(r.stock.firewood).toBeLessThan(2);
  });
  it('with no fuel the family falls back to the filter, then bleach, and says so once', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 0; g.stock.water_filter = 1; g.stock.water_bleach = 1;
    const lines = purifyDay(g);
    expect(g.waterCare!.used).toBe('filter');
    expect(lines.join(' ')).toMatch(/boil it today \(no firewood\)/i);
    g.stock.water_filter = 0;
    day(g, 1); purifyDay(g);
    expect(g.waterCare!.used).toBe('bleach');
    expect(g.waterCare!.cut).toBeCloseTo(0.7, 2);   // cloudy creek water eats the dose
    expect(g.stock.water_bleach).toBeLessThan(1);
  });
  it('bleach is stronger on clear rain water than on the creek', () => {
    const g = newGame(1); g.stock.water_bleach = 1;
    expect(tryMethod(g, 'bleach', 4, false)!.eff).toBeCloseTo(0.85, 2);
    expect(tryMethod(g, 'bleach', 4, true)!.eff).toBeCloseTo(0.7, 2);
  });
  it('nothing to treat with: drinks it as it is, with a warning that names the fixes', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 0; g.stock.water_filter = 0; g.stock.water_bleach = 0;
    // winter: no sun
    g.clock.t = 0;
    const days = [0, 40, 80].map(d => { day(g, d); const l = purifyDay(g); return { l, used: g.waterCare!.used }; });
    expect(days.some(d => d.used === 'none')).toBe(true);
    const warn = days.flatMap(d => d.l).find(l => /drinking it as it is/.test(l));
    expect(warn).toMatch(/boil it, filter it or bleach it/);
    expect(waterReadout(g).tone).toMatch(/bad|warn/);
  });
  it('the player can turn it off, and then the chance is the source\'s', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 5;
    g.waterCare = { method: 'none', day: -1, used: 'clean', cut: 0, risk: 0 };
    purifyDay(g);
    expect(g.stock.firewood).toBe(5);
    expect(g.waterCare!.used).toBe('none');
    expect(creekDaily(g)).toBe(0.006);
    expect(chain('none')).toEqual([]);
  });
  it('a powered kitchen boils for free; sun works only on a clear day in the warm half of the year', () => {
    const g = newGame(3); g.waterCare = { method: 'sun', day: -1, used: 'clean', cut: 0, risk: 0 }; creek(g);
    g.stock.firewood = 0; g.stock.water_filter = 0; g.stock.water_bleach = 0;
    g.clock.t = 0;   // deep winter: no sun
    purifyDay(g);
    expect(g.waterCare!.used).toBe('none');
    let sunny = 0;
    for (let d = 150; d < 230; d++) { g.clock.t = d - 105; purifyDay(g); if (g.waterCare!.used === 'sun') sunny++; }
    expect(sunny).toBeGreaterThan(20);
  });
  it('creek water on Standard with boiling sickens far fewer than with no treatment (60 days, 30 seeds)', () => {
    const run = (method: 'boil' | 'none') => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const g = newGame(seed); creek(g); g.stock.firewood = 40;
        g.waterCare = { method, day: -1, used: 'clean', cut: 0, risk: 0 };
        for (let d = 0; d < 60; d++) { g.clock.t = d; creek(g); purifyDay(g); waterDay(g); }
        n += g.personState.filter(ps => ps.needs.hurt.some(h => h.what.startsWith('giardia'))).length;
      }
      return n;
    };
    const none = run('none'), boil = run('boil');
    expect(none).toBeGreaterThan(3);
    expect(boil).toBeLessThan(none / 4);
  });
  it('the readout and the plan say what is treated and how long the supply lasts', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 1;
    purifyDay(g);
    const lines = waterPlanLines(g).join(' ');
    expect(lines).toMatch(/Boiled|boiled/);
    expect(lines).toMatch(/Boil it: supplies for \d+ days/);
    expect(supplyDays(g, 'boil')).toBeGreaterThan(5);
    g.stock.firewood = 0.02;
    expect(waterPlanLines(g).join(' ')).toMatch(/less than a day|Fewer than two weeks/);
  });
});

describe('the jar check', () => {
  it('losses fall with the cook\'s level and never reach zero', () => {
    expect(jarFailRate(0)).toBeCloseTo(0.08, 3);
    expect(jarFailRate(3)).toBeCloseTo(0.05, 3);
    expect(jarFailRate(6)).toBeCloseTo(0.02, 3);
    expect(jarFailRate(10)).toBeCloseTo(0.015, 3);
  });
  it('a batch loses about the rate in jars, is logged, and the year\'s tally keeps count; Cozy skips it', () => {
    const g = newGame(5);
    let kept = 0, n = 0;
    for (let d = 0; d < 60; d++) { g.clock.t = d; kept += jarCheck(g, 2); n++; }
    const k = kitchenOf(g).jars!;
    expect(k.made).toBe(60 * 24);
    expect(k.lost / k.made).toBeGreaterThan(0.02);
    expect(k.lost / k.made).toBeLessThan(0.1);
    expect(kept / n).toBeLessThan(1);
    expect(g.log.some(l => /jars did not seal/.test(l.text))).toBe(true);
    const c = newGame(5); c.disaster.difficulty = 'cozy';
    expect(jarCheck(c, 2)).toBe(1);
  });
});

describe('warm-house spoilage', () => {
  it('a heat wave ages cool-kept food faster without a cellar, not with one; Cozy as before', () => {
    const age = (cellar: boolean, difficulty: 'standard' | 'cozy') => {
      const g = newGame(7); g.disaster.difficulty = difficulty;
      g.weather = { active: { kind: 'heat_wave', at: 0, until: 100 } } as never;
      if (cellar) g.structures.push({ id: 'rc', kind: 'root_cellar', x: 0, z: 0, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
      addFood(g, 'oil', 2);
      g.clock.t = 3;
      pantryDay(g, { rotate: false, mice: false });
      return g.pantry!.items.oil!.age;
    };
    expect(age(false, 'standard')).toBeGreaterThan(age(true, 'standard'));
    expect(age(false, 'standard')).toBeCloseTo(1 + 0.7 * WARM_AGING, 1);
    expect(age(false, 'cozy')).toBe(age(true, 'standard'));
  });
});

describe('save', () => {
  it('v137 saves step to the current version with the Standard default', () => {
    const g = newGame(1);
    const old = JSON.parse(JSON.stringify({ ...g, version: 137 }));
    delete old.waterCare;
    const m = migrate(old);
    expect(m.version).toBe(SAVE_VERSION);
    expect(waterMethod(m)).toBe('boil');
  });
});

describe('an old save with no difficulty is Standard (the rule everywhere else)', () => {
  it('boils by default, checks the jars and ages the pantry in a heat wave', () => {
    const g = newGame(5); delete (g.disaster as { difficulty?: string }).difficulty;
    expect(waterMethod(g)).toBe('boil');
    expect(jarCheck(g, 2)).toBeLessThanOrEqual(1);
    let lost = 0; for (let d = 0; d < 40; d++) { g.clock.t = d; if (jarCheck(g, 2) < 1) lost++; }
    expect(lost).toBeGreaterThan(0);
    g.weather = { active: { kind: 'heat_wave', at: 0, until: 100 } } as never;
    addFood(g, 'oil', 2); g.clock.t = 3;
    pantryDay(g, { rotate: false, mice: false });
    expect(g.pantry!.items.oil!.age).toBeGreaterThan(1.2);
  });
});

describe('Hardcore and Cozy skip the jar check; Standard canning keeps most of the batch', () => {
  it('Hardcore loses no jars', () => {
    const h = newGame(5); h.disaster.difficulty = 'hardcore';
    for (let d = 0; d < 40; d++) { h.clock.t = d; expect(jarCheck(h, 2)).toBe(1); }
    expect(kitchenOf(h).jars).toBeUndefined();
  });
  it('a pressure-canner day on Standard puts up most, not more, of what Cozy does', () => {
    const run = (difficulty: 'cozy' | 'standard') => {
      const g = newGame(1, 250); g.disaster.difficulty = difficulty; g.stock.canner = 1;
      g.structures.push({ id: 'h', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: -100 });
      g.disaster.tracks = { ...g.disaster.tracks, stores: 0 }; g.stock.fresh = 200; g.stock.lids = 24;
      putByDay(g, 8000, 1);
      return foodUnits(g, 'home_canned');
    };
    const cozy = run('cozy'), std = run('standard');
    expect(cozy).toBeCloseTo(1.7);
    expect(std).toBeLessThanOrEqual(cozy + 1e-9);
    expect(std).toBeGreaterThan(cozy * 0.7);
  });
});

describe('the estimate before the day runs is the same pick as the day', () => {
  const check = (g: GameState) => { const before = riskLeft(g); purifyDay(g); expect(before).toBeCloseTo(1 - g.waterCare!.cut, 6); return before; };
  it('a little firewood (under the old flat 0.05) still boils for a small family', () => {
    const g = newGame(1); creek(g); g.stock.firewood = WOOD_PP * g.personState.length + 0.001; g.stock.water_filter = 0;
    expect(riskLeft(g)).toBeCloseTo(0.03, 2);
    check(g);
  });
  it('reverse osmosis, a powered kitchen and the fall-back all agree', () => {
    const ro = newGame(1); creek(ro); ro.stock.firewood = 0; ro.stock.water_filter = 0; ro.stock.ro_system = 1;
    expect(check(ro)).toBeCloseTo(0.05, 2);
    const none = newGame(1); creek(none); none.stock.firewood = 0; none.stock.water_filter = 0; none.stock.ro_system = 0; none.stock.water_bleach = 0;
    check(none);
    const bl = newGame(1); creek(bl); bl.stock.firewood = 0; bl.stock.water_filter = 0; bl.stock.water_bleach = 5;
    expect(check(bl)).toBeCloseTo(0.3, 2);
  });
});

describe('dysentery chance', () => {
  it('keeps the no-soap floor when the creek water is boiled', () => {
    const g = newGame(1); creek(g); g.stock.firewood = 2; g.stock.hygiene = 0; g.disaster.tracks = { ...g.disaster.tracks, stores: 0 };
    purifyDay(g);
    expect(creekDaily(g)).toBeLessThan(0.0008);
    expect(dysenteryBase(g)).toBe(0.0008);
    g.stock.hygiene = 2;
    expect(dysenteryBase(g)).toBeCloseTo(creekDaily(g), 8);
  });
});
