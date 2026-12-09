import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { cardsFor, floodOdds, gauges, resolveCard } from './physicalFelt';
import { FLOOD_PREP, herdLossShare, levelAt, loseHead, sandCut, sweptMult } from './floodResponse';
import { floodOf } from './disasters/dam_flood';
import { groundOf } from './terrainState';
import { riseAboveCreek, floodplainAt } from './terrain';

const run = (seed = 1, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard') => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'dam_flood', difficulty });
const warn = (g: GameState) => { g.clock.t = g.disaster.hitAt - 1; g.disaster.phase = 'warning'; return g; };
const cabin = (g: GameState): Structure => { const st: Structure = { id: 'c', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };
/** A spot on the creek's floodplain (so the water reaches what is built there). */
const wetSpot = (g: GameState): { x: number; z: number } => {
  const gr = groundOf(g); let best = { x: 10, z: 10, r: 9 };
  if (gr) for (let x = -80; x <= 80; x += 4) for (let z = -80; z <= 80; z += 4) { const r = riseAboveCreek(gr, x, z); if (r !== null && r >= 0.02 && r < best.r && floodplainAt(gr, x, z)) best = { x, z, r }; }
  return best;
};
const card = (g: GameState, id: string, done: string) => { const P = ((g.disaster.fx ??= {}).physical ??= { damage: {}, retrofit: {}, riders: {}, cards: {}, flags: {} }) as { cards: Record<string, { t: number; done: string }> }; P.cards[id] = { t: 0, done }; };

describe('flood: the warning days (Standard)', () => {
  it('sandbags take feet off the water and can drop a damage level; little against a torrent', () => {
    const g = run(); card(g, 'f_line', 'ring');
    expect(levelAt(g, 'levee_flood', 3, { home: true, mode: 'none' })).toBe(2);
    expect(levelAt(g, 'levee_flood', 3, { home: true })).toBe(1);
    expect(sandCut(g, true, 'dam_breach', 12)).toBeLessThan(sandCut(g, true, 'levee_flood', 12));
    expect(levelAt(g, 'dam_breach', 12, { home: true })).toBe(3);
  });
  it('a house-only line leaves the barn wet', () => {
    const g = run(); card(g, 'f_line', 'house');
    expect(sandCut(g, true, 'levee_flood', 3)).toBeGreaterThan(0);
    expect(sandCut(g, false, 'levee_flood', 3)).toBe(0);
  });
  it('the herd drowns unless it was driven up; the family sleeping out cuts the swept odds', () => {
    const g = run();
    expect(herdLossShare(g, 'dam_breach')).toBeGreaterThan(herdLossShare(g, 'levee_flood'));
    card(g, 'f_prep', 'herd'); expect(herdLossShare(g, 'dam_breach')).toBe(0);
    expect(sweptMult(g, true)).toBeGreaterThan(sweptMult((card(g, 'f_family', 'bench'), g), true));
    g.stock.goat = 5; g.stock.pig = 1; expect(loseHead(g, 0.3)).toBe(1); expect(g.stock.goat).toBe(4);
  });
  it('cards are priced, show the odds, and the gauge reads', () => {
    const g = warn(run()); g.money = 5000; g.stock.goat = 3; cabin(g); g.structures.push({ id: 'gd', kind: 'garden', ...wetSpot(g), rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); floodOf(g).stage = 14;
    const ids = cardsFor(g).map(c => c.id);
    expect(ids).toEqual(expect.arrayContaining(['f_prep', 'f_line', 'f_family']));
    expect(cardsFor(g).find(c => c.id === 'f_prep')!.choices.map(c => c.id)).toContain('herd');
    expect(gauges(g).join(' ')).toMatch(/Flood:/);
    expect(floodOdds(g).text).toMatch(/bag line/);
    const m = g.money; resolveCard(g, 'f_line', 'house'); expect(g.money).toBe(m - FLOOD_PREP.houseBags);
    const m2 = g.money; resolveCard(g, 'f_family', 'bench'); expect(g.money).toBe(m2 - FLOOD_PREP.bench);
    const m3 = g.money; resolveCard(g, 'f_prep', 'herd'); expect(g.money).toBe(m3 - FLOOD_PREP.herd);
    g.money = 10; resolveCard(g, 'f_line', 'ring'); expect(g.money).toBe(10);
  });
  it('a place the water will not reach is not asked to sandbag', () => {
    const g = warn(run()); cabin(g);
    expect(cardsFor(g).map(c => c.id)).toEqual(['f_prep']);
  });
  it('Cozy and Hardcore keep the old single card and the old numbers', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = warn(run(1, d)); cabin(g);
      expect(cardsFor(g).map(c => c.id)).toEqual(['f_prep']);
      expect(cardsFor(g)[0].choices.map(c => c.id)).toEqual(['move', 'stay']);
      expect(herdLossShare(g, 'dam_breach')).toBe(0);
      expect(sweptMult(g, true)).toBe(0.4); expect(sweptMult(g, false)).toBe(1);
      expect(sandCut(g, true, 'levee_flood', 3, 'ring')).toBe(0);
    }
  });
});
