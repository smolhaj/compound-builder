import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { barterPrices, mutualAidDay, trade } from './barter';
import { seasonFactor, seasonMult, SEASON_MAX, SEASON_MIN } from './barterSeason';
import { balanceLine, callInFavor, ledgerDay, ledgerOf, houseOf, recordFavor, DEBT_FLOOR, FAVOR_COOLDOWN } from './neighborLedger';
import { offerFor, repay, swap, swapProblem, SWAP_DAYS } from './neighborTrade';
import { reliefDay } from './neighborRelief';
import { localsOf, lifeOf } from './neighborLife';

function afterHit(seed = 1, days = 20): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.clock.t = g.disaster.hitAt + days;
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0, fuel: 0, medical: 0 };
  g.stock.canned = 40; g.stock.fuel = 10; g.stock.staples = 10; g.stock.hygiene = 5; g.stock.firewood = 5; g.stock.meds = 3; g.stock.seed = 4;
  return g;
}
const home = (g: GameState) => g.neighbors.find(n => n.status === 'home')!;
const later = (g: GameState, d: number) => { g.clock.t += d; };

describe('seasonal scarcity', () => {
  const w = { garden: [110, 300] as [number, number], harvest: [250, 320] as [number, number] };
  it('food is cheap at harvest and dear in the gap; seed and firewood follow their seasons', () => {
    expect(seasonFactor('canned', 280, w)).toBeLessThan(1);
    expect(seasonFactor('canned', 220, w)).toBeGreaterThan(1);
    expect(seasonFactor('seed', 90, w)).toBeGreaterThan(1);
    expect(seasonFactor('firewood', 10, w)).toBeGreaterThan(seasonFactor('firewood', 200, w));
    expect(seasonFactor('meds', 10, w)).toBe(1);
  });
  it('is bounded, absent while the shops work, and changes the barter price', () => {
    const g = newGame(1);
    expect(seasonMult(g, 'canned', 0)).toBe(1);
    expect(barterPrices(g).canned).toBeCloseTo(38);
    const h = afterHit(1, 20);
    for (let d = 0; d < 365; d += 15) {
      h.clock.startDoy = 1 + d;   // sweep the year
      for (const gd of ['canned', 'seed', 'firewood', 'fuel'] as const) { const m = seasonMult(h, gd, 1); expect(m).toBeGreaterThanOrEqual(SEASON_MIN); expect(m).toBeLessThanOrEqual(SEASON_MAX); }
    }
    const lo = afterHit(1, 20), hi = afterHit(1, 20);
    const at = (x: GameState, doy: number) => { x.clock.startDoy = ((((doy - 1 - dayIndex(x.clock.t)) % 365) + 365) % 365) + 1; };
    at(lo, 200); at(hi, 20);   // high summer vs deep winter
    expect(barterPrices(hi).firewood).toBeGreaterThan(barterPrices(lo).firewood);
  });
});

describe('ledger', () => {
  it('a generous trade is a favor the household remembers; fair ones are not', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 60;
    const p = barterPrices(g);
    const r = trade(g, [{ good: 'canned', qty: 10 }], [{ good: 'meds', qty: 1 }], n.id);
    expect(r.ok).toBe(true);
    expect(houseOf(g, n.id).credit).toBeCloseTo(10 * p.canned - p.meds, 3);
    expect(balanceLine(g, n.id)).toMatch(/owe you/);
  });
  it('a favor can be called in once per cooldown for work or food, and is spent', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 40;
    expect(callInFavor(g, n.id)).toMatch(/owe you nothing/);
    recordFavor(g, n.id, 300);
    g.food.daysLeft = 3;
    const cans = g.stock.canned;
    expect(callInFavor(g, n.id)).toMatch(/canned food/);
    expect(g.stock.canned).toBeGreaterThan(cans);
    expect(houseOf(g, n.id).credit).toBeCloseTo(300 - 240, 3);
    recordFavor(g, n.id, 300);
    expect(callInFavor(g, n.id)).toMatch(/rest/);
    later(g, FAVOR_COOLDOWN);
    expect(callInFavor(g, n.id)).not.toMatch(/rest/);
  });
  it('an old debt cools a household slowly but never below the floor, and repaying clears it', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 30;
    recordFavor(g, n.id, -200);
    for (let i = 0; i < 400; i++) { later(g, 1); ledgerDay(g); }
    expect(n.disposition).toBeGreaterThanOrEqual(DEBT_FLOOR);
    expect(n.disposition).toBeLessThan(30);
    // balances fade
    expect(houseOf(g, n.id).credit).toBeGreaterThan(-200);
    recordFavor(g, n.id, -300);
    const msg = repay(g, n.id);
    expect(msg).toMatch(/You paid/);
    expect(houseOf(g, n.id).credit).toBeGreaterThan(-300);
  });
  it('a big creditor speaks well of the family to the others; a long debtor does not', () => {
    const g = afterHit();
    const homes = g.neighbors.filter(n => n.status === 'home');
    expect(homes.length).toBeGreaterThan(2);
    homes.forEach(n => { n.disposition = 30; });
    recordFavor(g, homes[0].id, 400);
    ledgerOf(g);
    later(g, 31); ledgerDay(g);
    expect(homes[1].disposition).toBe(31);
    expect(homes[0].disposition).toBe(30);
    houseOf(g, homes[0].id).credit = 0;
    recordFavor(g, homes[0].id, -400);
    later(g, 100); ledgerDay(g);
    expect(homes[1].disposition).toBeLessThanOrEqual(31);
  });
  it('mutual aid writes both directions into the ledger and is deterministic', () => {
    const run = () => {
      const g = afterHit(3);
      g.neighbors.forEach(n => { n.disposition = 80; });
      const lines: string[] = [];
      for (let i = 0; i < 400; i++) { later(g, 1); lines.push(...mutualAidDay(g)); }
      return { lines, ledger: JSON.stringify(g.ledger) };
    };
    const a = run(), b = run();
    expect(a).toEqual(b);
    expect(a.lines.length).toBeGreaterThan(0);
  });
});

