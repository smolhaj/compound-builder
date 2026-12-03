import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { resolve } from './encounters';
import { BLUEPRINTS } from './blueprints';
import { cachedPlan } from './housing';
import { mulberry32 } from './rng';
import { liveDay } from './needs';
import { groupReady, GROUP_READY, strangerArrival } from './newcomers';

function afterHit(seed = 1): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.clock.t = Math.floor(g.disaster.hitAt + 20) + 0.5;
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
  g.stock.canned = 40; g.stock.staples = 10; g.stock.fuel = 10; g.stock.meds = 4;
  g.gate.next = 1e9;
  delete g.gate.waves;
  return g;
}
const finish = (s: GameState, kind: string) => {
  const st = { id: `t${s.nextId++}`, kind, x: 0, z: 0, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0 };
  s.structures.push(st as GameState['structures'][number]);
  return st;
};
const stranger = (g: GameState, seed: number) => strangerArrival(g, mulberry32(seed), `e${seed}`, dayIndex(g.clock.t));
const GROUPS = new Set(['church_group', 'work_crew', 'travelers']);
const kinds = (g: GameState, n = 400) => Array.from({ length: n }, (_, i) => stranger(g, 500 + i));
const alive = (g: GameState) => g.personState.filter(p => p.needs.died == null && !p.needs.left).length;

describe('groups at the gate (GDS 5.1: a church group, a work crew, a band of travelers)', () => {
  it('no party comes to a place with no bed or no food to spare', () => {
    const g = afterHit(11);
    g.stock.canned = 0; g.stock.staples = 0;
    expect(groupReady(g)).toBe(false);
    expect(kinds(g).some(e => GROUPS.has(e.arche ?? ''))).toBe(false);
  });

  it('a fed place with beds to spare sees parties of four to nine, and only then', () => {
    const g = afterHit(12);
    finish(g, 'log_house'); finish(g, 'timber_cabin');
    g.stock.canned = 400; g.stock.staples = 120;
    expect(cachedPlan(g).bedsFree).toBeGreaterThanOrEqual(GROUP_READY.BEDS);
    expect(groupReady(g)).toBe(true);
    const all = kinds(g), parties = all.filter(e => GROUPS.has(e.arche ?? ''));
    expect(parties.length).toBeGreaterThan(20);
    expect(parties.length).toBeLessThan(all.length * 0.4);
    for (const e of parties) { expect(e.size).toBeGreaterThanOrEqual(3); expect(e.size).toBeLessThanOrEqual(10); expect(e.people?.length).toBe(e.size); expect(e.stances).toContain('take_in'); }
    expect(new Set(parties.map(e => e.arche))).toEqual(GROUPS);
  });

  it('taking a party in adds every one of them to the table, and the days run clean', () => {
    const g = afterHit(13);
    finish(g, 'log_house'); finish(g, 'timber_cabin');
    g.stock.canned = 400; g.stock.staples = 120;
    const e = kinds(g).find(x => GROUPS.has(x.arche ?? ''))!;
    e.secret = 'solid';
    const before = alive(g);
    g.gate.pending = e;
    resolve(g, 'take_in');
    expect(alive(g) - before).toBe(e.size);
    for (let i = 0; i < 40; i++) { g.clock.t += 1; liveDay(g, 0.5); }
    expect(g.personState.every(p => Number.isFinite(p.needs.hunger ?? 0))).toBe(true);
  });
});
