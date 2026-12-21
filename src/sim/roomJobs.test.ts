import { describe, expect, it } from 'vitest';
import { newGame, type Structure } from './state';
import { ALL_SETS, autoFurnish, furnishProblem, installSet, setsOf } from './furnishSets';
import { setOrderFor, setWants, suggestedWords } from './roomJobs';
import { BLUEPRINTS } from './blueprints';

const home = (g: ReturnType<typeof newGame>, kind = 'farmhouse', id = 'h1'): Structure => {
  const st: Structure = { id, kind, x: 10, z: 10, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0 };
  g.structures.push(st);
  return st;
};

describe('room kits by use', () => {
  it('a room kit costs and gives what a set does, and goes in like one', () => {
    const g = newGame(3); const h = home(g); g.stock.lumber = 5;
    expect(installSet(g, h.id, 'kitchen')).toBeNull();
    expect(g.stock.lumber).toBe(4);
    expect(setsOf(h)).toEqual(['kitchen']);
    expect(furnishProblem(g, h, 'kitchen')).toMatch(/already/);
    expect(ALL_SETS.length).toBe(10);
  });

  it('the home\'s job decides the order: a kitchen first, a gun room only when there are guns, a school corner when there are children', () => {
    const g = newGame(3); const h = home(g);
    const w = setWants(g, h);
    expect(w.armory).toBe(0);
    expect(setOrderFor(g, h)).not.toContain('armory');
    expect(setOrderFor(g, h)[0]).toBe('kitchen');
    g.armory.guns.push({ id: 'g1', model: 'x' } as never);
    expect(setOrderFor(g, h)).toContain('armory');
    const kids = g.people.filter(p => p.kid).length;
    expect(setOrderFor(g, h).includes('school')).toBe(kids > 0);
    expect(suggestedWords(g, h, 2).split(',').length).toBe(2);
  });

  it('a school corner is not asked for once a schoolroom stands; a crowd wants bunks first', () => {
    const g = newGame(3); const h = home(g, 'guest_house');
    g.people.push(...g.people.map((p, i) => ({ ...p, id: `x${i}`, kid: true })));
    expect(setOrderFor(g, h)[0]).toBe('bunks');
    const before = setWants(g, h).school;
    expect(before).toBeGreaterThan(0);
    home(g, 'schoolroom', 's1');
    expect(setWants(g, h).school).toBe(0);
  });

  it('Furnish what fits follows the order and stops when the floor or the lumber runs out', () => {
    const g = newGame(3); const h = home(g); g.stock.lumber = 20;
    const n = autoFurnish(g, h.id);
    expect(n).toBeGreaterThan(0);
    expect(setsOf(h)[0]).toBeDefined();
    expect(h.furnish!.includes('kitchen')).toBe(true);
    g.stock.lumber = 0; const m = autoFurnish(g, h.id);
    expect(m).toBe(0);
  });
});
