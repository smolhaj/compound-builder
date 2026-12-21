import { describe, expect, it } from 'vitest';
import { newGame, type Structure } from './state';
import { ageOf, ageTier, ageWords, agesLook, WORN_YEARS } from './buildingAge';
import { BLUEPRINTS } from './blueprints';

const mk = (g: ReturnType<typeof newGame>, over: Partial<Structure> = {}): Structure => {
  const st: Structure = { id: 'a1', kind: 'farmhouse', x: 0, z: 0, rot: 0, stage: BLUEPRINTS.farmhouse.stages.length, done: 0, supplied: true, finishedAt: g.clock.t, ...over };
  g.structures.push(st); return st;
};

describe('building age (a look read off the finish date and the repairs owed)', () => {
  it('new, lived-in, worn by years; unfinished is new', () => {
    const g = newGame(1); const st = mk(g);
    expect(ageOf(g, st).state).toBe('new');
    g.clock.t += 3 * 365; expect(ageOf(g, st).state).toBe('lived_in');
    g.clock.t += 7 * 365; expect(ageOf(g, st).state).toBe('worn');
    expect(ageOf(g, mk(g, { id: 'a2', stage: 0, finishedAt: null })).state).toBe('new');
  });

  it('repairs left undone age it faster; a lost roof too', () => {
    const g = newGame(1); const a = mk(g, { fixes: [{ part: 'roof', cond: 'poor', done: 0, hours: 10, supplied: false }, { part: 'wiring', cond: 'poor', done: 0, hours: 10, supplied: false }, { part: 'plumbing', cond: 'poor', done: 0, hours: 10, supplied: false }] as never });
    g.clock.t += 4.5 * 365;
    const info = ageOf(g, a);
    expect(info.years).toBeCloseTo(4.5, 1);
    expect(info.tier).toBe(2);
    expect(info.years).toBeLessThan(WORN_YEARS);
    expect(ageWords(info)).toMatch(/Worn: 5 years old, repairs owed/);
  });

  it('land that came with the place starts old; only gabled pieces show age in geometry', () => {
    const g = newGame(1); g.site.improvements.house = { built: g.clock.startYear - 20 } as never;
    const p = mk(g, { id: 'p1', pre: true, finishedAt: 0 });
    expect(ageOf(g, p).years).toBeGreaterThan(0.5);
    expect(agesLook('farmhouse') && agesLook('barn') && !agesLook('bunker_hatch')).toBe(true);
    expect(ageTier(g, mk(g, { id: 'q', kind: 'garden' }))).toBe(0);
  });
});
