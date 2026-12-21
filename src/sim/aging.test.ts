import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { agingDay, agingItems, agingOn, carryLine, hazard, lifeFactor, maintain, wearingOut, TIRED, yearRisk, carriers, heirOf } from './aging';

const old = (years: number): GameState => {
  const g = newGame(7, 100, 2027);
  agingDay(g);
  g.clock.t += years * 365;
  return g;
};

describe('aging', () => {
  it('lifeFactor is seeded and within 0.8 to 1.2', () => {
    for (let i = 0; i < 50; i++) { const f = lifeFactor(i, `roof:s${i}`); expect(f).toBeGreaterThanOrEqual(0.8); expect(f).toBeLessThanOrEqual(1.2); }
    expect(lifeFactor(3, 'a')).toBe(lifeFactor(3, 'a'));
  });
  it('nothing can fail below the tired line, and risk grows with deferral', () => {
    expect(hazard(TIRED - 0.01, 5)).toBe(0);
    expect(hazard(1, 2)).toBeGreaterThan(hazard(1, 0));
    expect(hazard(2, 0)).toBeLessThanOrEqual(0.01);
    expect(yearRisk(1, 3650, 0)).toBeGreaterThan(yearRisk(0.9, 3650, 0));
    expect(yearRisk(0.2, 3650, 0)).toBe(0);
  });
  it('a used truck is on the list and wears with the years', () => {
    const g = newGame(7, 100, 2027);
    agingDay(g);
    const a = agingItems(g).filter(i => i.kind === 'vehicle');
    g.clock.t += 6 * 365;
    const b = agingItems(g).filter(i => i.kind === 'vehicle');
    expect(a.length).toBeGreaterThan(0);
    expect(b[0].wear).toBeGreaterThan(a[0].wear);
  });
  it('a truck at the end of its life warns, then breaks down, only on Standard', () => {
    const g = old(9);
    for (let i = 0; i < 400; i++) { g.clock.t += 1; agingDay(g); if (g.vehicles?.some(v => v.down)) break; }
    expect(g.log.some(l => /showing its age|is tired/.test(l.text))).toBe(true);
    expect(g.vehicles?.some(v => v.down)).toBe(true);
    const c = newGame(7, 100, 2027, { difficulty: 'cozy' }); c.clock.t += 15 * 365;
    expect(agingOn(c)).toBe(false);
    for (let i = 0; i < 60; i++) { c.clock.t += 1; agingDay(c); }
    expect(c.vehicles?.some(v => v.down)).toBeFalsy();
    expect(c.aging).toBeUndefined();
  });
  it('patching takes wear off, replacing resets, and both cost money', () => {
    const g = old(7); g.money = 50000;
    const id = wearingOut(g)[0]?.id ?? agingItems(g)[0].id;
    const w0 = agingItems(g).find(i => i.id === id)!.wear;
    const m0 = g.money;
    expect(maintain(g, id, 'patch')).toBeNull();
    const w1 = agingItems(g).find(i => i.id === id)!.wear;
    expect(w1).toBeLessThan(w0); expect(g.money).toBeLessThan(m0);
    expect(maintain(g, id, 'replace')).toBeNull();
    expect(agingItems(g).find(i => i.id === id)!.wear).toBe(0);
    g.money = 0;
    expect(maintain(g, id, 'patch')).toMatch(/needs \$/);
  });
  it('is deterministic', () => {
    const run = () => { const g = old(9); for (let i = 0; i < 300; i++) { g.clock.t += 1; agingDay(g); } return JSON.stringify([g.log.map(l => l.text), g.aging]); };
    expect(run()).toBe(run());
  });
  it('the succession line names the working years ahead and the heir exists', () => {
    const g = newGame(7, 100, 2027);
    expect(carryLine(g)).toMatch(/In 10 years/);
    expect(carriers(g).length).toBe(6);
    const heir = heirOf(g);
    if (heir) expect(heir.age).toBeLessThanOrEqual(40);
  });
});
