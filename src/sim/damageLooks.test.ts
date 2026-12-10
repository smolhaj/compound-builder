import { describe, expect, it } from 'vitest';
import { lookOf, damageLooks, NO_LOOK, isDamaged } from './damageLooks';
import { newGame } from './state';
import type { Structure } from './state';

function world() {
  const g = newGame(7);
  const st = { id: 's1', kind: 'timber_cabin', x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as Structure;
  g.structures = [st];
  g.clock.t = 100;
  return { g, st };
}
const rec = (g: ReturnType<typeof world>['g'], level: number, hazard: string, t: number) => { ((g.disaster.fx ??= {}) as Record<string, unknown>).physical = { damage: { s1: { level, hazard, t } }, retrofit: {}, riders: {}, cards: {}, flags: {} }; };
const fix = (st: Structure, part: 'roof' | 'glass', cond: 'fair' | 'poor', done: number) => { st.fixes = [...(st.fixes ?? []), { part, cond, done, hours: 30, supplied: true }]; };

describe('damage looks', () => {
  it('a sound building shows nothing and a read never creates state', () => {
    const { g, st } = world();
    expect(isDamaged(lookOf(g, st))).toBe(false);
    expect(g.disaster.fx?.physical).toBeUndefined();
    expect(damageLooks(g).size).toBe(0);
  });
  it('a fire burns the roof and soots the walls; repair shrinks the hole and grows fresh patch boards; done leaves a fading patch', () => {
    const { g, st } = world(); rec(g, 1, 'fire', 99.5); fix(st, 'roof', 'poor', 0);
    const a = lookOf(g, st); expect(a.burnedRoof).toBe(true); expect(a.soot).toBeGreaterThan(0.4); expect(a.embers).toBeGreaterThan(0.5); expect(a.tarp).toBe(0);
    st.fixes![0].done = 20; const b = lookOf(g, st); expect(b.patchRoof).toBeGreaterThan(0.5);
    st.fixes![0].done = 30; g.clock.t = 110; const c = lookOf(g, st); expect(c.burnedRoof).toBe(false); expect(c.patchRoof).toBeGreaterThan(0.8);
    g.clock.t = 400; expect(lookOf(g, st).patchRoof).toBe(0);
  });
  it('wind or a quake under an open roof job puts a tarp up, and the tarp shrinks as the job goes', () => {
    const { g, st } = world(); rec(g, 1, 'wind', 99); fix(st, 'roof', 'poor', 0);
    const a = lookOf(g, st); expect(a.tarp).toBe(1);
    st.fixes![0].done = 15; expect(lookOf(g, st).tarp).toBeLessThan(a.tarp);
  });
  it('a flood leaves a waterline by level; a fallen retaining wall a debris heap; a quake cracks', () => {
    const { g, st } = world(); rec(g, 2, 'flood', 95);
    expect(lookOf(g, st).waterline).toBeGreaterThan(0.1);
    g.clock.t = 600; expect(lookOf(g, st).waterline).toBe(0);
    rec(g, 1, 'quake', 99); expect(lookOf(g, st).cracks).toBe(true);
    st.slumpedAt = 90; expect(lookOf(g, st).debris).toBe(true);
  });
  it('a house with badly broken windows and raid damage open has its door forced, then boarded once work starts', () => {
    const { g, st } = world(); fix(st, 'glass', 'poor', 0);
    g.raidDamage = [{ id: 'd', kind: 'breach', x: 0, z: 0, day: 0, hours: 10, done: 0, supplied: true, bill: {} }];
    expect(lookOf(g, st).door).toBe('breached'); expect(lookOf(g, st).boarded).toBeGreaterThan(0.5);
    st.fixes![0].done = 5; expect(lookOf(g, st).door).toBe('boarded');
    st.fixes![0].done = 30; expect(lookOf(g, st).door).toBe('ok');
  });
  it('a wreck is a wreck and nothing else', () => {
    const { g, st } = world(); rec(g, 3, 'fire', 99); st.lost = true; st.stage = 0; st.finishedAt = null;
    expect(lookOf(g, st)).toEqual({ ...NO_LOOK, wreck: 'burned', embers: expect.any(Number) });
  });
});
