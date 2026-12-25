import { describe, expect, it } from 'vitest';
import { containerWear, fenceLean, leanAt, NO_WEAR, overgrowth, packWear, structureAge, unpackWear, wearFor, wetnessOf } from './aging';
import { FIRE_EMBERS, asleepByHome, awakeAtHome, awakeByHome, firePitLit, flashlightCarriers, emptyHomeLamp, generatorRunning, windowLight, type NightPerson } from './nightLife';
import { driftDepth, frostAt, springFrostK, mudSeason, sideFor, troughIce } from './seasonCover';

describe('aging', () => {
  it('new is un-aged, and every channel only grows with years', () => {
    expect(wearFor(0, 0.5)).toEqual({ ...NO_WEAR });
    let prev = wearFor(0, 0.5);
    for (let y = 1; y <= 40; y++) {
      const w = wearFor(y, 0.5);
      for (const k of ['rust', 'gray', 'peel', 'moss', 'grime'] as const) expect(w[k]).toBeGreaterThanOrEqual(prev[k]);
      prev = w;
    }
  });
  it('wood grays within a few years; a galvanized roof holds for years, then rusts', () => {
    expect(wearFor(3, 0.1).gray).toBeGreaterThan(0.6);
    expect(wearFor(5, 0.1).rust).toBe(0);
    expect(wearFor(15, 0.1).rust).toBeGreaterThan(0.25);
    expect(containerWear(5, 0.1).rust).toBeGreaterThan(wearFor(5, 0.1).rust);
  });
  it('moss needs a wet region', () => {
    expect(wearFor(20, wetnessOf(400)).moss).toBeLessThan(0.15);
    expect(wearFor(20, wetnessOf(1500)).moss).toBeGreaterThan(0.8);
  });
  it('a repair shows fresh boards that weather back in', () => {
    expect(wearFor(10, 0.2, 0).patch).toBeCloseTo(0.4);
    expect(wearFor(10, 0.2, 6).patch).toBeLessThan(0.05);
    expect(wearFor(10, 0.2).patch).toBe(0);
  });
  it('age counts the years before the family came for what came with the land, and a worn roof', () => {
    expect(structureAge({ finishedAt: null, t: 900, nowYear: 2030, startYear: 2027 })).toBe(0);
    expect(structureAge({ finishedAt: 0, t: 365 * 15, nowYear: 2042, startYear: 2027 })).toBeCloseTo(15);
    expect(structureAge({ finishedAt: 0, t: 0, pre: true, builtYear: 1962, nowYear: 2027, startYear: 2027 })).toBe(65);
    expect(structureAge({ finishedAt: 0, t: 0, nowYear: 2027, startYear: 2027, condition: 'poor' })).toBe(16);
  });
  it('packs and unpacks losslessly enough, and an un-aged mesh is the GL default (0, 0, 0, 1)', () => {
    expect(packWear(NO_WEAR, 'wood')).toEqual([0, 0, 0, 1]);
    expect(packWear(wearFor(30, 1), null)).toEqual([0, 0, 0, 1]);
    const w = { rust: 0.62, gray: 0.8, peel: 0.3, moss: 0.45, patch: 0.3, grime: 0.5 };
    const u = unpackWear(packWear(w, 'container'));
    expect(u.rust).toBeCloseTo(0.62, 5); expect(u.grime).toBeCloseTo(0.5, 5); expect(u.peel).toBeCloseTo(0.3, 5);
    expect(u.patch).toBeCloseTo(0.3, 5); expect(u.moss).toBe(0);
    expect(unpackWear(packWear(w, 'roof')).moss).toBeCloseTo(0.45, 5);
    // wood doesn't rust; metal doesn't gray
    expect(unpackWear(packWear(w, 'wood')).rust).toBe(0);
    expect(packWear(w, 'metal')[1]).toBe(0);
    // full rust survives the grime packing
    expect(unpackWear(packWear({ ...w, rust: 1, grime: 1 }, 'metal')).rust).toBeCloseTo(1, 5);
  });
  it('fields go to weeds in a summer and to saplings in a few years', () => {
    expect(overgrowth(0)).toEqual({ weeds: 0, saplings: 0 });
    expect(overgrowth(120).weeds).toBe(1);
    expect(overgrowth(120).saplings).toBe(0);
    expect(overgrowth(365 * 7).saplings).toBe(1);
  });
  it('old fence posts lean a few degrees, never fall flat', () => {
    expect(leanAt(3, 4, 1, 0)).toEqual({ dx: 0, dz: 0, sag: 0 });
    const k = fenceLean(40);
    expect(k).toBe(1);
    let max = 0;
    for (let x = 0; x < 30; x += 0.37) { const l = leanAt(x, x * 0.3, 5, k); max = Math.max(max, Math.hypot(l.dx, l.dz)); }
    expect(max).toBeGreaterThan(0.05);
    expect(max).toBeLessThan(0.33);
  });
});

