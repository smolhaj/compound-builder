import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import type { DisasterKind } from './disaster';
import { effectsDay, wellYield } from './effects';
import { cardsFor, fireOdds, gauges, resolveCard } from './physicalFelt';
import { frontDue, fireMult, stanceOf } from './fireResponse';
import { ensureFelt } from './felt/state';
import { WELL_RIG_EARLY_USD } from './droughtWell';

const run = (kind: DisasterKind, seed = 1, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard') => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty });
const at = (g: GameState, d: number) => { g.clock.t = g.disaster.hitAt + d; return g; };
const cabin = (g: GameState): Structure => { const st: Structure = { id: 'c', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };
const stance = (g: GameState, o: string) => { ensureFelt(g).cards.done['wildfire:go_or_stay'] = o; };
const burnedShare = (o: { stance?: string; ready?: string; brk?: string }, n = 60): number => {
  let b = 0;
  for (let seed = 1; seed <= n; seed++) {
    const g = at(run('wildfire', seed), 1.1), c = cabin(g);
    g.disaster.fuel = { c: 8 };
    if (o.stance) stance(g, o.stance);
    const P = ((g.disaster.fx ??= {}).physical ??= { damage: {}, retrofit: {}, riders: {}, cards: {}, flags: {} }) as { cards: Record<string, { t: number; done: string }> };
    if (o.ready) P.cards.w_ready = { t: 0, done: o.ready };
    if (o.brk) P.cards.w_break = { t: 0, done: o.brk };
    effectsDay(g);
    if (c.finishedAt === null) b++;
  }
  return b / n;
};

describe('wildfire: the stand taken decides what burns (Standard)', () => {
  it('waits for the answer, and resolves on day 6 at the latest', () => {
    const g = at(run('wildfire'), 0.1);
    expect(frontDue(g, 0)).toBe(false);
    expect(frontDue(at(g, 2.1), 2)).toBe(false);
    stance(g, 'stay');
    expect(frontDue(g, 2)).toBe(true);
    expect(frontDue(at(run('wildfire'), 6.1), 6)).toBe(true);
  });
  it('Cozy and Hardcore keep the day-0 roll', () => {
    for (const d of ['cozy', 'hardcore'] as const) expect(frontDue(at(run('wildfire', 1, d), 0.1), 0)).toBe(true);
  });
  it('staying, a crew and preparation cut the burn rate; going is the old odds', () => {
    const go = burnedShare({ stance: 'go' }), stay = burnedShare({ stance: 'stay' }), crew = burnedShare({ stance: 'crew' });
    const prepped = burnedShare({ stance: 'stay', ready: 'pump', brk: 'dozer' });
    expect(go).toBeGreaterThan(stay + 0.1);
    expect(stay).toBeGreaterThanOrEqual(crew);
    expect(prepped).toBeLessThan(stay);
  });
  it('multipliers stack and a lone adult defends worse', () => {
    const g = run('wildfire');
    expect(fireMult(g, true, 'go', 2)).toBe(1);
    expect(fireMult(g, true, 'stay', 1)).toBeGreaterThan(fireMult(g, true, 'stay', 2));
    expect(fireMult(g, true, 'crew', 2)).toBeLessThan(fireMult(g, true, 'stay', 2));
  });
  it('the warning cards cost money, show the odds, and are gone after the front', () => {
    const g = run('wildfire'); g.clock.t = g.disaster.hitAt - 2; g.disaster.phase = 'warning'; cabin(g);
    expect(cardsFor(g).map(c => c.id)).toEqual(expect.arrayContaining(['w_ready', 'w_break']));
    const m0 = g.money; resolveCard(g, 'w_ready', 'ready'); expect(g.money).toBe(m0 - 120);
    expect(cardsFor(g).map(c => c.id)).not.toContain('w_ready');
    expect(gauges(g).join(' ')).toMatch(/burns about/);
    expect(fireOdds(g).byStance.crew).toBeLessThanOrEqual(fireOdds(g).byStance.go);
    expect(stanceOf(g)).toBeNull();
  });
  it('Cozy shows no new cards', () => {
    const g = run('wildfire', 1, 'cozy'); g.clock.t = g.disaster.hitAt - 2; g.disaster.phase = 'warning';
    expect(cardsFor(g)).toEqual([]);
  });
});

describe('drought: well work changes the yield (Standard)', () => {
  it('an early rig holds the well, and cannot be bought without the cash', () => {
    const g = at(run('drought'), 150), base = wellYield(g, 'well_drilled');
    expect(base).toBeLessThan(0.4);
    const w = run('drought'); w.clock.t = w.disaster.hitAt - 30; w.disaster.phase = 'warning';
    expect(cardsFor(w).map(c => c.id)).toContain('d_well');
    w.money = 100; resolveCard(w, 'd_well', 'rig'); expect(w.money).toBe(100);
    const r = run('drought'); r.clock.t = r.disaster.hitAt - 30; r.disaster.phase = 'warning'; r.money = 20000;
    resolveCard(r, 'd_well', 'rig'); expect(r.money).toBe(20000 - WELL_RIG_EARLY_USD(r.people.length));
    expect(wellYield(at(r, 150), 'well_drilled')).toBeGreaterThanOrEqual(0.9);
  });
  it('lowering the pump by hand delays the decline a month; Cozy is unchanged', () => {
    const g = at(run('drought'), 60); ensureFelt(g).cards.done['drought:well'] = 'dig';
    expect(wellYield(g, 'well_hand')).toBeGreaterThan(wellYield(at(run('drought'), 60), 'well_hand'));
    const c = at(run('drought', 1, 'cozy'), 60); ensureFelt(c).cards.done['drought:well'] = 'rig';
    expect(wellYield(c, 'well_drilled')).toBe(wellYield(at(run('drought', 1, 'cozy'), 60), 'well_drilled'));
  });
});
