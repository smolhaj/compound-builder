import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { addFood, foodUnits } from './pantry';
import { BLUEPRINTS } from './blueprints';
import { addTool } from './tools';
import { houseOf } from './neighborLedger';
import { addRoute, buy, chainsRelevant, buyProblem, chainLines, chainsDay, chainsOf, holding, problem, quote, reliability, routeProblem, run, APPETITE, MAX_ROUTES, LOGS_PER_BUNDLE, ROUTE_SPARE_PER_DAY } from './tradeChains';

const fresh = (seed = 1): GameState => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
const homeN = (g: GameState) => g.neighbors.find(n => n.status === 'home')!;

describe('production chains', () => {
  it('waits on what is missing, then mills and bakes', () => {
    const g = fresh();
    expect(problem(g, 'mill')).toMatch(/grain mill|wheat/);
    g.stock.grain_mill = 1;
    addFood(g, 'wheat_bucket', 2);
    expect(problem(g, 'mill')).toBeNull();
    const w = foodUnits(g, 'wheat_bucket');
    expect(run(g, 'mill')).toBeNull();
    expect(foodUnits(g, 'wheat_bucket')).toBeCloseTo(w - 1);
    expect(foodUnits(g, 'flour')).toBeGreaterThanOrEqual(1.25 - 1e-6);
    expect(problem(g, 'bake')).toMatch(/oven/);
  });
  it('saws logs into lumber and caps a day', () => {
    const g = fresh();
    addTool(g, 'hand_saw', 0.9, 0.9);
    g.stock.logs = 100;
    const l0 = g.stock.lumber;
    let ran = 0;
    for (let i = 0; i < 10; i++) if (run(g, 'saw') === null) ran++;
    expect(ran).toBeLessThanOrEqual(4);
    if (ran) { expect(g.stock.lumber).toBeCloseTo(l0 + ran); expect(g.stock.logs).toBe(100 - ran * LOGS_PER_BUNDLE); }
  });
  it('wool chain needs sheep, then yarn then blanket', () => {
    const g = fresh();
    expect(problem(g, 'shear')).toMatch(/sheep/);
    chainsOf(g).inv.wool = 8;
    expect(run(g, 'spin')).toBeNull(); expect(run(g, 'spin')).toBeNull();
    chainsOf(g).inv.yarn = 4;
    expect(run(g, 'weave')).toBeNull();
    expect(holding(g, 'blanket')).toBe(1);
  });
  it('shows the panel as soon as the family owns a mill, not only when a recipe can run', () => {
    const g = fresh();
    expect(chainsRelevant(g)).toBe(false);
    g.stock.grain_mill = 1;   // a hand mill from the shop, and no wheat yet: every recipe still waits, but the panel says on what
    expect(problem(g, 'mill')).toMatch(/wheat/);
    expect(chainsRelevant(g)).toBe(true);
  });
  it('lists every chain with its steps', () => {
    const lines = chainLines(fresh());
    expect(lines.length).toBe(6);
    expect(lines.flatMap(l => l.steps).length).toBe(12);
  });
});