const P = (id: string, task: string, kid = false, gone = false): NightPerson => ({ id, task, kid, gone });

describe('night life', () => {
  const base = { hour: 21, night: 1, home: true, awake: 2, powered: false, blackout: false, watch: false };
  it('nobody lights a lamp by day', () => {
    expect(windowLight({ ...base, night: 0 }).kind).toBe('off');
  });
  it('oil lamps without power, electric light with it', () => {
    expect(windowLight(base).kind).toBe('oil');
    expect(windowLight({ ...base, powered: true }).kind).toBe('electric');
  });
  it('a dark house when everyone is asleep or away; a low lamp for the watch', () => {
    expect(windowLight({ ...base, awake: 0 }).kind).toBe('off');
    expect(windowLight({ ...base, hour: 2, awake: 0, watch: true })).toEqual({ kind: 'oil', room: 0.25 });
  });
  it('in ordinary times a home with people asleep keeps one lamp low; not by day, under blackout or when the lights are out', () => {
    const s = { ...base, hour: 2, awake: 0, asleep: 3 };
    expect(windowLight(s)).toEqual({ kind: 'dim', room: 0.06 });
    for (const off of [{ night: 0 }, { blackout: true }, { dark: true }, { home: false }, { asleep: 0 }]) expect(windowLight({ ...s, ...off }).kind).toBe('off');
    expect([...asleepByHome([P('a', 'sleep'), P('b', 'sleep', false, true), P('c', 'leisure'), P('d', 'sleep')], id => (id === 'd' ? null : 'h'))]).toEqual([['h', 1]]);
  });
  it('a furnished empty home keeps a faint lamp in the evening by schedule, never unfurnished, by day, late or under blackout', () => {
    const e = { ...base, awake: 0, furnished: true, seed: 0.1 };
    expect(windowLight(e)).toEqual({ kind: 'dim', room: 0.12 });
    expect(windowLight({ ...e, furnished: false }).kind).toBe('off');
    expect(windowLight({ ...e, night: 0 }).kind).toBe('off');
    expect(windowLight({ ...e, hour: 2 }).kind).toBe('off');
    expect(windowLight({ ...e, blackout: true }).kind).toBe('off');
    expect(windowLight({ ...e, dark: true }).kind).toBe('off');
    expect(windowLight({ ...e, home: false }).kind).toBe('off');
  });
  it('the empty-home lamp is staggered per building and a third of homes stay dark', () => {
    expect(emptyHomeLamp(18.1, 0)).toBe(true);
    expect(emptyHomeLamp(18.1, 0.5)).toBe(false);   // not on yet
    expect(emptyHomeLamp(20, 0.5)).toBe(true);
    expect(emptyHomeLamp(20, 0.9)).toBe(false);
    expect(emptyHomeLamp(23.5, 0)).toBe(false);
  });
  it('blackout curtains keep the room lit and the window dark', () => {
    const w = windowLight({ ...base, blackout: true });
    expect(w.kind).toBe('curtained');
    expect(w.room).toBeGreaterThan(0);
  });
  it('counts the living who are home and awake', () => {
    expect(awakeAtHome([P('a', 'leisure'), P('b', 'sleep'), P('c', 'job'), P('d', 'leisure', false, true)])).toBe(1);
  });
  it('the fire pit burns when people sit out of an evening, not in the rain or under blackout after the collapse', () => {
    const f = { hour: 20, sittingOut: 2, rain: 0, cold: 0.2, hasHome: true, blackout: false, collapsed: false, night: 1 };
    expect(firePitLit(f)).toBe(1);
    expect(firePitLit({ ...f, sittingOut: 0 })).toBe(0);
    expect(firePitLit({ ...f, rain: 0.8 })).toBe(0);
    expect(firePitLit({ ...f, blackout: true, collapsed: true })).toBe(0);
    expect(firePitLit({ ...f, hasHome: false, sittingOut: 0, hour: 7 })).toBe(1);
    // the first night in camp: the cookfire is the only light, so it burns until the family turns in, and is out in the small hours
    const camp = { ...f, hasHome: false, sittingOut: 0, cold: 0.1 };
    expect(firePitLit({ ...camp, hour: 21 })).toBe(1);
    expect(firePitLit({ ...camp, hour: 23.5 })).toBe(1);
    // ...with nobody at it the fire has burned down to embers (a low glow, not out and not a blaze); someone up late keeps it going
    expect(firePitLit({ ...camp, hour: 3 })).toBe(FIRE_EMBERS);
    expect(firePitLit({ ...camp, hour: 3, cold: 0.8 })).toBe(FIRE_EMBERS);
    expect(firePitLit({ ...camp, hour: 3, cold: 0.8, sittingOut: 1 })).toBe(1);
    // the first days at a place with a house already standing: the family still sits out by the fire of an evening
    expect(firePitLit({ ...f, sittingOut: 0, early: true })).toBe(1);
    expect(firePitLit({ ...f, sittingOut: 0, early: true, hour: 12 })).toBe(0);
    expect(firePitLit({ ...f, sittingOut: 0 })).toBe(0);
  });
  it('flashlights: whoever is on watch; else the adults outdoors when something is out there', () => {
    const ppl = [P('a', 'watch'), P('b', 'leisure'), P('k', 'leisure', true)];
    const out = new Set(['a', 'b', 'k']);
    const calm = { radioWarned: false, atGate: false, battle: false, dogs: false };
    expect(flashlightCarriers(ppl, out, 1, calm)).toEqual(['a']);
    expect(flashlightCarriers(ppl, out, 0, calm)).toEqual([]);
    const noWatch = [P('b', 'leisure'), P('k', 'leisure', true)];
    expect(flashlightCarriers(noWatch, out, 1, calm)).toEqual([]);
    expect(flashlightCarriers(noWatch, out, 1, { ...calm, radioWarned: true })).toEqual(['b']);
    expect(flashlightCarriers(noWatch, new Set(), 1, { ...calm, radioWarned: true })).toEqual([]);
  });
  it('the generator runs the evening load', () => {
    expect(generatorRunning(0, 7, 19)).toBe(false);
    expect(generatorRunning(14, 7, 18)).toBe(true);
    expect(generatorRunning(14, 7, 2)).toBe(false);
    expect(generatorRunning(100, 7, 2)).toBe(true);
  });
});

