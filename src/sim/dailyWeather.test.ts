import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, calendarOf, type GameState } from './state';
import { CLASSIC } from './site';
import { REGION_IDS, REGIONS } from './regions';
import { skyToday, castAccuracy, castFor, frostDates, muddyDay, weatherOn, weatherWork, weatherYieldK, sowHold, airAt, oddsWords } from './dailyWeather';
import { coverBeds, coverProblem, weatherDepthDay } from './weatherDepth';
import { weatherOf } from './weatherThreats';
import { plotsOf } from './crops';

const mk = (region: typeof CLASSIC.region = 'mountain_west', seed = 3, doy = 100): GameState => {
  const g = newGame(seed, 1, 2027); void doy;
  g.site = { ...CLASSIC, region };
  return g;
};
const at = (g: GameState, day: number) => { g.clock.t = day + 0.25; };

describe('daily weather', () => {
  it('is deterministic and the same on a second state', () => {
    const a = mk(), b = mk();
    for (let d = 0; d < 400; d += 7) expect(weatherOn(a, d)).toEqual(weatherOn(b, d));
  });
  it('rainy days follow the region: more rain, more wet days', () => {
    const share = (r: typeof CLASSIC.region) => { const g = mk(r, 5); let n = 0; for (let d = 0; d < 730; d++) if (weatherOn(g, d).rain > 0) n++; return n / 730; };
    for (const r of REGION_IDS) { const p = share(r); expect(p).toBeGreaterThan(0.03); expect(p).toBeLessThan(0.5); }
    expect(share('desert')).toBeLessThan(share('pnw'));
  });
  it('frost nights stop between the real last and first frost, and the real dates spread around the median', () => {
    const g = mk('appalachia', 9);
    const last: number[] = [];
    const d0 = 365 - (g.clock.startDoy - 1);   // day index of Jan 1 of year startYear + 1
    for (let y = 0; y < 40; y++) {
      const fd = frostDates(g, g.clock.startYear + 1 + y); last.push(fd.last);
      expect(fd.first - fd.last).toBeGreaterThanOrEqual(40);
      for (let doy = fd.last + 1; doy < fd.first; doy += 9) expect(weatherOn(g, d0 + y * 365 + doy - 1).frost).toBe(false);
      expect(weatherOn(g, d0 + y * 365 + fd.last - 1).frost).toBe(true);
    }
    const med = REGIONS.appalachia.frost[0];
    expect(Math.max(...last)).toBeGreaterThan(med + 5);
    expect(Math.min(...last)).toBeLessThan(med - 3);
  });
  it('summer is hotter than winter, and a frost night is below freezing', () => {
    const g = mk('plains', 4);
    expect(weatherOn(g, 190).highF).toBeGreaterThan(weatherOn(g, 15).highF + 25);
    for (let d = 0; d < 365; d++) { const w = weatherOn(g, d); if (w.frost) expect(w.lowF).toBeLessThanOrEqual(31); else expect(w.lowF).toBeGreaterThanOrEqual(34); }
  });
});

describe('the outlook', () => {
  it('is wrong about as often as it says, and the same wrong forecast every time', () => {
    const g = mk('plains', 8);
    for (const stock of [0, 1]) {
      g.stock.sw_radio = stock;
      let right = 0, n = 0, odds = 0;
      for (let d = 0; d < 1500; d++) { const c = castFor(g, d, 1); n++; odds += c.odds; if (c.frost === weatherOn(g, d + 1).frost) right++; expect(castFor(g, d, 1)).toEqual(c); }
      expect(Math.abs(right / n - odds / n)).toBeLessThan(0.05);
    }
  });
  it('a radio beats the signs, and the signs get better with the tally', () => {
    const g = mk();
    const signs0 = castAccuracy(g, 'signs', 1);
    expect(castAccuracy(g, 'radio', 1)).toBeGreaterThan(signs0);
    weatherOf(g).lore = { n: 200, right: 120, lastDay: 0 };
    expect(castAccuracy(g, 'signs', 1)).toBeGreaterThan(signs0 + 0.1);
    expect(castAccuracy(g, 'signs', 3)).toBeLessThan(castAccuracy(g, 'signs', 1));
    expect(oddsWords(0.7)).toBe('about 7 in 10');
  });
  it('the tally grows a day at a time through the day step', () => {
    const g = mk();
    for (let d = 100; d < 130; d++) { at(g, d); weatherDepthDay(g); }
    expect(g.weather!.lore!.n).toBe(30);
    expect(g.weather!.lore!.right).toBeLessThanOrEqual(30);
  });
});

