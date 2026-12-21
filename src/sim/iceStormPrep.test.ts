import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState, type Structure } from './state';
import { cardsFor, gauges, resolveCard } from './physicalFelt';
import { ICE, animalShare, burstChance, iceInches, iceRoomK, iceStormHit, iceTreeK, iceWatch, woodNeed, fuelCans } from './iceStormPrep';
import { coldExposure } from './cold';

const run = (difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard') => newGame(3, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty });
const cabin = (g: GameState): Structure => { const st: Structure = { id: 'c', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };
const shed = (g: GameState) => g.structures.push({ id: 'gs', kind: 'generator_shed', x: 14, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
/** An ice storm warned for tomorrow, three days long. */
const warned = (g: GameState): GameState => { g.disaster.phase = 'peace'; g.disaster.hitAt = 1e9; g.disaster.warnAt = 1e9; const d = dayIndex(g.clock.t); g.weather = { active: { kind: 'ice_storm', at: d + 1, until: d + 3 }, last: -999 }; return g; };
const ids = (g: GameState) => cardsFor(g).map(c => c.id.replace(/_\d.*$/, '')).filter(i => i.startsWith('i_'));

describe('ice storm warning days (Standard)', () => {
  it('no cards without a warning, and none on Cozy or Hardcore', () => {
    expect(iceWatch(run())).toBeNull();
    for (const d of ['cozy', 'hardcore'] as const) { const g = warned(run(d)); cabin(g); expect(iceWatch(g)).toBeNull(); expect(ids(g)).toEqual([]); expect(gauges(g).join(' ')).not.toMatch(/Ice storm/); }
  });
  it('the warning day offers the cards, priced, with a gauge in inches, degrees and gallons', () => {
    const g = warned(run()); cabin(g); shed(g); g.stock.goat = 4; g.money = 3000; g.stock.fuel = 0;
    expect(ids(g)).toEqual(expect.arrayContaining(['i_wood', 'i_room', 'i_pipes', 'i_gen', 'i_stock']));
    const txt = gauges(g).join(' | ');
    expect(txt).toMatch(/Ice storm forecast: .* in of ice for 3 days, lows near -?\d+ F/);
    expect(txt).toMatch(/Pipes: about \d+ in 100/);
    expect(txt).toMatch(/gal/);
  });
  it('wood: cutting gives cords, buying costs cash, an answer closes the card', () => {
    const g = warned(run()); cabin(g); g.money = 1000; const f0 = g.stock.firewood;
    const c = cardsFor(g).find(x => x.id.startsWith('i_wood'))!;
    resolveCard(g, c.id, 'cut'); expect(g.stock.firewood).toBe(f0 + ICE.cutFace);
    expect(cardsFor(g).some(x => x.id === c.id)).toBe(false);
    const g2 = warned(run()); cabin(g2); g2.money = 1000; g2.stock.firewood = 0;
    const c2 = cardsFor(g2).find(x => x.id.startsWith('i_wood'))!, usd = c2.choices.find(x => x.id === 'buy')!.usd!;
    resolveCard(g2, c2.id, 'buy'); expect(g2.money).toBe(1000 - usd); expect(g2.stock.firewood).toBeGreaterThan(0);
  });
  it('cannot afford: the card closes with a line and nothing is charged', () => {
    const g = warned(run()); cabin(g); g.money = 10; g.stock.firewood = 0;
    const c = cardsFor(g).find(x => x.id.startsWith('i_wood'))!;
    expect(resolveCard(g, c.id, 'buy')).toMatch(/costs/); expect(g.money).toBe(10);
  });
  it('fuel math: cans follow the sim burn and the cans in hand', () => {
    const g = warned(run()); shed(g); const w = iceWatch(g)!;
    g.stock.fuel = 0; expect(fuelCans(g, w, 6)).toBe(Math.ceil(3 * 6 * 0.45 / 20));
    g.stock.fuel = 99; expect(fuelCans(g, w, 30)).toBe(0);
    g.stock.fuel = 0; const c = cardsFor(g).find(x => x.id.startsWith('i_gen'))!, house = c.choices.find(x => x.id === 'house')!;
    g.money = 5000; resolveCard(g, c.id, 'house'); expect(g.stock.fuel).toBe(Math.ceil(3 * 29.6 * 0.45 / 20)); expect(g.money).toBe(5000 - house.usd!);
  });
  it('drain beats tape beats a trickle beats nothing; a closed-off house is worse', () => {
    const g = warned(run()); cabin(g); shed(g); g.stock.fuel = 3; g.stock.firewood = 0; const w = { days: 4, lowF: 12 };
    const p = (fix: 'none' | 'drip' | 'tape' | 'drain', room = false) => burstChance(g, w, { fix, room });
    expect(p('drain')).toBeLessThan(p('tape')); expect(p('tape')).toBeLessThan(p('drip')); expect(p('drip')).toBeLessThan(p('none'));
    expect(p('none', true)).toBeGreaterThan(p('none'));
    g.stock.fuel = 0; expect(p('tape')).toBeGreaterThan(p('drip'));   // no power: the tape does little
    expect(burstChance(g, { days: 4, lowF: 40 }, { fix: 'none', room: false })).toBeLessThan(0.05);
  });
  it('the one warm room halves the wood burned and the cold, only while the storm is on', () => {
    const g = warned(run()); cabin(g); g.money = 500;
    const c = cardsFor(g).find(x => x.id.startsWith('i_room'))!; resolveCard(g, c.id, 'room');
    expect(iceRoomK(g)).toBe(1);
    g.clock.t += 1.5;
    expect(iceRoomK(g)).toBe(ICE.roomBurn);
    expect(coldExposure(g)).toBeLessThanOrEqual(0.5);
  });
  it('the hit: an undrained house splits a line on more seeds than a drained one; bedded animals die less', () => {
    let bare = 0, drained = 0, lostBare = 0, lostBed = 0;
    for (let i = 0; i < 60; i++) {
      const a = warned(run()); a.seed = 100 + i; cabin(a); a.money = 9999; a.stock.goat = 20;
      const at = a.weather!.active!.at;
      iceStormHit(a, at, 'storm'); if (a.money < 9999) bare++; lostBare += 20 - a.stock.goat;
      const b = warned(run()); b.seed = 100 + i; cabin(b); b.money = 9999; b.stock.goat = 20;
      (b.disaster.fx ??= {}).physical = { damage: {}, retrofit: {}, riders: {}, cards: { [`i_pipes_${at}`]: { t: 0, done: 'drain' }, [`i_stock_${at}`]: { t: 0, done: 'bed' } }, flags: {} };
      iceStormHit(b, at, 'storm'); if (b.money < 9999) drained++; lostBed += 20 - b.stock.goat;
    }
    expect(bare).toBeGreaterThan(drained); expect(lostBare).toBeGreaterThan(lostBed);
    expect(animalShare(true)).toBeLessThan(animalShare(false));
  });
  it('Cozy and Hardcore hits do nothing new', () => {
    for (const d of ['cozy', 'hardcore'] as const) { const g = warned(run(d)); cabin(g); g.stock.goat = 10; expect(iceStormHit(g, g.weather!.active!.at, 'storm')).toEqual([]); expect(g.stock.goat).toBe(10); expect(iceTreeK(g, 5)).toBe(1); }
  });
  it('ice inches are seeded and run 1/4 to 1 in', () => {
    const seen = new Set<number>(); for (let i = 0; i < 200; i++) seen.add(iceInches({ seed: i } as GameState, 40 + i));
    expect([...seen].sort()).toEqual([0.25, 0.5, 0.75, 1]);
  });
  it('a grid-down warning offers the generator card and, in the cold, the rest', () => {
    const g = run(); cabin(g); shed(g); g.stock.goat = 3;
    g.disaster.phase = 'warning'; g.clock.t = g.disaster.hitAt - 5;
    const w = iceWatch(g)!; expect(w.source).toBe('grid'); expect(w.days).toBe(ICE.gridDays);
    const have = ids(g);
    expect(have).toContain('i_gen');
    if (w.cold) expect(have).toEqual(expect.arrayContaining(['i_wood', 'i_pipes', 'i_stock'])); else expect(have).not.toContain('i_pipes');
    expect(woodNeed(g, w, true)).toBeLessThanOrEqual(woodNeed(g, w, false));
  });
});