describe('swap days', () => {
  it('offers a household its kind of surplus for what the season lacks, fair by barter value', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 20;
    const o = offerFor(g, n)!;
    expect(o.give.good).not.toBe(o.get.good);
    expect(o.giveValue).toBeGreaterThanOrEqual(o.getValue * (1 + 30 / 200) - 1e-6);
  });
  it('is once a week per household, and fills the stock', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 50;
    const o = offerFor(g, n)!;
    const before = (g.stock as Record<string, number>)[o.get.good];
    g.stock[o.give.good as 'canned'] = 100;
    expect(swap(g, n.id)).toMatch(/Done/);
    expect((g.stock as Record<string, number>)[o.get.good]).toBeGreaterThan(before);
    expect(swapProblem(g, n.id)).toMatch(/this week/);
    later(g, SWAP_DAYS);
    expect(swapProblem(g, n.id)).toBeNull();
  });
  it('refuses a household that is not on speaking terms or a family with nothing to give', () => {
    const g = afterHit();
    const n = home(g); n.disposition = -10;
    expect(swapProblem(g, n.id)).toMatch(/won't deal/);
    n.disposition = 40;
    const o = offerFor(g, n)!;
    (g.stock as Record<string, number>)[o.give.good] = 0;
    expect(swapProblem(g, n.id)).toMatch(/don't have/);
  });
});

describe('relief and barn raising', () => {
  it('after a lost raid, friends and pact members bring food and hands the next day', () => {
    const g = afterHit();
    reliefDay(g);   // sets the mark
    const n = home(g); n.disposition = 70; n.km = 3;
    const cans = g.stock.canned;
    g.gate.raidsLost++;
    expect(reliefDay(g)).toEqual([]);   // tomorrow
    later(g, 1);
    const out = reliefDay(g);
    expect(out.join(' ')).toMatch(/came over/);
    expect(g.stock.canned).toBeGreaterThan(cans);
    expect(houseOf(g, n.id).credit).toBeLessThan(0);
    expect(reliefDay(g)).toEqual([]);   // once
  });
  it('strangers and far households do not come', () => {
    const g = afterHit();
    reliefDay(g);
    g.neighbors.forEach(n => { n.disposition = 10; });
    g.gate.raidsHeld++;
    later(g, 1); reliefDay(g); later(g, 1);
    const cans = g.stock.canned;
    reliefDay(g);
    expect(g.stock.canned).toBe(cans);
  });
  it('a friend whose farm burns gets food and a day of work, once; a pact member left alone cools', () => {
    const g = afterHit();
    const [a, b] = g.neighbors.filter(n => n.status === 'home');
    a.disposition = 50; b.disposition = 50;
    const day = dayIndex(g.clock.t);
    for (const n of [a, b]) { const l = lifeOf(g, n); l.farm = 'burned'; l.burnedDay = day; }
    localsOf(g).pact.push(b.id);
    g.stock.canned = 40;
    const out = reliefDay(g);
    expect(out.join(' ')).toMatch(/sent 3 cases/);
    expect(a.disposition).toBeGreaterThan(50);
    expect(houseOf(g, a.id).credit).toBeGreaterThan(0);
    expect(reliefDay(g)).toEqual([]);
    // the pact member, with no food to spare
    const g2 = afterHit();
    const [c] = g2.neighbors.filter(n => n.status === 'home');
    c.disposition = 50; localsOf(g2).pact.push(c.id);
    const l = lifeOf(g2, c); l.farm = 'burned'; l.burnedDay = dayIndex(g2.clock.t);
    g2.stock.canned = 0;
    expect(reliefDay(g2).join(' ')).toMatch(/could not help/);
    expect(c.disposition).toBe(47);
  });
});

import { neighborBoardItems } from './neighborBoard';
describe('board lines', () => {
  it('names a debt that is coming due and a favor that could feed a thin table', () => {
    const g = afterHit();
    const n = home(g); n.disposition = 40;
    recordFavor(g, n.id, -100);
    later(g, 50);
    expect(neighborBoardItems(g).some(i => i.id === 'nb:debt')).toBe(true);
    houseOf(g, n.id).credit = 200; g.food.daysLeft = 2;
    expect(neighborBoardItems(g).some(i => i.id === 'nb:favor')).toBe(true);
  });
  it('is empty with no ledger', () => { expect(neighborBoardItems(newGame(1))).toEqual([]); });
});