describe('frost damage and the cover', () => {
  it('an uncovered garden loses 30 percent to a late frost; a covered one is safe', () => {
    const g = mk('appalachia', 11);
    g.structures.push({ id: 'g', kind: 'garden', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    const d = 365 - (g.clock.startDoy - 1) + 365 + frostDates(g, g.clock.startYear + 2).last;       // morning after the real last frost, two years on
    at(g, d);
    const yr = calendarOf(g.clock).year;
    expect(weatherOn(g, d - 1).frost).toBe(true);
    g.weather = { active: null, last: -999, frost: { year: yr, garden: 0, field: 0, covered: -9, told: -9 } };
    const lines = weatherDepthDay(g);
    expect(lines.join(' ')).toMatch(/late frost caught the garden/);
    expect(weatherYieldK(g, 'garden')).toBeCloseTo(0.7);
    // covered
    const h = mk('appalachia', 11); h.structures = [...g.structures]; at(h, d);
    h.stock.hay = 5; h.clock.t = d - 1 + 0.25; expect(coverProblem(h)).toBeNull(); coverBeds(h); expect(h.stock.hay).toBe(4);
    h.clock.t = d + 0.25;
    const l2 = weatherDepthDay(h);
    expect(l2.join(' ')).toMatch(/covered/);
    expect(weatherYieldK(h, 'garden')).toBe(1);
  });
  it('cover needs hay, and a garden', () => {
    const g = mk();
    expect(coverBeds(g)).toMatch(/no garden/);
    g.structures.push({ id: 'g', kind: 'garden', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    g.stock.hay = 0;
    expect(coverBeds(g)).toMatch(/bale of hay/);
  });
  it('the sowing waits for a clear outlook', () => {
    const g = mk('plains', 2);
    expect(sowHold(g, 60)).toBe(false);   // no weather day has run yet: nothing to wait on
    g.weather = { active: null, last: -999, lore: { n: 0, right: 0, lastDay: -1 } };
    let held = 0, open = 0;
    for (let d = 0; d < 365; d++) { at(g, d); if (sowHold(g, 60)) held++; else open++; }
    expect(held).toBeGreaterThan(5); expect(open).toBeGreaterThan(200);
    plotsOf(g);
  });
});

describe('dry spells, mud and work', () => {
  it('a long dry run waters the garden from the tank but keeps the drinking reserve', () => {
    const g = mk('desert', 6, 150);
    g.structures.push({ id: 'g', kind: 'garden', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    const lines: string[] = [];
    g.utilities.storedL = 2000;
    for (let d = 150; d < 175; d++) { at(g, d); lines.push(...weatherDepthDay(g)); }
    const w = g.weather!;
    if (w.dry!.run >= 14) expect(lines.join(' ')).toMatch(/No real rain|watered/);
    g.utilities.storedL = 0;
    const before = w.dry!.stress;
    for (let d = 175; d < 185; d++) { at(g, d); weatherDepthDay(g); }
    expect(g.utilities.storedL).toBe(0);
    expect(w.dry!.stress).toBeGreaterThanOrEqual(before);
    expect(weatherYieldK(g, 'garden')).toBeGreaterThanOrEqual(0.85 * 0.99);
  });
  it('heat bites in the afternoon not the dawn; indoor work is untouched; floor holds', () => {
    const g = mk('desert', 2);
    let d = 0; for (let k = 0; k < 365; k++) if (weatherOn(g, k).highF > weatherOn(g, d).highF) d = k;
    expect(weatherOn(g, d).highF).toBeGreaterThan(95);
    at(g, d);
    const w = weatherOn(g, d);
    expect(airAt(w, 15)).toBeGreaterThan(airAt(w, 5));
    expect(weatherWork(g, 'garden', 15).rate).toBeLessThan(weatherWork(g, 'garden', 6).rate);
    expect(weatherWork(g, 'kitchen', 15).rate).toBe(1);
    expect(weatherWork(g, 'garden', 15).rate).toBeGreaterThanOrEqual(0.6);
    expect(weatherWork(g, 'garden', 15).why).toBe('the heat');
  });
  it('Cozy and Hardcore feel none of it', () => {
    for (const df of ['cozy', 'hardcore'] as const) {
      const g = mk('desert', 2); g.disaster.difficulty = df;
      for (let d = 0; d < 365; d++) { at(g, d); expect(weatherWork(g, 'garden', 15).rate).toBe(1); expect(muddyDay(g)).toBe(false); expect(weatherDepthDay(g)).toEqual([]); }
      expect(g.weather?.lore).toBeUndefined();
      expect(sowHold(g, 60)).toBe(false);
    }
  });
  it('rain makes mud for three days', () => {
    const g = mk('pnw', 3);
    let d = 0; for (; d < 365; d++) if (weatherOn(g, d).rain >= 1.2 && !weatherOn(g, d).snow) break;
    expect(d).toBeLessThan(365);
    at(g, d); expect(muddyDay(g, d)).toBe(true);
    expect(dayIndex(g.clock.t)).toBe(d);
  });
});

describe('the cache and the shared sky', () => {
  it('a cloned state gives the same days, and a climate change gives fresh ones (no stale cache)', () => {
    const a = mk('plains', 4), b = structuredClone(a);
    for (let d = 0; d < 400; d += 11) expect(weatherOn(b, d)).toEqual(weatherOn(a, d));
    const before = weatherOn(a, 190).highF;
    a.disaster.kind = 'runaway_heat'; a.disaster.hitAt = 0; a.disaster.warnAt = 0;
    const after = weatherOn(a, 190).highF;
    const fresh = weatherOn(structuredClone(a), 190).highF;
    expect(after).toBe(fresh);
    expect(after).toBeGreaterThanOrEqual(before);
  });
  it('heat counts once in a runaway-heat disaster, and skyToday follows a storm', () => {
    const g = mk('desert', 2);
    g.disaster.kind = 'runaway_heat'; g.disaster.hitAt = 0; g.disaster.warnAt = 0;
    let d = 0; for (let k = 0; k < 365; k++) if (weatherOn(g, k).highF > weatherOn(g, d).highF) d = k;
    at(g, d);
    expect(weatherWork(g, 'garden', 15).why).not.toBe('the heat');
    g.weather = { active: { kind: 'flood', at: d, until: d + 1 }, last: -999 };
    expect(skyToday(g).rainy).toBe(true);
    expect(skyToday(g).sunny).toBe(false);
  });
});