describe('quotes and routes', () => {
  it('quotes stay in bounds and move with the season', () => {
    const g = fresh();
    const seen = new Set<number>();
    for (let d = 0; d < 365; d += 20) { g.clock.startDoy = 1 + d; const q = quote(g, 'blanket'); expect(q.factor).toBeGreaterThanOrEqual(0.8); expect(q.factor).toBeLessThanOrEqual(1.5); seen.add(Math.round(q.factor * 100)); }
    expect(seen.size).toBeGreaterThan(1);
  });
  it('sets up, runs and pays a route; a short load cools the household; routes are capped', () => {
    const g = fresh();
    const n = homeN(g); n.disposition = 70;
    const good = APPETITE[n.kind][0];
    expect(routeProblem(g, n.id, good, 1)).toBeNull();
    expect(addRoute(g, n.id, good, 1, 7)).toMatch(/will take/);
    const c = chainsOf(g);
    c.inv.bread = 50; c.inv.candles = 50; c.inv.wool = 50; c.inv.yarn = 50; c.inv.blanket = 50; g.stock.lumber = 5; addFood(g, 'flour', 5);
    g.clock.t += 8;
    n.disposition = 100; houseOf(g, n.id);
    let got = 0;
    for (let d = 0; d < 6 && !got; d++) { got = chainsDay(g).filter(l => /took/.test(l)).length; g.clock.t += 1; }
    expect(c.routes[0].runs).toBe(1);
    // a short load
    c.inv = {}; g.stock.lumber = 0; addFood(g, 'flour', -foodUnits(g, 'flour'));
    c.routes[0].due = 0; c.routes[0].late = 0;
    const d0 = n.disposition;
    for (let d = 0; d < 6; d++) { chainsDay(g); g.clock.t += 1; }
    expect(n.disposition).toBeLessThan(d0);
    for (let i = 0; i < 10; i++) { const o = g.neighbors.filter(x => x.status === 'home'); for (const m of o) addRoute(g, m.id, APPETITE[m.kind][0], 1, 7); }
    expect(c.routes.length).toBeLessThanOrEqual(MAX_ROUTES);
  });
  it('a weekly standing order is a supplement: a household pays out about its spare per day, not a lump a week', () => {
    const g = fresh(5);
    const n = homeN(g); n.disposition = 100; n.members = 3; houseOf(g, n.id);
    const good = APPETITE[n.kind][0];
    expect(addRoute(g, n.id, good, 1, 7)).toMatch(/will take/);
    const c = chainsOf(g);
    for (let d = 0; d < 365; d++) {
      c.inv.bread = 50; c.inv.candles = 50; c.inv.wool = 50; c.inv.yarn = 50; c.inv.blanket = 50; c.inv.mittens = 50; c.inv.boots = 50; g.stock.lumber = 50; addFood(g, 'flour', 50 - foodUnits(g, 'flour'));
      chainsDay(g); g.clock.t += 1;
    }
    expect(c.sold).toBeGreaterThan(0);
    expect(c.sold).toBeLessThan(400 * ROUTE_SPARE_PER_DAY * 365 * 3 * 1.6);   // about $2,600 a year for three people at the 0.006 default
  });
  it('a grudge or a debt lowers reliability; a hostile house is 0; Cozy is steadier', () => {
    const g = fresh();
    const n = homeN(g); n.disposition = 60;
    const base = reliability(g, n);
    houseOf(g, n.id).grudge = 1;
    expect(reliability(g, n)).toBeLessThan(base);
    houseOf(g, n.id).grudge = 3;
    expect(reliability(g, n)).toBe(0);
    houseOf(g, n.id).grudge = 0; houseOf(g, n.id).credit = -50;
    expect(reliability(g, n)).toBeLessThan(base);
    houseOf(g, n.id).credit = 0;
    g.disaster.difficulty = 'cozy';
    expect(reliability(g, n)).toBeGreaterThan(base);
  });
  it('is deterministic and inert with no routes', () => {
    const a = fresh(3), b = fresh(3);
    expect(chainsDay(a)).toEqual([]);
    expect(a.chains).toBeUndefined();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('buys the spare good for cash, once a week', () => {
    const g = fresh();
    const n = homeN(g); n.disposition = 40; g.money = 5000;
    expect(buyProblem(g, n.id)).toBeNull();
    expect(buy(g, n.id)).toMatch(/You bought/);
    expect(buyProblem(g, n.id)).toMatch(/this week/);
  });
});

describe('village trades', () => {
  it('knits mittens from yarn', () => {
    const g = fresh();
    expect(problem(g, 'knit')).toMatch(/yarn/);
    chainsOf(g).inv.yarn = 2;
    expect(run(g, 'knit')).toBeNull();
    expect(holding(g, 'mittens')).toBe(4);
    expect(holding(g, 'yarn')).toBe(1);
  });
  it('resoles boots for hardware and lard, and a household buys them', () => {
    const g = fresh();
    expect(problem(g, 'resole')).toMatch(/hardware|lard/);
    g.stock.hardware = 1; addFood(g, 'lard', 1);
    expect(run(g, 'resole')).toBeNull();
    expect(holding(g, 'boots')).toBe(6);
    expect(g.stock.hardware).toBeCloseTo(0.95);
    expect(quote(g, 'boots').value).toBeGreaterThan(14);
    expect(Object.values(APPETITE).some(a => a.includes('boots'))).toBe(true);
  });
  it('mends a worn tool at the forge, never a broken or a sound one, and each mend costs a little', () => {
    const g = fresh();
    g.structures.push({ id: 'fg', kind: 'forge', x: 20, z: 20, rot: 0, stage: BLUEPRINTS.forge.stages.length, done: 0, supplied: true, finishedAt: 0 });
    g.stock.hardware = 1; g.stock.firewood = 5;
    const t = addTool(g, 'hand_saw', 0.3, 0.9);
    expect(problem(g, 'mend')).toBeNull();
    expect(run(g, 'mend')).toBeNull();
    expect(t.cond).toBeGreaterThanOrEqual(0.6 - 1e-9);
    expect(t.max).toBeLessThan(1);
    expect(t.repairs).toBe(1);
    t.cond = 0.9; expect(problem(g, 'mend')).toMatch(/worn tool/);
  });
});
