import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { balanceDay, plant } from './utilities';
import { planRun } from './perimeter';
import { BLUEPRINTS } from './blueprints';
import { WOODGAS_KWH_PER_CORD, WOODGAS_USD, burnWood, fitWoodgas, woodgasOn, woodgasProblem } from './woodgas';

const withShed = (seed = 5) => {
  const g = newGame(seed);
  g.structures.push({ id: 'gs', kind: 'generator_shed', x: 30, z: 30, rot: 0, stage: BLUEPRINTS.generator_shed.stages.length, done: 0, supplied: false, finishedAt: 0 } as never);
  g.money = 10000; g.stock.hardware = 20; g.stock.pipe = 20;
  g.people.find(p => !p.kid)!.skills.mechanic = 5;
  return g;
};

describe('wood-gas unit', () => {
  it('needs a shed, a mechanic, money and parts', () => {
    const g = newGame(5); g.money = 10000; g.stock.hardware = g.stock.pipe = 20;
    expect(woodgasProblem(g)).toMatch(/generator shed/);
    const h = withShed(); for (const p of h.people) p.skills.mechanic = 2;
    expect(woodgasProblem(h)).toMatch(/Mechanics 4/);
    const m = withShed(); m.money = 100; expect(woodgasProblem(m)).toMatch(/\$1,400/);
    const k = withShed(); k.stock.pipe = 0; expect(woodgasProblem(k)).toBeTruthy();
  });
  it('fits once, takes the bill and runs only while tended', () => {
    const g = withShed(); const m0 = g.money;
    expect(fitWoodgas(g)).toBeNull();
    expect(g.money).toBe(m0 - WOODGAS_USD); expect(g.stock.hardware).toBe(14);
    expect(woodgasOn(g)).toBe(true); expect(fitWoodgas(g)).toMatch(/already/);
    for (const p of g.people) p.skills.mechanic = 1;
    expect(woodgasOn(g)).toBe(false);
  });
  it('burns whole cords and carries the rest, and stops when the pile is gone', () => {
    const g = withShed(); g.stock.firewood = 2;
    expect(burnWood(g, 50)).toBeCloseTo(50); expect(g.stock.firewood).toBe(1);
    expect(burnWood(g, 100)).toBeCloseTo(100); expect(g.stock.firewood).toBe(0);
    expect(burnWood(g, 1000)).toBeCloseTo(2 * WOODGAS_KWH_PER_CORD - 150);
    expect(burnWood(g, 10)).toBe(0);
  });
  it('the generator runs on firewood before it touches the fuel', () => {
    const g = newGame(1, 355);
    const mk = (id: string, kind: string, x: number, z: number) => g.structures.push({ id, kind, x, z, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 } as never);
    mk('h', 'log_house', 10, 10); mk('gen', 'generator_shed', 12, 10);
    const r = planRun(g, 'power_cable', [[12, 10], [10, 10]]); r.done = r.hours; r.supplied = true; r.finishedAt = 0;
    g.utilities.fittings.push({ building: 'h', kind: 'wire', done: 30, hours: 30, supplied: true, finishedAt: 0 });
    g.stock.fuel = 3; g.stock.firewood = 5; g.utilities.woodgas = true;
    g.people.find(p => !p.kid)!.skills.mechanic = 5;
    balanceDay(g, plant(g), 0.5);
    expect(g.utilities.report.genKwh).toBeGreaterThan(0);
    expect(g.stock.fuel).toBe(3); expect(g.stock.firewood).toBeLessThan(5);
    // untended, it falls back to the fuel can
    for (const p of g.people) p.skills.mechanic = 1;
    balanceDay(g, plant(g), 0.5);
    expect(g.stock.fuel).toBeLessThanOrEqual(3);
  });
});