describe('season cover', () => {
  it('mud season is the thaw around the last frost, in a cold-winter region', () => {
    expect(mudSeason(60, 140, 1)).toBe(0);
    expect(mudSeason(135, 140, 1)).toBe(1);
    expect(mudSeason(200, 140, 1)).toBe(0);
    expect(mudSeason(135, 140, 0.2)).toBeLessThan(0.6);
  });
  it('frost shows at dawn in the shoulder seasons, not at noon, not under snow', () => {
    expect(frostAt(6.5, 0.6, 0)).toBeGreaterThan(0.8);
    expect(frostAt(13, 0.6, 0)).toBe(0);
    expect(frostAt(6.5, 0, 0)).toBe(0);
    expect(frostAt(6.5, 0.6, 1)).toBe(0);
    expect(frostAt(6.5, 0.6, 0, 1)).toBeLessThan(frostAt(6.5, 0.6, 0, 0));
    // the region's own freeze dates (Hill Country: last spring frost day 84, first fall frost day 322): none in mid-October, full in December
    expect(frostAt(6.5, 0.74, 0, 0.45, 288, [84, 322], 0.3)).toBe(0);
    expect(frostAt(6.5, 0.74, 0, 0.45, 318, [84, 322], 0.3)).toBe(0);
    expect(frostAt(6.5, 0.74, 0, 0, 350, [84, 322], 0.3)).toBeGreaterThan(0.4);   // a mild region frosts lightly, in its own winter
    expect(frostAt(6.5, 0.6, 0, 0, 200, [140, 263])).toBe(0);
    expect(frostAt(6.5, 0.6, 0, 0, 280, [140, 263])).toBeGreaterThan(0.8);
  });
  it('the April 12 06:00 start does not draw a snowfield of frost (every region, no lying snow; the grey-green field of a 0.42 rime at New England read as snow)', () => {
    // [region last spring frost day, mildness] from sim/regions.ts: desert 110/0.6, Ozarks 105/0.6, Appalachia 110/0.6, New England 140/1, Mountain West 152/1.3
    const regions: [string, number, number][] = [['desert', 110, 0.6], ['ozarks', 105, 0.6], ['appalachia', 110, 0.6], ['new england', 140, 1], ['mountain west', 152, 1]];
    for (const [name, last, mild] of regions) {
      const apr12 = frostAt(6, 0.93, 0, 0, 102, [last, 280], mild), jan = frostAt(6, 1, 0, 0, 20, [last, 280], mild);
      expect(apr12, name).toBeLessThan(0.3);   // (the late-frost regions keep a trace of rime)
      expect(apr12, name).toBeLessThan(jan * 0.7);
    }
    expect(frostAt(6, 0.93, 0, 0, 102, [110, 280], 0.6)).toBeLessThan(0.15);   // the low-country starts: a trace at most
    expect(springFrostK(20, 110)).toBe(1);                                      // midwinter is untouched
    expect(springFrostK(102, 110)).toBeLessThan(0.3);
    expect(springFrostK(300, 110)).toBe(1);                                     // fall is gated by the first-frost date instead
  });
  it('drifts build deepest in the lee of a wall', () => {
    expect(driftDepth(0, 'lee').h).toBe(0);
    expect(driftDepth(1, 'lee').h).toBeGreaterThan(driftDepth(1, 'flank').h);
    expect(driftDepth(1, 'flank').h).toBeGreaterThan(driftDepth(1, 'windward').h);
    expect(driftDepth(1, 'lee').h).toBeLessThanOrEqual(0.12);   // ≈ 0.6 m
    // westerlies blow toward +x: the east wall is in the lee
    expect(sideFor(1, 0, 1, 0.2)).toBe('lee');
    expect(sideFor(-1, 0, 1, 0.2)).toBe('windward');
    expect(sideFor(0, 1, 1, 0.2)).toBe('flank');
  });
  it('the stock tank ices over in winter and skins on a hard frost', () => {
    expect(troughIce(0, 0)).toBe(0);
    expect(troughIce(1, 0)).toBe(1);
    expect(troughIce(0, 1)).toBe(1);
  });
});

describe('awakeByHome', () => {
  const P = (id: string, task: string, gone = false): NightPerson => ({ id, task, kid: false, gone });
  it('counts the awake by the house they sleep in, and leaves tents and the asleep out', () => {
    const where: Record<string, string | null> = { a: 'h1', b: 'h1', c: 'h2', d: 'tent:1', e: 'h2', f: 'h2' };
    const m = awakeByHome([P('a', 'leisure'), P('b', 'sleep'), P('c', 'idle'), P('d', 'idle'), P('e', 'away'), P('f', 'x', true)], id => where[id] ?? null);
    expect(m.get('h1')).toBe(1);
    expect(m.get('h2')).toBe(1);
    expect(m.get('tent:1')).toBe(1);   // (a tent is not a building id: the caller only reads the buildings)
    expect(m.size).toBe(3);
  });
});
